#include "runxin.h"
#include "esphome/core/log.h"
#include "esphome/core/defines.h"
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#ifdef RUNXIN_RMT
#include <driver/gpio.h>
#endif
#include <cctype>
#ifdef USE_ESP8266
#include <esp8266_peri.h>
#endif
#ifdef USE_ESP32
#include <soc/soc.h>
#include <soc/gpio_reg.h>
#include <soc/soc_caps.h>
#endif

namespace esphome {
namespace runxin {

static const char *const TAG = "runxin";

// ---------------------------------------------------------------------------
//  Карта дисплея (адрес/бит, горит = 0)
// ---------------------------------------------------------------------------
// цифры: разряд = бит (0 — номер этапа в меню, 1..4 — цифры), сегменты a..g = адреса 0..6
static const uint8_t A_DP = 7, B_DP = 2;           // точка после 2-й цифры / нижняя точка двоеточия
static const uint8_t A_COLON2 = 10, B_COLON2 = 4;  // вторая точка двоеточия
static const uint8_t A_DASH = 11, B_DASH = 0;      // тире после номера этапа
static const uint8_t A_M3 = 5, B_M3 = 7;           // m³
static const uint8_t A_M3H = 3, B_M3H = 7;         // m³/h
static const uint8_t A_HOURGLASS = 8, B_HOURGLASS = 3;
static const uint8_t A_KEY = 8, B_KEY = 6;
static const uint8_t A_CLOCK = 8, B_CLOCK = 7;
static const uint8_t A_WRENCH = 9, B_WRENCH = 2;
static const uint8_t A_ST2 = 8, B_ST2 = 1;  // обратная промывка
static const uint8_t A_ST3 = 8, B_ST3 = 2;  // забор воздуха / реагента
static const uint8_t A_ST4 = 8, B_ST4 = 5;  // набор воды в солевой бак
static const uint8_t A_ST5 = 9, B_ST5 = 1;  // прямая промывка

static const char *stage_name(int st) {
  switch (st) {
    case 2: return "Обратная промывка";
    case 3: return "Забор воздуха / реагента";
    case 4: return "Набор воды в солевой бак";
    case 5: return "Прямая промывка";
    default: return "Работа";
  }
}

// 7-сегментный код: бит0 = a ... бит6 = g
static char seg_to_char(uint8_t p) {
  switch (p) {
    case 0x00: return ' ';
    case 0x3F: return '0';
    case 0x06: return '1';
    case 0x5B: return '2';
    case 0x4F: return '3';
    case 0x66: return '4';
    case 0x6D: return '5';
    case 0x7D: return '6';
    case 0x07: case 0x27: return '7';
    case 0x7F: return '8';
    case 0x6F: case 0x67: return '9';
    case 0x40: return '-';
    case 0x77: return 'A';
    case 0x7C: return 'b';
    case 0x39: return 'C';
    case 0x58: return 'c';
    case 0x5E: return 'd';
    case 0x79: return 'E';
    case 0x71: return 'F';
    case 0x76: return 'H';
    case 0x38: return 'L';
    case 0x54: return 'n';
    case 0x5C: return 'o';
    case 0x73: return 'P';
    case 0x50: return 'r';
    case 0x78: return 't';
    case 0x3E: return 'U';
    default: return '?';
  }
}

// ---------------------------------------------------------------------------
//  ISR: сбор кадров
// ---------------------------------------------------------------------------
void IRAM_ATTR RunxinComponent::gpio_intr(RunxinComponent *self) {
  uint32_t now = micros();
  bool lvl = self->isr_pin_.digital_read();
  if (lvl == self->last_level_)
    return;  // пропущенный фронт — кадр будет отброшен проверкой длины
  uint32_t d = now - self->last_edge_us_;
  self->last_edge_us_ = now;
  self->last_level_ = lvl;
  self->kt_edges_++;
  uint8_t d8 = d > 255 ? 255 : (uint8_t) d;
  if (self->cap_on_ && (!self->rmt_on_ || d > GAP_US))   // при RMT отсюда берём только паузы между кадрами
    self->cap_isr_(lvl, d);

  if (!lvl) {
    // закончился HIGH
    if (!self->in_frame_) {
      self->in_frame_ = true;
      self->n_ = 0;
      self->first_high_ = d8;
      self->fstart_us_ = now - d;
      if (d8 >= LONG_HI) self->pair_ctr_++;   // пары «адрес + данные» (кадры чередуются, поэтому считаем по кадру адреса)
    }
    // свой кадр A: сразу после последнего импульса кадра B (11-й HIGH, перед ним 10 пауз)
    if (self->inj_on_ && self->in_frame_ && self->first_high_ < LONG_HI && self->n_ == 10) {
      self->inj_ctr_++;
      if (self->inj_every_ && self->inj_ctr_ % self->inj_every_ == 0) {
        self->finish_frame_();      // кадр B уже полный - обрабатываем, пока не забыли
        self->in_frame_ = false;
        self->inject_frame_isr_();
        return;
      }
    }
  } else {
    // закончился LOW
    if (d > GAP_US) {
      if (self->in_frame_)
        self->finish_frame_();
      self->in_frame_ = false;
      self->frame_ctr_++;
    } else if (self->in_frame_) {
      if (self->n_ < MAX_LOWS)
        self->lows_[self->n_] = d8;
      if (self->n_ < 255)
        self->n_++;
    }
  }
}

bool IRAM_ATTR RunxinComponent::decode_byte_(uint8_t start, uint8_t &val) {
  val = 0;
  for (uint8_t i = 0; i < 8; i++) {
    uint8_t l = this->lows_[start + i];
    if (l < 10 || l > 80)
      return false;
    if (l > BIT_THR)
      val |= (1u << i);
  }
  return true;
}

void IRAM_ATTR RunxinComponent::push_pair_(uint8_t addr, uint8_t val) {
  uint16_t next = (this->rb_head_ + 1) % RB_SIZE;
  if (next == this->rb_tail_) {
    this->isr_overflow_++;
    return;
  }
  this->rb_[this->rb_head_] = ((uint16_t) addr << 8) | val;
  __sync_synchronize();
  this->rb_head_ = next;
}

void IRAM_ATTR RunxinComponent::finish_frame_() {
  uint8_t v;
  if (this->first_high_ >= LONG_HI && this->n_ == 9 && this->decode_byte_(1, v)) {
    this->pending_addr_ = v;
    return;
  }
  if (this->first_high_ < LONG_HI && this->n_ == 10 && this->decode_byte_(2, v)) {
    if (this->pending_addr_ >= 0)
      this->push_pair_((uint8_t) this->pending_addr_, v);
    this->pending_addr_ = -1;
    return;
  }
  this->bad_frames_++;
  this->pending_addr_ = -1;
  if (this->cap_on_) {   // сканер кнопок: запоминаем необычные кадры
    uint32_t bits = 0;
    uint8_t nn = this->n_ < MAX_LOWS ? this->n_ : MAX_LOWS;
    for (uint8_t i = 0; i < nn && i < 24; i++)
      if (this->lows_[i] > BIT_THR) bits |= (1u << i);
    uint8_t fh = this->first_high_ / 10;
    for (uint8_t i = 0; i < this->n_odd_; i++)
      if (this->odd_[i].fh == fh && this->odd_[i].n == this->n_ && this->odd_[i].bits == bits) {
        if (this->odd_[i].count < 65535) this->odd_[i].count++;
        return;
      }
    if (this->n_odd_ < 12) {
      this->odd_[this->n_odd_] = OddFrame{fh, this->n_, bits, 1};
      this->n_odd_++;
    }
  }
}

// ---------------------------------------------------------------------------
//  Setup / loop
// ---------------------------------------------------------------------------
void RunxinComponent::setup() {
  this->pin_->setup();
  this->isr_pin_ = this->pin_->to_isr();
  this->last_level_ = this->isr_pin_.digital_read();
  this->last_edge_us_ = micros();

  // Счётчик воды хранится так, чтобы не сбрасываться и не «откатываться»:
  //  * ESP32: NVS (с выравниванием износа) — запись на каждом шаге 0.01 м³;
  //  * ESP8266: RTC-память на каждом шаге (переживает перезагрузку, без износа)
  //    + flash на каждом шаге 5 % от показаний (0.01…0.10 м³).
  // Возможный откат после пропадания питания меньше 10 %, HA не считает его сбросом.
  this->pref_flash_ = global_preferences->make_preference<float>(fnv1_hash("runxin_total_v2"), true);
#ifdef USE_ESP8266
  this->pref_rtc_ = global_preferences->make_preference<float>(fnv1_hash("runxin_total_rtc_v2"), false);
#endif
  float best = 0, t = 0;
  if (this->pref_flash_.load(&t) && std::isfinite(t) && t >= 0)
    best = t;
#ifdef USE_ESP8266
  if (this->pref_rtc_.load(&t) && std::isfinite(t) && t > best)
    best = t;
#endif
  this->total_ = this->saved_total_ = best;
  if (this->total_s_ != nullptr)
    this->total_s_->publish_state(this->total_);

  this->pin_->attach_interrupt(RunxinComponent::gpio_intr, this, gpio::INTERRUPT_ANY_EDGE);
  if (this->kout_pin_ != nullptr) {
    this->kout_pin_->setup();
    this->kout_isr_ = this->kout_pin_->to_isr();
    this->kout_release_();   // в покое вывод отпущен и линии не мешает
  }
  for (uint8_t i = 0; i < this->n_probes_; i++) {
    this->probes_[i].pin->setup();
    this->probes_[i].isr = this->probes_[i].pin->to_isr();
  }
  this->br_pref_ = global_preferences->make_preference<BrPref>(fnv1_hash("runxin_brine_v2"), true);
  if (!this->br_pref_.load(&this->br_p_) || !std::isfinite(this->br_p_.last_vol)) this->br_p_ = BrPref{0, 0, 0, 0, 0};
  this->br_dry_ = this->br_p_.dry == 1;
  this->rs_pref_ = global_preferences->make_preference<RsPref>(fnv1_hash("runxin_regen_restart"), true);
  RsPref rp{};
  if (this->rs_pref_.load(&rp) && rp.pending == 1 && rp.min >= 0 && rp.min < 1440) {
    this->rs_pending_ = true; this->rs_min_ = rp.min; this->rs_abort_ms_ = 0;
  }
  if (this->kc_t_[0] != nullptr)
    this->kc_t_[0]->publish_state("ready");
}

// автоматический поиск: по очереди подгружаем каждый импульс кадров A и B и смотрим,
// появятся ли биты кнопок в адресе (их ставит основная плата, когда «увидела» нажатие)
void RunxinComponent::slot_scan(uint32_t hold_us, uint32_t ms) {
  if (this->kout_pin_ == nullptr) { ESP_LOGW(TAG, "Выход для нажатия кнопок не задан"); return; }
  this->scan_hold_ = (hold_us >= 3 && hold_us <= 120) ? hold_us : 12;
  this->scan_ms_ = (ms >= 100 && ms <= 3000) ? ms : 600;
  for (uint8_t i = 0; i < 22; i++) { this->scan_keys_[i] = 0; this->scan_cnt_[i] = 0; }
  this->scan_idx_ = 0;
  this->scan_on_ = true;
  this->scan_next_ms_ = 0;
  if (this->kc_t_[0] != nullptr) this->kc_t_[0]->publish_state("slots|поиск идёт…");
}

// слот i: 0 - первый импульс любого кадра, 1..10 - импульсы кадра A, 11..21 - кадра B
static void slot_of(uint8_t i, uint8_t &type, uint8_t &pulse) {
  if (i == 0) { type = 0; pulse = 0; }
  else if (i <= 10) { type = 1; pulse = i; }
  else { type = 2; pulse = i - 10; }
}

void RunxinComponent::slot_scan_loop_(uint32_t now) {
  if (!this->scan_on_ || (int32_t) (now - this->scan_next_ms_) < 0) return;
  if (this->scan_next_ms_ != 0) this->scan_idx_++;
  if (this->scan_idx_ >= 22) {
    this->slot_on_ = false;
    this->scan_on_ = false;
    char b[250];
    int pos = snprintf(b, sizeof(b), "slots|импульс %u мкс: ", (unsigned) this->scan_hold_);
    bool any = false;
    for (uint8_t i = 0; i < 22 && pos < 220; i++) {
      if (!this->scan_cnt_[i]) continue;
      uint8_t t, p;
      slot_of(i, t, p);
      pos += snprintf(b + pos, sizeof(b) - pos, "%s%u=%s(%u) ", t == 0 ? "X" : t == 1 ? "A" : "B", p,
                      key_names(this->scan_keys_[i]).c_str(), this->scan_cnt_[i]);
      any = true;
    }
    if (!any) pos += snprintf(b + pos, sizeof(b) - pos, "основная плата ни разу не ответила битами кнопок");
    ESP_LOGI(TAG, "Поиск окна кнопок: %s", b);
    if (this->kc_t_[0] != nullptr) this->kc_t_[0]->publish_state(b);
    return;
  }
  uint8_t t, p;
  slot_of(this->scan_idx_, t, p);
  this->slot_type_ = t;
  this->slot_pulse_ = p;
  this->slot_hold_ = this->scan_hold_;
  this->slot_on_ = true;
  this->scan_next_ms_ = now + this->scan_ms_;
}

// проверка выхода: держим линию прижатой непрерывно и сравниваем, сколько фронтов и кадров видно
void RunxinComponent::key_out_test(uint32_t ms) {
  return;   // отключено: долгое прижатие линии роняло D1 (экран тянет линию в HIGH)
  if (this->kout_pin_ == nullptr || this->kt_state_ != 0) return;
  if (ms < 200 || ms > 5000) ms = 1000;
  this->kt_ms_ = ms;
  this->kt_state_ = 1;   // 1 - замер «до», 2 - держим, 3 - готово
  this->kt_t0_ = millis();
  this->kt_edges0_ = this->kt_edges_;
  this->kt_snaps0_ = this->good_snaps_;
}

void RunxinComponent::key_out_test_loop_(uint32_t now) {
  if (this->kt_state_ == 1 && now - this->kt_t0_ >= this->kt_ms_) {
    this->kt_before_e_ = this->kt_edges_ - this->kt_edges0_;
    this->kt_before_s_ = this->good_snaps_ - this->kt_snaps0_;
    this->kt_edges0_ = this->kt_edges_;
    this->kt_snaps0_ = this->good_snaps_;
    this->kt_t0_ = now;
    this->kout_pin_->digital_write(true);
    this->kt_state_ = 2;
  } else if (this->kt_state_ == 2 && now - this->kt_t0_ >= this->kt_ms_) {
    this->kout_pin_->digital_write(false);
    uint32_t e = this->kt_edges_ - this->kt_edges0_, sn = this->good_snaps_ - this->kt_snaps0_;
    char b[200];
    snprintf(b, sizeof(b), "test|фронтов: без нажатия %u, с прижатой линией %u; экранов: %u и %u - %s",
             (unsigned) this->kt_before_e_, (unsigned) e, (unsigned) this->kt_before_s_, (unsigned) sn,
             e * 2 < this->kt_before_e_ ? "выход ПРИЖИМАЕТ линию" : "выход линию НЕ прижимает (проверьте провод/резистор)");
    ESP_LOGI(TAG, "Проверка выхода: %s", b);
    if (this->kc_t_[0] != nullptr) this->kc_t_[0]->publish_state(b);
    this->kt_state_ = 0;
  }
}

void RunxinComponent::line_stats(uint32_t seconds) {
  if (seconds < 5 || seconds > 300) seconds = 30;
  for (uint8_t t = 0; t < 2; t++) { this->st_gap_sum_[t] = this->st_gap_n_[t] = this->st_gap_max_[t] = 0; this->st_gap_min_[t] = 0xFFFFFFFF; }
  for (uint8_t t = 0; t < 2; t++) { this->st_n_[t] = 0; for (uint8_t i = 0; i < 11; i++) { this->st_hs_[t][i] = 0; this->st_ls_[t][i] = 0; } }
  this->st_until_ = millis() + seconds * 1000;
  this->st_on_ = true;
  if (this->kc_t_[0] != nullptr) this->kc_t_[0]->publish_state("stats|идёт…");
}

// ---------------------------------------------------------------------------
//  Нажатие кнопок: свой кадр A (запрос экрана) сразу после каждого кадра B.
//  Обмен ведёт экран: он шлёт кадр A «знакоместо N, нажаты кнопки X», основная
//  плата отвечает кадром B. Линия в покое LOW (подтяжка к земле), импульсы HIGH
//  активные, поэтому вклиниться можно только своим кадром в паузе (~1.4 мс).
//  Вывод в покое отпущен; на время кадра - обычный выход (HIGH 3.3 В / LOW).
//  Проверено на D1 mini (Runxin F63P3): основная плата принимает 3.3 В.
// ---------------------------------------------------------------------------
#if defined(USE_ESP8266)
static inline void IRAM_ATTR kp_high(int p) { GPOS = (1 << p); GPC(p) &= ~(1 << GPCD); }
static inline void IRAM_ATTR kp_low(int p) { GPC(p) &= ~(1 << GPCD); GPOC = (1 << p); }
static inline void IRAM_ATTR kp_release(int p) { GPOS = (1 << p); GPC(p) |= (1 << GPCD); }
#define RUNXIN_KP 1
#elif defined(USE_ESP32)
static inline void IRAM_ATTR kp_out(int p, bool hi) {
#if SOC_GPIO_PIN_COUNT > 32
  if (p >= 32) { REG_WRITE(hi ? GPIO_OUT1_W1TS_REG : GPIO_OUT1_W1TC_REG, 1u << (p - 32)); return; }
#endif
  REG_WRITE(hi ? GPIO_OUT_W1TS_REG : GPIO_OUT_W1TC_REG, 1u << p);
}
static inline void IRAM_ATTR kp_en(int p, bool en) {
#if SOC_GPIO_PIN_COUNT > 32
  if (p >= 32) { REG_WRITE(en ? GPIO_ENABLE1_W1TS_REG : GPIO_ENABLE1_W1TC_REG, 1u << (p - 32)); return; }
#endif
  REG_WRITE(en ? GPIO_ENABLE_W1TS_REG : GPIO_ENABLE_W1TC_REG, 1u << p);
}
static inline void IRAM_ATTR kp_high(int p) { kp_out(p, true); kp_en(p, true); }
static inline void IRAM_ATTR kp_low(int p) { kp_out(p, false); kp_en(p, true); }
static inline void IRAM_ATTR kp_release(int p) { kp_en(p, false); kp_out(p, true); }
#define RUNXIN_KP 1
#endif

void RunxinComponent::kout_release_() {
  if (this->kout_pin_ == nullptr) return;
  this->kpin_num_ = this->kout_pin_->get_pin();
#ifdef USE_ESP8266
  if (this->kpin_num_ > 15) { this->kpin_num_ = -1; ESP_LOGE(TAG, "Выход кнопок: GPIO16 не подходит"); return; }
#endif
#ifdef RUNXIN_KP
  kp_release(this->kpin_num_);
#endif
}

void IRAM_ATTR RunxinComponent::inject_frame_isr_() {
#ifdef RUNXIN_KP
  int p = this->kpin_num_;
  if (p < 0) return;
  // небольшая пауза после кадра B, и линия должна быть свободна
  uint32_t t = micros();
  while (micros() - t < 120) {}
  if (this->isr_pin_.digital_read()) { this->inj_busy_++; return; }
  uint8_t b = (uint8_t) ((this->inj_keys_ << 4) | (this->inj_addr_ & 0x0F));
  this->inj_addr_ = this->inj_addr_ >= 12 ? 0 : this->inj_addr_ + 1;
#define RX(h, us) do { if (h) kp_high(p); else kp_low(p); t += (us); while ((int32_t) (micros() - t) < 0) {} } while (0)
  t = micros();
  RX(1, 127); RX(0, 25);
  for (uint8_t i = 0; i < 8; i++) { RX(1, 22); RX(0, (b >> i) & 1 ? 47 : 22); }
  RX(1, 22);
#undef RX
  kp_release(p);
  // свои фронты ISR не считает: состояние «пауза после кадра»
  this->last_level_ = false;
  this->last_edge_us_ = micros();
  this->in_frame_ = false;
  this->pending_addr_ = b;
  this->inj_t_ = micros();
  this->inj_wait_ = true;
  this->inj_sent_++;
#endif
}

void RunxinComponent::start_press_(uint8_t keys, uint32_t ms, uint32_t every, bool quiet) {
  if (this->kpin_num_ < 0) { ESP_LOGW(TAG, "Выход для нажатия кнопок не задан"); return; }
  this->inj_keys_ = keys & 0x0F; this->inj_every_ = every;
  this->inj_ctr_ = this->inj_sent_ = this->inj_busy_ = this->inj_reply_ = this->inj_garb_ = 0;
  this->inj_dt_min_ = 0xFFFFFFFF; this->inj_dt_max_ = 0;
  this->inj_quiet_ = quiet;
  this->inj_until_ = millis() + ms;
  this->inj_on_ = true;
}

// диагностика: every 1 - после каждого кадра B (рабочий режим), 2 - через один,
// 0 - сами шлём кадры каждые 4 мс (вместо экрана, экран отключён)
void RunxinComponent::inject_keys(uint32_t keys, uint32_t ms, uint32_t every, uint32_t mode) {
  if (ms < 100 || ms > 10000) ms = 1000;
  if (every > 50) every = 1;
  this->start_press_(keys, ms, every, false);
  if (this->inj_on_ && this->kc_t_[0] != nullptr) this->kc_t_[0]->publish_state("inject|идёт…");
}

// ---------------------------------------------------------------------------
//  Последовательности кнопок: «M B U D L N», у каждой можно указать время «B:3000».
//  M - Меню, B - Назад / следующий этап / запуск регенерации, U - ▲, D - ▼,
//  L - разблокировать (▲+▼ 6 с), N - следующий этап (только во время регенерации).
//  Если экран заблокирован, перед первой кнопкой сама нажимается разблокировка.
// ---------------------------------------------------------------------------
bool RunxinComponent::locked_() const { return this->l_lock_ == 1; }

int RunxinComponent::cur_stage_(float *rem) const {
  uint32_t now = millis();
  uint32_t age = (int32_t) (now - this->last_stage_ms_) > 0 ? now - this->last_stage_ms_ : 0;
  if (this->last_stage_ <= 0 || age >= REGEN_HOLD_MS) { if (rem) *rem = 0; return 0; }
  if (rem) { float r = this->last_stage_rem_ - age / 60000.0f; *rem = r < 0 ? 0 : r; }
  return this->last_stage_;
}

bool RunxinComponent::seq_push_(uint8_t keys, uint16_t hold, uint16_t gap, uint8_t guard) {
  if (this->seq_n_ >= SEQ_MAX) return false;
  this->seq_[this->seq_n_++] = {keys, guard, hold, gap};
  return true;
}

bool RunxinComponent::key_sequence(const std::string &seq) {
  if (this->kpin_num_ < 0) { ESP_LOGW(TAG, "Выход для нажатия кнопок не задан"); return false; }
  if (this->seq_n_ != 0) { ESP_LOGW(TAG, "Кнопки уже нажимаются, подождите"); return false; }
  this->seq_i_ = 0; this->seq_phase_ = 0;
  bool first = true;
  size_t i = 0;
  while (i < seq.size()) {
    char c = seq[i++];
    if (c == ' ' || c == ',' || c == ';') continue;
    if (c == '!') { first = false; continue; }   // без авторазблокировки
    uint32_t ms = 0;
    if (i < seq.size() && seq[i] == ':') {
      i++;
      while (i < seq.size() && seq[i] >= '0' && seq[i] <= '9') ms = ms * 10 + (seq[i++] - '0');
    }
    if (ms > 10000) ms = 10000;
    c = (char) toupper((unsigned char) c);
    if (c == 'L') { this->seq_push_(12, ms ? ms : KEY_UNLOCK_MS, 800, 0); first = false; continue; }
    uint8_t k = c == 'M' ? 1 : c == 'B' ? 2 : c == 'U' ? 4 : c == 'D' ? 8 : c == 'N' ? 2 : 0;
    if (!k) { ESP_LOGW(TAG, "Непонятная кнопка «%c» в «%s»", c, seq.c_str()); this->seq_n_ = 0; return false; }
    if (first) this->seq_push_(12, KEY_UNLOCK_MS, 800, GUARD_LOCKED);   // разблокировать, если заблокировано
    first = false;
    this->seq_push_(k, ms ? ms : KEY_HOLD_MS, 700, c == 'N' ? GUARD_REGEN : 0);
  }
  if (this->seq_n_ == 0) return false;
  ESP_LOGI(TAG, "Кнопки: %s", seq.c_str());
  return true;
}

void RunxinComponent::press_keys(uint8_t mask, uint32_t ms, uint32_t hold_us) {
  if (this->kpin_num_ < 0 || this->seq_n_ != 0) return;
  this->seq_i_ = 0; this->seq_phase_ = 0;
  if ((mask & 0x0F) != 12) this->seq_push_(12, KEY_UNLOCK_MS, 800, GUARD_LOCKED);
  this->seq_push_(mask & 0x0F, ms >= 300 ? ms : KEY_HOLD_MS, 700, 0);
}

void RunxinComponent::seq_loop_(uint32_t now) {
  if (this->seq_n_ == 0) return;
  if (this->seq_phase_ == 1 && !this->inj_on_) { this->seq_phase_ = 2; this->seq_t_ = now; }
  if (this->seq_phase_ == 2 && now - this->seq_t_ >= this->seq_[this->seq_i_].gap) { this->seq_i_++; this->seq_phase_ = 0; }
  while (this->seq_phase_ == 0 && this->seq_i_ < this->seq_n_) {
    KeyStep &s = this->seq_[this->seq_i_];
    if (s.guard == GUARD_LOCKED && !this->locked_()) { this->seq_i_++; continue; }
    float rem = 0;
    int st = this->cur_stage_(&rem);
    bool stage_seen = this->last_stage_ > 0 && this->last_stage_ms_ > this->seq_since_ms_ && now - this->last_stage_ms_ < 16000;
    bool bad = (s.guard == GUARD_REGEN && (st == 0 || rem < 0.3f)) ||
               (s.guard == GUARD_REFILL && (st != 4 || rem < 0.5f || this->ab_on_)) ||
               (s.guard == GUARD_STAGE && !stage_seen) ||
               (s.guard == GUARD_IDLE && (st != 0 || this->l_menu_ == 1 || now - this->last_ok_ms_ > 5000 ||
                                          (this->last_stage_ms_ && now - this->last_stage_ms_ < 120000)));
    if (bad) {
      ESP_LOGW(TAG, "Кнопки отменены: этап регенерации уже не тот (этап %d, осталось %.1f мин)", st, rem);
      this->seq_n_ = 0;
      return;
    }
    this->start_press_(s.keys, s.hold, 1, true);
    this->seq_phase_ = 1;
    return;
  }
  if (this->seq_i_ >= this->seq_n_) this->seq_n_ = 0;
}

// ---------------------------------------------------------------------------
//  Солевой бак умягчителя.
//  * Доза соли: загрузка (л) × г/л по паспорту смолы. Насыщенный раствор - 0.357 кг соли
//    на литр воды, поэтому набор воды = доза / 0.357. Набор останавливается по датчику
//    протока на трубке набора («Назад» на клапане); время набора на клапане - с запасом.
//  * После засыпки сухой соли часть раствора впитывается в неё - один раз доливаем больше.
//  * Косвенно (если есть счётчик воды до умягчителя - оксидайзер или счётчик на входе):
//    поток воды через инжектор на медленной промывке, забор раствора по таблице инжектора,
//    концентрация раствора, идущего в смолу, и скорость потока через колонну.
//  * Уровень соли - датчиком над баком в конце забора раствора (бак почти пустой).
//  Без датчиков ничего не меняется: клапан набирает воду по своему таймеру.
// ---------------------------------------------------------------------------
static const float SALT_PER_L = 0.357f;    // кг соли растворяется в литре воды (насыщенный раствор)
static const float BRINE_KG_L = 0.317f;    // кг соли в литре насыщенного раствора
static const float BRINE_RHO = 1.2f;       // кг/л насыщенного раствора
static const float BRINE_VOL = 1.12f;      // л раствора из литра воды
// колонны: диаметр, дюймы
static const char *const COL_NAME[] = {"0844", "0948", "1035", "1044", "1054", "1252", "1354", "1465", "1665", "1865"};
static const float COL_IN[] = {8, 9, 10, 10, 10, 12, 13, 14, 16, 18};
// инжекторы Runxin 6301-6310: забор раствора, л/мин при 1.5 и 3 бар
static const float INJ_Q15[] = {0.81f, 1.12f, 1.58f, 2.21f, 2.45f, 3.30f, 3.44f, 4.08f, 5.19f, 5.69f};
static const float INJ_Q30[] = {1.30f, 1.81f, 2.18f, 3.05f, 3.66f, 4.74f, 5.15f, 5.95f, 7.50f, 8.60f};
static int inj_for_inches(float d) {
  if (d <= 6.5f) return 0; if (d <= 7.5f) return 1; if (d <= 8.5f) return 2; if (d <= 9.5f) return 3; if (d <= 11) return 4;
  if (d <= 12.5f) return 5; if (d <= 13.5f) return 6; if (d <= 15) return 7; if (d <= 17) return 8; return 9;
}

void RunxinComponent::brine_pub_(uint8_t i, float v, float scale) {
  if (i < BO_COUNT && this->br_out_[i] != nullptr && std::isfinite(v)) this->br_out_[i]->publish_state(roundf(v * scale) / scale);
}

void RunxinComponent::brine_save_() {
  this->br_p_.dry = this->br_dry_ ? 1 : 0;
  this->br_pref_.save(&this->br_p_);
  global_preferences->sync();
}

void RunxinComponent::brine_input(uint8_t kind, float dist_m) {
  if (!std::isfinite(dist_m) || dist_m <= 0.005f || dist_m > 6.0f) return;
  this->br_salt_dist_ = dist_m; this->br_salt_ms_ = millis(); this->br_has_salt_ = true;
}

void RunxinComponent::brine_flow_pulses(float total) {
  if (!std::isfinite(total)) return;
  this->br_pulses_ = total; this->br_has_flow_ = true;
}

void RunxinComponent::brine_inlet_pulses(float total) {
  if (!std::isfinite(total)) return;
  this->br_inlet_ = total / this->br_inlet_ppl_; this->br_has_inlet_ = true; this->br_inlet_ms_ = millis();
}

void RunxinComponent::brine_inlet_liters(float liters) {
  if (!std::isfinite(liters) || liters < 0) return;
  this->br_inlet_ = liters; this->br_has_inlet_ = true; this->br_inlet_ms_ = millis();
}

void RunxinComponent::brine_upstream_total(float m3) {
  if (!std::isfinite(m3) || m3 < 0) return;
  this->br_up_l_ = m3 * 1000.0f; this->br_up_ms_ = millis();
}

// литры воды, прошедшие до умягчителя (счётчик на входе точнее, иначе оксидайзер)
bool RunxinComponent::brine_motive_l_(float &l, uint32_t &ms) const {
  uint32_t now = millis();
  if (this->br_has_inlet_ && now - this->br_inlet_ms_ < 30UL * 60000UL) { l = this->br_inlet_; ms = now; return true; }
  if (std::isfinite(this->br_up_l_) && now - this->br_up_ms_ < 120000) { l = this->br_up_l_; ms = now; return true; }
  return false;
}

void RunxinComponent::brine_cfg(int mode, float ppl, float salt_depth, float salt_full, float inlet_ppl) {
  this->br_mode_ = mode == 1 ? 1 : 0;
  if (std::isfinite(ppl) && ppl > 0.1f) this->br_ppl_ = ppl;
  if (std::isfinite(salt_depth) && salt_depth > 5) this->br_salt_depth_ = salt_depth;
  if (std::isfinite(salt_full) && salt_full > 1) this->br_salt_full_ = salt_full;
  if (std::isfinite(inlet_ppl) && inlet_ppl > 0.001f) this->br_inlet_ppl_ = inlet_ppl;
}

void RunxinComponent::brine_resin(int column, int injector, float media_l, float dose_gpl, float cmin, float cmax,
                                  float vmin, float vmax, float bar, float dry_pct) {
  if (column >= 0 && column < 10) this->br_column_ = column;
  if (injector >= 0 && injector <= 10) this->br_injector_ = injector;
  if (std::isfinite(media_l) && media_l > 1) this->br_media_ = media_l;
  if (std::isfinite(dose_gpl) && dose_gpl > 10) this->br_dose_gpl_ = dose_gpl;
  if (std::isfinite(cmin)) this->br_cmin_ = cmin;
  if (std::isfinite(cmax)) this->br_cmax_ = cmax;
  if (std::isfinite(vmin)) this->br_vmin_ = vmin;
  if (std::isfinite(vmax)) this->br_vmax_ = vmax;
  if (std::isfinite(bar) && bar > 0.5f) this->br_bar_ = bar;
  if (std::isfinite(dry_pct) && dry_pct >= 0 && dry_pct <= 50) this->br_dry_pct_ = dry_pct;
  this->brine_targets_();
}

// доза соли и набор воды на следующую промывку
void RunxinComponent::brine_targets_() {
  float dose = this->br_media_ * this->br_dose_gpl_ / 1000.0f;
  float vol = dose / SALT_PER_L;
  if (this->br_dry_) vol *= 1.0f + this->br_dry_pct_ / 100.0f;
  if (fabsf(vol - this->br_target_) > 0.05f) {
    this->br_target_ = vol;
    this->brine_pub_(BO_DOSE, dose);
    this->brine_pub_(BO_TARGET_VOL, vol);
  }
}

void RunxinComponent::brine_status_(const char *s) {
  if (this->br_status_t_ == nullptr || (this->br_status_t_->has_state() && this->br_status_t_->state == s)) return;
  ESP_LOGI(TAG, "Солевой бак: %s", s);
  this->br_status_t_->publish_state(s);
}

void RunxinComponent::brine_alert_(char cat, const char *title, const std::string &msg) {
  ESP_LOGW(TAG, "%s: %s", title, msg.c_str());
  bool on = cat == 'r' ? this->br_n_refill_ : cat == 'c' ? this->br_n_regen_ : cat == 's' ? this->br_n_salt_ : true;
  if (this->br_alert_t_ == nullptr || !on) return;
  char seq[16];
  snprintf(seq, sizeof(seq), "%u", (unsigned) (millis() / 1000));
  this->br_alert_t_->publish_state(std::string(seq) + "|" + title + "|" + msg);
}

void RunxinComponent::brine_salt_added() {
  this->br_dry_ = true;
  this->brine_targets_();
  this->brine_save_();
  char b[120];
  snprintf(b, sizeof(b), "Отмечена засыпка сухой соли: в следующий набор +%.0f%% воды (%.1f л)", this->br_dry_pct_, this->br_target_);
  this->brine_status_(b);
}

bool RunxinComponent::brine_measure_salt(bool manual) {
  uint32_t now = millis();
  if (!this->br_has_salt_ || now - this->br_salt_ms_ > 10000) {
    if (manual) this->brine_status_("Замер соли: нет данных от датчика");
    return false;
  }
  float cm = this->br_salt_depth_ - this->br_salt_dist_ * 100.0f;
  if (cm < 0) cm = 0;
  float pc = cm / this->br_salt_full_ * 100.0f;
  if (pc > 100) pc = 100;
  this->brine_pub_(BO_SALT_CM, cm, 1.0f);
  this->brine_pub_(BO_SALT_PCT, pc, 1.0f);
  // соли стало заметно больше - досыпали сухую соль
  if (std::isfinite(this->br_salt_prev_cm_) && cm - this->br_salt_prev_cm_ >= 5.0f && !this->br_dry_) {
    this->br_dry_ = true;
    this->brine_targets_();
    this->brine_save_();
  }
  this->br_salt_prev_cm_ = cm;
  this->br_salt_cm_ = cm;
  char b[140];
  snprintf(b, sizeof(b), "Соль: %.0f см (%.0f%%)%s%s", cm, pc, this->br_dry_ ? ", досыпана сухая - воды будет больше" : "",
           manual ? " - замер вручную" : "");
  this->brine_status_(b);
  if (pc < 15 && !this->br_low_sent_) {
    this->br_low_sent_ = true;
    char m[160];
    snprintf(m, sizeof(m), "Умягчитель: соли в баке около %.0f%% (%.0f см). Досыпьте соль - иначе раствор будет слабым.", pc, cm);
    this->brine_alert_('s', "🧂 Мало соли по датчику", m);
  } else if (pc >= 25) {
    this->br_low_sent_ = false;
  }
  return true;
}

void RunxinComponent::brine_stop_(uint32_t now, const char *why) {
  this->seq_i_ = 0; this->seq_phase_ = 0;
  this->seq_push_(12, KEY_UNLOCK_MS, 800, GUARD_LOCKED);
  this->seq_push_(2, KEY_HOLD_MS, 700, GUARD_REFILL);
  this->br_acted_ = true; this->br_act_ms_ = now; this->br_tries_++;
  char b[140];
  snprintf(b, sizeof(b), "Набор остановлен: %s", why);
  this->brine_status_(b);
}

// косвенный расчёт по медленной промывке (этап 3)
void RunxinComponent::brine_indirect_(uint32_t now) {
  float l; uint32_t ms;
  if (!std::isfinite(this->br_mot0_) || !this->brine_motive_l_(l, ms)) return;
  float min = (now - this->br_mot_ms_) / 60000.0f;
  float dv = l - this->br_mot0_;
  this->br_mot0_ = NAN;
  if (min < 10 || dv < 5 || dv > 2000) return;   // этап прошёл не целиком или данных нет
  float qm = dv / min;                             // вода через инжектор, л/мин
  float d = COL_IN[this->br_column_] * 0.0254f;
  float area = 3.14159f * d * d / 4.0f;            // м²
  int inj = this->br_injector_ > 0 ? this->br_injector_ - 1 : inj_for_inches(COL_IN[this->br_column_]);
  float bar = this->br_bar_ < 1.0f ? 1.0f : (this->br_bar_ > 6.0f ? 6.0f : this->br_bar_);
  float qb = INJ_Q15[inj] + (INJ_Q30[inj] - INJ_Q15[inj]) * (bar - 1.5f) / 1.5f;   // забор раствора, л/мин
  if (qb < 0.2f) qb = 0.2f;
  float conc = BRINE_KG_L * qb / (BRINE_RHO * qb + qm) * 100.0f;                   // % соли в потоке через смолу
  float vel = (qb + qm) * 0.06f / area;                                             // м/ч, пока идёт раствор
  float vb = this->br_p_.last_vol * BRINE_VOL;                                      // раствор от прошлого набора
  float tb = vb > 0.5f ? vb / qb : NAN;
  this->br_p_.rinse = qm;
  this->brine_save_();
  this->brine_pub_(BO_RINSE_FLOW, qm, 100.0f);
  this->brine_pub_(BO_DRAW_FLOW, qb, 100.0f);
  this->brine_pub_(BO_CONC, conc);
  this->brine_pub_(BO_VEL, vel);
  if (std::isfinite(tb)) this->brine_pub_(BO_DRAW_TIME, tb);
  ESP_LOGI(TAG, "Медленная промывка: вода %.2f л/мин, раствор %.2f л/мин (инжектор 630%d), %.1f%%, %.1f м/ч", qm, qb, inj + 1, conc, vel);
  char m[300];
  if (conc < this->br_cmin_ || conc > this->br_cmax_) {
    snprintf(m, sizeof(m), "Умягчитель: раствор в смолу идёт около %.1f%% соли, по паспорту смолы %.0f-%.0f%%. "
             "Забор %.1f л/мин (инжектор 630%d при %.1f бар), вода через инжектор %.1f л/мин.%s",
             conc, this->br_cmin_, this->br_cmax_, qb, inj + 1, bar, qm,
             conc > this->br_cmax_ ? " Слишком крепкий: проверьте инжектор и давление." : " Слишком слабый: проверьте, что в баке есть соль и инжектор не забит.");
    this->brine_alert_('c', "⚠️ Концентрация раствора вне нормы", m);
  }
  if (vel < this->br_vmin_ || vel > this->br_vmax_) {
    snprintf(m, sizeof(m), "Умягчитель: поток через колонну %s при заборе раствора около %.1f м/ч, по паспорту %.0f-%.0f м/ч.",
             COL_NAME[this->br_column_], vel, this->br_vmin_, this->br_vmax_);
    this->brine_alert_('c', "⚠️ Скорость регенерации вне нормы", m);
  }
  if (std::isfinite(tb) && this->br_rem3_ > 1 && tb > this->br_rem3_ * 0.9f) {
    snprintf(m, sizeof(m), "Умягчитель: %.0f л раствора при заборе %.1f л/мин засасываются около %.0f мин, а этап медленной промывки %.0f мин - раствор уходит не весь. Увеличьте время этапа или уменьшите дозу.",
             vb, qb, tb, this->br_rem3_);
    this->brine_alert_('c', "⚠️ Раствор не успевает засосаться", m);
  }
}

void RunxinComponent::brine_loop_(uint32_t now) {
  if (now - this->br_tick_ < 500) return;
  this->br_tick_ = now;
  float rem = 0;
  int st = this->cur_stage_(&rem);
  float vol = this->br_has_flow_ ? (this->br_pulses_ - this->br_flow0_) / this->br_ppl_ : NAN;

  if (st != this->br_prev_st_) {
    int prev = this->br_prev_st_;
    this->br_prev_st_ = st;
    if (prev == 3) this->brine_indirect_(now);
    if (prev == 4) {
      float sec = (now - this->br_fill_ms_) / 1000.0f;
      if (this->br_acted_) sec = (this->br_act_ms_ - this->br_fill_ms_) / 1000.0f + 3.0f;
      bool counted = this->br_has_flow_ && vol > 1.0f && !this->br_fb_;
      if (counted) {
        float full = this->br_acted_ ? sec : this->br_rem0_ * 60.0f;   // по таймеру - время этапа клапана
        this->br_p_.last_vol = vol;
        this->br_p_.last_s = full;
        if (full > 20) this->br_p_.rate = vol / (full / 60.0f);
        if (this->br_dry_used_) { this->br_dry_ = false; this->br_dry_used_ = false; }
        this->brine_save_();
        this->brine_targets_();
        this->brine_pub_(BO_VOL, vol);
        this->brine_pub_(BO_TIME, full / 60.0f);
        this->brine_pub_(BO_SALT_USED, vol * SALT_PER_L);
        this->brine_pub_(BO_RATE, this->br_p_.rate, 100.0f);
        char b[260];
        if (!this->br_acted_) {
          float need = this->br_target_ / fmaxf(this->br_p_.rate, 0.1f);
          snprintf(b, sizeof(b), "Набрано %.1f л за %.1f мин (%.1f л/мин) = %.1f кг соли. Для дозы %.1f кг нужно %.1f л: время набора на клапане поставьте %.0f мин (с запасом) и включите остановку по датчику",
                   vol, full / 60.0f, this->br_p_.rate, vol * SALT_PER_L, this->br_target_ * SALT_PER_L, this->br_target_, ceilf(need * 1.4f));
          this->brine_status_(b);
          if (this->br_mode_ == 1 && vol < this->br_target_ * 0.95f) {
            snprintf(b, sizeof(b), "Умягчитель: за время набора на клапане (%.0f мин) набралось только %.1f л из %.1f л. Увеличьте время «Заполнение солевого бака» на клапане до %.0f мин.",
                     full / 60.0f, vol, this->br_target_, ceilf(need * 1.4f));
            this->brine_alert_('r', "⚠️ Не хватило времени набора воды", b);
          }
        }
      }
    }
    if (st == 3) {   // начало медленной промывки: точка отсчёта для косвенного расчёта
      float l; uint32_t ms;
      this->br_rem3_ = rem;
      if (this->brine_motive_l_(l, ms)) { this->br_mot0_ = l; this->br_mot_ms_ = now; } else this->br_mot0_ = NAN;
    }
    if (st == 4) {
      this->br_fill_ms_ = now; this->br_flow0_ = this->br_pulses_; this->br_acted_ = false;
      this->br_tries_ = 0; this->br_fb_ = false; this->br_fb_checked_ = false;
      this->br_rem0_ = rem;
      if (prev == 3 && !this->br_salt_done_) this->br_salt_done_ = this->brine_measure_salt(false);
      this->brine_targets_();
      this->br_dry_used_ = this->br_dry_;
      vol = 0;
      if (this->br_mode_ == 1) {
        char b[100];
        snprintf(b, sizeof(b), "Набор воды: цель %.1f л (%.1f кг соли)%s", this->br_target_, this->br_target_ * SALT_PER_L,
                 this->br_dry_ ? ", с добавкой на сухую соль" : "");
        this->brine_status_(b);
      }
    }
    if (st == 0) this->br_salt_done_ = false;
  }
  if (st == 0 && (this->br_act_ms_ == 0 || now - this->br_act_ms_ > 600000) && this->br_mode_ == 1 && !this->br_has_flow_)
    this->brine_status_("Нет данных от датчика протока");
  // соль: в конце забора раствора бак почти пустой
  if (st == 3 && rem > 0 && rem <= 0.75f && !this->br_salt_done_) this->br_salt_done_ = this->brine_measure_salt(false);
  if (st != 4) return;

  if (this->br_has_flow_ && now - this->br_vol_pub_ > 3000) { this->br_vol_pub_ = now; this->brine_pub_(BO_VOL, vol); }
  if (this->br_mode_ == 0 || this->ab_on_) return;
  float el = (now - this->br_fill_ms_) / 1000.0f;
  if (this->br_acted_ && this->seq_n_ == 0 && now - this->br_act_ms_ > 40000) {
    if (this->br_tries_ >= 2) {
      if (this->br_tries_ == 2) { this->brine_status_("Не удалось остановить набор - клапан закончит по таймеру"); this->br_tries_++; }
      return;
    }
    this->br_acted_ = false;
  }
  if (this->br_acted_ || this->seq_n_ != 0 || el < 10 || rem < 0.5f) return;

  // датчик протока молчит - доливаем по времени: цель / скорость прошлых наборов (минус процент)
  if (!this->br_fb_checked_ && el >= 25) {
    this->br_fb_checked_ = true;
    if (!this->br_has_flow_ || vol < 0.2f) {
      this->br_fb_ = true;
      if (this->br_p_.rate > 0.3f) {
        this->br_fb_s_ = this->br_target_ / this->br_p_.rate * 60.0f * (1.0f - this->br_fb_pct_ / 100.0f);
        char b[160];
        snprintf(b, sizeof(b), "Аварийный набор: датчик протока не считает. Наливаю по времени: %.1f мин (%.1f л/мин по прошлым наборам)",
                 this->br_fb_s_ / 60.0f, this->br_p_.rate);
        this->brine_status_(b);
      } else {
        this->br_fb_s_ = 0;
        this->brine_status_("Аварийный набор: датчик протока не считает, скорость набора неизвестна - клапан доливает по своему таймеру");
        this->brine_alert_('r', "⚠️ Солевой бак: аварийный набор",
                           "Умягчитель: датчик протока не считает воду, а скорость набора ещё неизвестна - клапан наливает по своему таймеру. Проверьте датчик и не сработал ли защитный поплавок.");
      }
    }
  }
  if (this->br_fb_) {
    if (this->br_fb_s_ > 0 && el >= this->br_fb_s_) {
      char w[60];
      snprintf(w, sizeof(w), "аварийно, по времени %.1f мин", el / 60.0f);
      this->brine_stop_(now, w);
      char m[220];
      snprintf(m, sizeof(m), "Умягчитель: датчик протока не считал воду. Бак набран по аварийному сценарию: %.1f мин при %.1f л/мин по прошлым наборам (около %.0f л). Проверьте датчик протока.",
               el / 60.0f, this->br_p_.rate, el / 60.0f * this->br_p_.rate);
      this->brine_alert_('r', "⚠️ Солевой бак набран по аварийному сценарию", m);
    }
    return;
  }
  if (vol >= this->br_target_) {
    char w[60];
    snprintf(w, sizeof(w), "набрано %.1f л (%.1f кг соли)", vol, vol * SALT_PER_L);
    this->brine_stop_(now, w);
  }
}

// ---------------------------------------------------------------------------
//  Прервать регенерацию: на каждом этапе «Назад», пока регенерация не кончится.
//  «Назад» жмём, только если после прошлого нажатия снова был виден экран этапа:
//  на главном экране эта кнопка ЗАПУСКАЕТ регенерацию.
//  Клапан считает регенерацию выполненной, поэтому повторно запускаем её сами
//  в ближайшее время регенерации (не раньше чем через 2 часа).
// ---------------------------------------------------------------------------
void RunxinComponent::regen_status_(const std::string &s) {
  if (this->rc_status_t_ == nullptr || (this->rc_status_t_->has_state() && this->rc_status_t_->state == s)) return;
  ESP_LOGI(TAG, "Регенерация: %s", s.c_str());
  this->rc_status_t_->publish_state(s);
}

static std::string hhmm(int m) {
  char b[8];
  snprintf(b, sizeof(b), "%02d:%02d", (m / 60) % 24, m % 60);
  return b;
}

void RunxinComponent::abort_regen() {
  if (this->cur_stage_(nullptr) == 0) { this->regen_status_("Регенерация не идёт - прерывать нечего"); return; }
  if (this->ab_on_) return;
  this->ab_on_ = true; this->ab_t0_ = millis(); this->ab_done_ms_ = 0; this->ab_last_stage_ = 0;
  this->ab_tries_ = 0; this->ab_pressing_ = false;
  this->regen_status_("Прерываю регенерацию…");
}

void RunxinComponent::cancel_restart() {
  this->rs_pending_ = false; this->rs_tries_ = 0;
  this->rs_save_();
  this->regen_status_("Повторный запуск регенерации отменён");
}

void RunxinComponent::rs_save_() {
  RsPref p{(uint8_t) (this->rs_pending_ ? 1 : 0), (int16_t) this->rs_min_};
  this->rs_pref_.save(&p);
  global_preferences->sync();
}

void RunxinComponent::ab_loop_(uint32_t now) {
  if (!this->ab_on_) return;
  if (this->ab_pressing_) {
    if (this->seq_n_ != 0) return;
    this->ab_pressing_ = false;
    this->ab_done_ms_ = now;
  }
  if (this->seq_n_ != 0) return;
  int st = this->cur_stage_(nullptr);
  if (st == 0 && (this->ab_done_ms_ == 0 || now - this->ab_done_ms_ > 30000)) {
    this->ab_on_ = false;
    this->rs_min_ = this->rstart_min_;
    if (this->rs_min_ < 0) { this->regen_status_("Регенерация прервана. Время регенерации клапана неизвестно - запустите её вручную"); return; }
    this->rs_pending_ = true; this->rs_abort_ms_ = now; this->rs_tries_ = 0;
    this->rs_save_();
    this->regen_status_("Регенерация прервана. Повторный запуск - в " + hhmm(this->rs_min_) + " следующего дня");
    return;
  }
  if (now - this->ab_t0_ > 45UL * 60000UL) { this->ab_on_ = false; this->regen_status_("Не удалось прервать регенерацию за 45 минут"); return; }
  // экран этапа виден сейчас и уже после нашего прошлого нажатия
  bool fresh = this->last_stage_ > 0 && now - this->last_stage_ms_ < 3000 && this->last_stage_ms_ > this->ab_done_ms_ + 1000;
  if (!fresh) return;
  int s = this->last_stage_;
  if (s == this->ab_last_stage_) {
    if (now - this->ab_done_ms_ < 25000) return;   // клапан ещё переключается
    if (++this->ab_tries_ > 4) { this->ab_on_ = false; this->regen_status_("Не удалось прервать регенерацию: этап не переключается"); return; }
  } else {
    this->ab_tries_ = 0;
  }
  this->seq_i_ = 0; this->seq_phase_ = 0;
  this->seq_since_ms_ = this->ab_done_ms_;
  this->seq_push_(12, KEY_UNLOCK_MS, 800, GUARD_LOCKED);
  this->seq_push_(2, KEY_HOLD_MS, 700, GUARD_STAGE);
  this->ab_pressing_ = true;
  this->ab_last_stage_ = s;
  char b[60];
  snprintf(b, sizeof(b), "Прерываю регенерацию: этап %d", s);
  this->regen_status_(b);
}

void RunxinComponent::rs_loop_(uint32_t now) {
  if (!this->rs_pending_ || this->ab_on_) return;
  int st = this->cur_stage_(nullptr);
  if (st != 0) {   // регенерация началась (нами или клапаном) - повтор больше не нужен
    this->rs_pending_ = false;
    this->rs_save_();
    this->regen_status_(this->rs_tries_ ? "Повторная регенерация запущена" : "Регенерация идёт - повторный запуск не нужен");
    return;
  }
  if (this->seq_n_ != 0 || this->vclock_ms_ == 0 || now - this->vclock_ms_ > 3UL * 3600000UL) return;
  if (this->rs_abort_ms_ != 0 && now - this->rs_abort_ms_ < 2UL * 3600000UL) return;
  int vm = (int) ((this->vclock_min_ + (now - this->vclock_ms_) / 60000UL) % 1440UL);
  int d = (vm - this->rs_min_ + 1440) % 1440;
  if (d > 10) { if (d > 60) this->rs_tries_ = 0; return; }   // окно 10 минут после времени регенерации
  if (this->rs_tries_ >= 3 || now - this->rs_try_ms_ < 150000) return;
  this->rs_tries_++; this->rs_try_ms_ = now;
  this->seq_i_ = 0; this->seq_phase_ = 0;
  this->seq_push_(12, KEY_UNLOCK_MS, 800, GUARD_LOCKED);
  this->seq_push_(2, KEY_HOLD_MS, 700, GUARD_IDLE);
  this->regen_status_("Запускаю повторную регенерацию (" + hhmm(this->rs_min_) + ")");
}

// ---------------------------------------------------------------------------
//  Кнопки клапана: биты 4..7 байта адреса. Кнопка нажата, если её бит стоит
//  в большинстве из последних 13 кадров адреса (одиночный сбойный кадр не считается).
// ---------------------------------------------------------------------------
void RunxinComponent::key_frame_(uint8_t keys) {
  uint8_t old = this->key_win_[this->key_pos_];
  for (uint8_t b = 0; b < 4; b++) {
    if (old & (1 << b)) this->key_cnt_[b]--;
    if (keys & (1 << b)) this->key_cnt_[b]++;
  }
  this->key_win_[this->key_pos_] = keys;
  this->key_pos_ = (this->key_pos_ + 1) % 13;
  uint8_t mask = 0;
  for (uint8_t b = 0; b < 4; b++)
    if (this->key_cnt_[b] >= 7) mask |= (1 << b);
  if (this->cap_on_) { this->cap_keys_ |= mask; if (keys) this->cap_key_frames_++; }

  if (mask != this->key_mask_) {
    this->key_mask_ = mask;
    if (this->buttons_t_ != nullptr) this->buttons_t_->publish_state(key_names(mask));
  }
}

std::string RunxinComponent::key_names(uint8_t mask) {
  static const char *const N[4] = {"Меню", "✓", "▲", "▼"};   // 0x10, 0x20, 0x40, 0x80
  std::string o;
  for (int b = 3; b >= 0; b--)
    if (mask & (1 << b)) { if (!o.empty()) o += "+"; o += N[b]; }
  return o.empty() ? std::string("нет") : o;
}

// ---------------------------------------------------------------------------
//  Сканер кнопок
// ---------------------------------------------------------------------------
#ifdef RUNXIN_RMT
// RMT: кадр закончился (линия не менялась 1 мс). Разбираем участки прямо здесь и сразу ждём следующий кадр.
bool IRAM_ATTR RunxinComponent::rmt_done_(rmt_channel_handle_t ch, const rmt_rx_done_event_data_t *ev, void *arg) {
  auto *self = (RunxinComponent *) arg;
  if (!self->rmt_on_) return false;
  for (size_t i = 0; i < ev->num_symbols; i++) {
    const rmt_symbol_word_t &w = ev->received_symbols[i];
    if (w.duration0) self->cap_isr_(!w.level0, w.duration0); else break;
    if (w.duration1) self->cap_isr_(!w.level1, w.duration1); else break;
  }
  rmt_receive(ch, self->rmt_buf_, sizeof(self->rmt_buf_), &self->rmt_rc_);
  return false;
}

bool RunxinComponent::rmt_start_() {
  if (this->rmt_failed_) return false;
  esp_err_t e;
  if (this->rmt_ch_ == nullptr) {   // канал создаём один раз и не удаляем (удаление сбрасывает вывод)
    rmt_rx_channel_config_t c;
    memset(&c, 0, sizeof(c));
    c.clk_src = RMT_CLK_SRC_DEFAULT;
    c.resolution_hz = 1000000;   // 1 мкс
    c.mem_block_symbols = SOC_RMT_MEM_WORDS_PER_CHANNEL;
    c.gpio_num = (gpio_num_t) this->pin_->get_pin();
    e = rmt_new_rx_channel(&c, &this->rmt_ch_);
    if (e != ESP_OK) { ESP_LOGW(TAG, "RMT недоступен: %s", esp_err_to_name(e)); this->rmt_failed_ = true; this->rmt_ch_ = nullptr; return false; }
    gpio_pullup_dis((gpio_num_t) this->pin_->get_pin());
    rmt_rx_event_callbacks_t cb;
    memset(&cb, 0, sizeof(cb));
    cb.on_recv_done = RunxinComponent::rmt_done_;
    e = rmt_rx_register_event_callbacks(this->rmt_ch_, &cb, this);
    if (e != ESP_OK) { ESP_LOGW(TAG, "RMT: %s", esp_err_to_name(e)); this->rmt_failed_ = true; return false; }
    memset(&this->rmt_rc_, 0, sizeof(this->rmt_rc_));
    this->rmt_rc_.signal_range_min_ns = 500;        // отбрасываем иголки короче 0,5 мкс
    this->rmt_rc_.signal_range_max_ns = 1000000;    // тишина 1 мс = конец кадра
  }
  e = rmt_enable(this->rmt_ch_);
  if (e != ESP_OK) { ESP_LOGW(TAG, "RMT enable: %s", esp_err_to_name(e)); return false; }
  this->rmt_on_ = true;
  e = rmt_receive(this->rmt_ch_, this->rmt_buf_, sizeof(this->rmt_buf_), &this->rmt_rc_);
  if (e != ESP_OK) { ESP_LOGW(TAG, "RMT receive: %s", esp_err_to_name(e)); this->rmt_on_ = false; rmt_disable(this->rmt_ch_); return false; }
  return true;
}

void RunxinComponent::rmt_stop_() {
  if (!this->rmt_on_) return;
  this->rmt_on_ = false;
  if (this->rmt_ch_ != nullptr) rmt_disable(this->rmt_ch_);
}
#endif

// lvl - новый уровень; d - сколько длился закончившийся участок (HIGH, если lvl = LOW)
void IRAM_ATTR RunxinComponent::cap_isr_(bool lvl, uint32_t d) {
  uint16_t d16 = d > 32767 ? 32767 : (uint16_t) d;
  bool was_high = !lvl;
  uint8_t b;
  bool fresh;
  if (was_high) {
    b = d >= 252 ? 63 : d / 4;
    if (this->hist_h_[b] < 65535) this->hist_h_[b]++;
    fresh = this->base_hist_ && this->base_h_[b] == 0;
  } else {
    b = d < 256 ? d / 4 : (d < 2304 ? 64 + (d - 256) / 32 : 128);
    if (this->hist_l_[b] < 65535) this->hist_l_[b]++;
    fresh = this->base_hist_ && this->base_l_[b] == 0;
  }
  // осциллограмма: 16 участков до «ответа» дисплея и 18 после. Ответ - это
  //  * укороченный импульс данных (< 16 мкс) после ненормальной паузы (30..40 мкс) или
  //  * укороченный импульс начала адреса (100..123 мкс вместо ~127) после паузы между кадрами
  uint16_t seg = (uint16_t) (d16 | (was_high ? 0 : 0x8000));
  if (this->tr_cur_ >= 0) {
    uint8_t c = this->tr_cur_;
    if (this->tr_len_[c] < 36) this->tr_[c][this->tr_len_[c]++] = seg;
    if (--this->tr_after_ == 0) { this->tr_cur_ = -1; this->n_tr_++; }
  } else if (was_high && this->n_tr_ < 6 &&
             ((d < 12) || (d < 16 && this->prev_low_ >= 30 && this->prev_low_ <= 40) ||
              (d >= 100 && d <= 123 && this->prev_low_ > 400))) {
    uint8_t c = this->n_tr_;
    uint8_t n = 0;
    for (uint8_t i = 0; i < 16; i++) {
      uint16_t v = this->tr_ring_[(this->tr_ring_pos_ + 48 - 16 + i) % 48];
      if (v) this->tr_[c][n++] = v;
    }
    this->tr_[c][n++] = seg | 0x4000;   // метка: вот он
    this->tr_len_[c] = n;
    this->tr_cur_ = c;
    this->tr_after_ = 18;
  }
  if (!was_high) this->prev_low_ = d16;
  this->tr_ring_[this->tr_ring_pos_] = seg;
  this->tr_ring_pos_ = (this->tr_ring_pos_ + 1) % 48;
  if (fresh && this->n_anom_ < 24) {
    this->anom_[this->n_anom_] = Anom{(uint16_t) (d16 | (was_high ? 0 : 0x8000)), this->last_seg_};
    this->n_anom_++;
  }
  this->last_seg_ = (uint16_t) (d16 | (was_high ? 0 : 0x8000));
}

// h - обычный HIGH (~22), H - адресный (~127), 0/1 - бит (LOW ~22 / ~47), | - пауза, *s9 - укороченный HIGH 9 мкс
std::string RunxinComponent::trace_text_(uint8_t i) {
  std::string o;
  char t[12];
  for (uint8_t k = 0; k < this->tr_len_[i] && o.size() < 120; k++) {
    uint16_t v = this->tr_[i][k];
    bool low = v & 0x8000, mark = v & 0x4000;
    uint16_t d = v & 0x3FFF;
    if (mark) o += '*';
    if (!low) {
      if (d >= 17 && d <= 28) o += 'h';
      else if (d >= 110 && d <= 145) o += 'H';
      else { snprintf(t, sizeof(t), "(H%u)", d); o += t; }
    } else {
      if (d >= 16 && d <= 30) o += '0';
      else if (d >= 40 && d <= 54) o += '1';
      else if (d > 400) { snprintf(t, sizeof(t), "|%u|", d); o += t; }
      else { snprintf(t, sizeof(t), "(L%u)", d); o += t; }
    }
  }
  return o;
}

static void bucket_range(uint8_t b, bool high, char *out, size_t n) {
  if (high) { if (b >= 63) snprintf(out, n, ">=252"); else snprintf(out, n, "%u-%u", b * 4, b * 4 + 3); return; }
  if (b < 64) snprintf(out, n, "%u-%u", b * 4, b * 4 + 3);
  else if (b < 128) snprintf(out, n, "%u-%u", 256 + (b - 64) * 32, 256 + (b - 64) * 32 + 31);
  else snprintf(out, n, ">=2304");
}

// покой: самые частые длительности (в секунду); шаг: где стало заметно больше/меньше, чем в покое
std::string RunxinComponent::hist_text_(const uint16_t *h, const uint16_t *base, uint8_t nb, bool high, bool idle) {
  char b[260], r[24];
  int pos = 0;
  struct It { uint8_t b; float score; } it[130];
  uint8_t ni = 0;
  for (uint8_t i = 0; i < nb; i++) {
    float rc = h[i] / this->cap_secs_, rb = this->base_hist_ ? base[i] / this->base_secs_ : 0;
    if (idle || !this->base_hist_) { if (h[i]) it[ni++] = It{i, rc}; continue; }
    float diff = fabsf(rc - rb);
    if ((base[i] == 0 && h[i] > 0) || diff > fmaxf(3.0f, 0.3f * rb)) it[ni++] = It{i, base[i] == 0 ? 1e6f + h[i] : diff};
  }
  for (uint8_t i = 0; i < ni; i++)   // по убыванию
    for (uint8_t j = i + 1; j < ni; j++) if (it[j].score > it[i].score) { It t = it[i]; it[i] = it[j]; it[j] = t; }
  for (uint8_t k = 0; k < ni && pos < 225; k++) {
    uint8_t i = it[k].b;
    bucket_range(i, high, r, sizeof(r));
    float rc = h[i] / this->cap_secs_;
    if (idle || !this->base_hist_) pos += snprintf(b + pos, sizeof(b) - pos, "%s:%.0f ", r, rc);
    else if (base[i] == 0) pos += snprintf(b + pos, sizeof(b) - pos, "НОВЫЕ %s:%u ", r, h[i]);
    else pos += snprintf(b + pos, sizeof(b) - pos, "%s:%.0f>%.0f ", r, base[i] / this->base_secs_, rc);
  }
  if (pos == 0) pos = snprintf(b, sizeof(b), idle ? "нет импульсов" : "как в покое");
  return std::string(b, pos);
}
void RunxinComponent::start_capture(const std::string &step, float seconds) {
  if (this->cap_on_) return;
  if (seconds < 1) seconds = 1;
  if (seconds > 15) seconds = 15;
  this->cap_step_ = step;
  memset(this->cap_nv_, 0, sizeof(this->cap_nv_));
  this->cap_n_other_ = 0;
  this->n_odd_ = 0;
  this->cap_keys_ = 0;
  this->cap_key_frames_ = 0;
  memset(this->hist_h_, 0, sizeof(this->hist_h_));
  memset(this->hist_l_, 0, sizeof(this->hist_l_));
  memset(this->ahist_, 0, sizeof(this->ahist_));
  this->a_n_ = 0; this->a_min_ = 1e9f; this->a_max_ = -1e9f; this->a_sum_ = 0;
  this->n_anom_ = 0;
  this->cap_secs_ = seconds;
  this->n_tr_ = 0; this->tr_cur_ = -1; memset(this->tr_len_, 0, sizeof(this->tr_len_));
  memset(this->tr_ring_, 0, sizeof(this->tr_ring_));
  for (uint8_t i = 0; i < this->n_probes_; i++) {
    KeyProbe &p = this->probes_[i];
    p.n = 0; p.edges = 0; p.low_us = 0; p.high_us = 0;
    p.lvl = p.isr.digital_read();
    p.last_us = micros();
    p.pin->attach_interrupt(KeyProbe::intr, &p, gpio::INTERRUPT_ANY_EDGE);
    p.attached = true;
  }
  this->rmt_used_ = false;
#ifdef RUNXIN_RMT
  this->rmt_used_ = this->rmt_start_();
#endif
  this->cap_start_us_ = micros();
  this->cap_end_ms_ = millis() + (uint32_t) (seconds * 1000);
  this->cap_on_ = true;
  if (this->kc_t_[0] != nullptr) this->kc_t_[0]->publish_state("capturing:" + step);
  ESP_LOGI(TAG, "Сканер кнопок: шаг «%s», %.0f с", step.c_str(), seconds);
}

void RunxinComponent::capture_pair_(uint8_t addr, uint8_t val) {
  uint8_t idx;
  if (addr < NADDR) idx = addr;
  else if (addr >= 64 && addr < 64 + NADDR) idx = NADDR + addr - 64;
  else {
    uint16_t k = ((uint16_t) addr << 8) | val;
    for (uint8_t i = 0; i < this->cap_n_other_; i++) if (this->cap_other_addr_[i] == k) return;
    if (this->cap_n_other_ < 8) this->cap_other_addr_[this->cap_n_other_++] = k;
    return;
  }
  for (uint8_t i = 0; i < this->cap_nv_[idx]; i++) if (this->cap_vals_[idx][i] == val) return;
  if (this->cap_nv_[idx] < 4) this->cap_vals_[idx][this->cap_nv_[idx]++] = val;
}

std::string RunxinComponent::describe_probe_(KeyProbe &p) {
  char b[260];
  int pos = 0;
  uint32_t tot = p.low_us + p.high_us + (micros() - p.last_us);
  uint32_t low = p.low_us + (p.lvl ? 0 : micros() - p.last_us);
  if (p.edges == 0)
    return std::string("нет сигнала, всё время ") + (p.lvl ? "HIGH" : "LOW");
  pos += snprintf(b + pos, sizeof(b) - pos, "e=%u L=%u%%", (unsigned) p.edges, (unsigned) (tot ? low * 100ULL / tot : 0));
  uint16_t hmin = 65535, hmax = 0, lmin = 65535, lmax = 0;
  for (uint16_t i = 0; i < p.n; i++) {
    uint16_t v = p.d[i] & 0x7FFF;
    if (v >= 2000) continue;
    if (p.d[i] & 0x8000) { if (v < hmin) hmin = v; if (v > hmax) hmax = v; }
    else { if (v < lmin) lmin = v; if (v > lmax) lmax = v; }
  }
  if (hmax) pos += snprintf(b + pos, sizeof(b) - pos, " H%u-%u", hmin, hmax);
  if (lmax) pos += snprintf(b + pos, sizeof(b) - pos, " L%u-%u", lmin, lmax);
  // кадры: границы - паузы > GAP_US; биты - длительность LOW (как у дисплея)
  struct Sig { uint8_t n; uint32_t bits; uint16_t c; } sig[6]{};
  uint8_t ns = 0, nl = 0;
  uint32_t bits = 0;
  auto flush = [&]() {
    if (nl == 0) return;
    for (uint8_t i = 0; i < ns; i++) if (sig[i].n == nl && sig[i].bits == bits) { sig[i].c++; nl = 0; bits = 0; return; }
    if (ns < 6) sig[ns++] = Sig{nl, bits, 1};
    nl = 0; bits = 0;
  };
  for (uint16_t i = 0; i < p.n; i++) {
    uint16_t v = p.d[i] & 0x7FFF;
    bool hi = p.d[i] & 0x8000;
    if (v > GAP_US) { flush(); continue; }
    if (!hi) { if (nl < 32 && v > BIT_THR) bits |= (1u << nl); if (nl < 255) nl++; }
  }
  flush();
  for (uint8_t i = 0; i < ns && pos < 230; i++)
    pos += snprintf(b + pos, sizeof(b) - pos, " [%u:%X x%u]", sig[i].n, (unsigned) sig[i].bits, sig[i].c);
  if (p.n >= KS_BUF) pos += snprintf(b + pos, sizeof(b) - pos, " +");
  return std::string(b, pos > 0 ? pos : 0);
}

void RunxinComponent::finish_capture_() {
  this->cap_on_ = false;
#ifdef RUNXIN_RMT
  this->rmt_stop_();
#endif
  for (uint8_t i = 0; i < this->n_probes_; i++)
    if (this->probes_[i].attached) { this->probes_[i].pin->detach_interrupt(); this->probes_[i].attached = false; }
  bool idle = this->cap_step_ == "idle";
  bool full = this->cap_step_.rfind("scr", 0) == 0;   // шаги обучения экрана: весь экран целиком
  // --- DATA: адреса, где значения отличаются от эталона
  char b[260];
  int pos = 0;
  if (idle) {
    memcpy(this->base_vals_, this->cap_vals_, sizeof(this->base_vals_));
    memcpy(this->base_nv_, this->cap_nv_, sizeof(this->base_nv_));
    this->n_base_odd_ = this->n_odd_;
    memcpy(this->base_odd_, this->odd_, sizeof(this->odd_));
    this->has_base_ = true;
  }
  for (uint8_t a = 0; a < 2 * NADDR && pos < 215; a++) {
    bool diff = idle || full || !this->has_base_;
    if (!diff)
      for (uint8_t i = 0; i < this->cap_nv_[a] && !diff; i++) {
        bool found = false;
        for (uint8_t j = 0; j < this->base_nv_[a]; j++) if (this->base_vals_[a][j] == this->cap_vals_[a][i]) found = true;
        if (!found) diff = true;
      }
    if (!diff || this->cap_nv_[a] == 0) continue;
    if (idle && this->cap_nv_[a] == 1) continue;   // в эталоне показываем только мигающие адреса
    if (a < NADDR) pos += snprintf(b + pos, sizeof(b) - pos, "%u=", a);
    else pos += snprintf(b + pos, sizeof(b) - pos, "%u=", 64 + a - NADDR);
    for (uint8_t i = 0; i < this->cap_nv_[a]; i++) pos += snprintf(b + pos, sizeof(b) - pos, "%s%02X", i ? "/" : "", this->cap_vals_[a][i]);
    pos += snprintf(b + pos, sizeof(b) - pos, " ");
  }
  for (uint8_t i = 0; i < this->cap_n_other_ && pos < 220; i++)
    pos += snprintf(b + pos, sizeof(b) - pos, "A%u=%02X ", this->cap_other_addr_[i] >> 8, this->cap_other_addr_[i] & 0xFF);
  for (uint8_t i = 0; i < this->n_odd_ && pos < 225; i++) {
    bool in_base = false;
    if (!idle) for (uint8_t j = 0; j < this->n_base_odd_; j++)
      if (this->base_odd_[j].fh == this->odd_[i].fh && this->base_odd_[j].n == this->odd_[i].n && this->base_odd_[j].bits == this->odd_[i].bits) in_base = true;
    if (in_base) continue;
    pos += snprintf(b + pos, sizeof(b) - pos, "?h%u0n%u:%X x%u ", this->odd_[i].fh, this->odd_[i].n, (unsigned) this->odd_[i].bits, this->odd_[i].count);
  }
  if (pos == 0) pos = snprintf(b, sizeof(b), idle ? "эталон записан" : "без изменений");
  std::string data = std::string("КНОПКИ: ") + key_names(this->cap_keys_) +
                     (this->cap_key_frames_ ? " (" + std::to_string(this->cap_key_frames_) + " кадров с битами кнопок) | " : " | ") + std::string(b, pos);
  if (this->kc_t_[1] != nullptr) this->kc_t_[1]->publish_state(this->cap_step_ + "|" + data);
  // «сырые» импульсы
  std::string th = std::string(this->rmt_used_ ? "[RMT] " : "") + this->hist_text_(this->hist_h_, this->base_h_, 64, true, idle);
  std::string tl = this->hist_text_(this->hist_l_, this->base_l_, 129, false, idle);
  std::string ta;
  {
    char a[260];
    int p2 = 0;
    for (uint8_t i = 0; i < this->n_anom_ && p2 < 235; i++) {
      const Anom &x = this->anom_[i];
      p2 += snprintf(a + p2, sizeof(a) - p2, "%s%u(после %s%u) ", (x.d & 0x8000) ? "L" : "H", x.d & 0x7FFF, (x.prev & 0x8000) ? "L" : "H", x.prev & 0x7FFF);
    }
    if (p2 == 0) p2 = snprintf(a, sizeof(a), idle ? "эталон импульсов записан" : "необычных импульсов нет");
    ta.assign(a, p2);
  }
  // аналог
  std::string tad;
  if (this->adc_) {
    char a[260];
    int p3 = 0;
    if (this->a_n_ == 0) p3 = snprintf(a, sizeof(a), "нет замеров");
    else {
      p3 += snprintf(a + p3, sizeof(a) - p3, "n=%u ср=%.1f%% мин=%.1f макс=%.1f |", (unsigned) this->a_n_, this->a_sum_ / this->a_n_, this->a_min_, this->a_max_);
      for (uint8_t i = 0; i < 50 && p3 < 235; i++) {
        float sh = this->ahist_[i] * 100.0f / this->a_n_;
        float bs = (!idle && this->a_base_n_) ? this->abase_[i] * 100.0f / this->a_base_n_ : -1;
        if (sh < 0.5f && bs < 0.5f) continue;
        if (bs < 0) p3 += snprintf(a + p3, sizeof(a) - p3, " %u-%u%%:%.0f", i * 2, i * 2 + 2, sh);
        else p3 += snprintf(a + p3, sizeof(a) - p3, " %u-%u%%:%.0f>%.0f", i * 2, i * 2 + 2, bs, sh);
      }
    }
    tad.assign(a, p3);
    if (idle) { memcpy(this->abase_, this->ahist_, sizeof(this->abase_)); this->a_base_n_ = this->a_n_; }
  } else {
    tad = "аналоговый вход не подключён";
  }
  if (this->kc_t_[8] != nullptr) this->kc_t_[8]->publish_state(this->cap_step_ + "|" + tad);
  if (this->tr_cur_ >= 0) { this->tr_cur_ = -1; this->n_tr_++; }   // запись оборвалась концом захвата
  for (uint8_t i = 0; i < 2; i++) {   // по 3 осциллограммы на датчик
    std::string tt;
    for (uint8_t k = i * 3; k < i * 3 + 3 && k < this->n_tr_; k++) tt += (tt.empty() ? "" : " / ") + this->trace_text_(k);
    if (tt.size() > 240) tt.resize(240);
    if (tt.empty()) tt = "нет";
    if (this->kc_t_[9 + i] != nullptr) this->kc_t_[9 + i]->publish_state(this->cap_step_ + "|" + tt);
    ESP_LOGI(TAG, "Сканер: осциллограммы %u: %s", i + 1, tt.c_str());
  }
  ESP_LOGI(TAG, "Сканер: аналог: %s", tad.c_str());
  if (idle) {
    memcpy(this->base_h_, this->hist_h_, sizeof(this->base_h_));
    memcpy(this->base_l_, this->hist_l_, sizeof(this->base_l_));
    this->base_secs_ = this->cap_secs_;
    this->base_hist_ = true;
  }
  if (this->kc_t_[5] != nullptr) this->kc_t_[5]->publish_state(this->cap_step_ + "|" + th);
  if (this->kc_t_[6] != nullptr) this->kc_t_[6]->publish_state(this->cap_step_ + "|" + tl);
  if (this->kc_t_[7] != nullptr) this->kc_t_[7]->publish_state(this->cap_step_ + "|" + ta);
  ESP_LOGI(TAG, "Сканер: HIGH: %s", th.c_str());
  ESP_LOGI(TAG, "Сканер: LOW: %s", tl.c_str());
  ESP_LOGI(TAG, "Сканер: необычные: %s", ta.c_str());
  for (uint8_t i = 0; i < this->n_probes_; i++) {
    std::string d = this->describe_probe_(this->probes_[i]);
    if (idle) this->probes_[i].base = d;
    if (this->kc_t_[2 + i] != nullptr) this->kc_t_[2 + i]->publish_state(this->cap_step_ + "|" + d);
    ESP_LOGI(TAG, "Сканер: K%u: %s", i + 1, d.c_str());
  }
  ESP_LOGI(TAG, "Сканер: DATA: %s", data.c_str());
  if (this->kc_t_[0] != nullptr) this->kc_t_[0]->publish_state("done:" + this->cap_step_);
}

void RunxinComponent::dump_config() {
  ESP_LOGCONFIG(TAG, "Runxin display sniffer, модель клапана: %s", this->model_.c_str());
  LOG_PIN("  Pin: ", this->pin_);
  ESP_LOGCONFIG(TAG, "  Water used total (restored): %.2f m3", this->total_);
}

void RunxinComponent::loop() {
  while (this->rb_tail_ != this->rb_head_) {
    __sync_synchronize();
    uint16_t p = this->rb_[this->rb_tail_];
    this->rb_tail_ = (this->rb_tail_ + 1) % RB_SIZE;
    uint8_t addr = p >> 8, val = p & 0xFF;
    if (this->cap_on_)
      this->capture_pair_(addr, val);
    // байт адреса: младшие 4 бита - номер байта экрана, старшие - нажатые кнопки
    // (0x10 Меню, 0x20 ✓, 0x40 ▼, 0x80 ▲). Значение байта от кнопок не зависит.
    uint8_t keys = addr >> 4;
    this->key_frame_(keys);
    addr &= 0x0F;

    if (addr < NADDR) {
      this->mem_[addr] = val;
      this->seen_mask_ |= (1u << addr);
      if (addr == 12) {
        if (this->seen_mask_ == 0x1FFF) {
          uint8_t sum = 0;
          for (uint8_t i = 0; i < 12; i++)
            sum += this->mem_[i];
          if (sum == val) {
            this->snap_valid_ = true;
            this->last_ok_ms_ = millis();
            this->good_snaps_++;
            // кадр-кандидат: принимаем экран, только если он не менялся STABLE_MS
            // (при смене экрана клапан на долю секунды выводит смесь двух экранов)
            if (memcmp(this->cand_, this->mem_, NADDR) != 0) {
              memcpy(this->cand_, this->mem_, NADDR);
              this->cand_ms_ = this->last_ok_ms_;
            }
          } else {
            this->checksum_errors_++;
          }
        }
        this->seen_mask_ = 0;
      }
    }
  }

  uint32_t now = millis();
  this->slot_scan_loop_(now);
  this->key_out_test_loop_(now);
  if (this->st_on_ && (int32_t) (now - this->st_until_) >= 0) {
    this->st_on_ = false;
    for (uint8_t t = 0; t < 2; t++) {
      char b[250];
      uint32_t n = this->st_n_[t];
      uint8_t nl = t == 0 ? 9 : 10;
      int pos = snprintf(b, sizeof(b), "%s n=%u H:", t == 0 ? "A" : "B", (unsigned) n);
      for (uint8_t i = 0; i <= nl && n; i++) pos += snprintf(b + pos, sizeof(b) - pos, " %.1f", (float) this->st_hs_[t][i] / n);
      pos += snprintf(b + pos, sizeof(b) - pos, " L:");
      for (uint8_t i = 0; i < nl && n; i++) pos += snprintf(b + pos, sizeof(b) - pos, " %.1f", (float) this->st_ls_[t][i] / n);
      ESP_LOGI(TAG, "Статистика: %s", b);
      if (this->kc_t_[1 + t] != nullptr) this->kc_t_[1 + t]->publish_state(std::string("stats|") + b);
    }
    {
      char b[200];
      snprintf(b, sizeof(b), "stats|пауза после A: %u мкс (%u…%u), после B: %u мкс (%u…%u)",
               (unsigned) (this->st_gap_n_[0] ? this->st_gap_sum_[0] / this->st_gap_n_[0] : 0), (unsigned) this->st_gap_min_[0], (unsigned) this->st_gap_max_[0],
               (unsigned) (this->st_gap_n_[1] ? this->st_gap_sum_[1] / this->st_gap_n_[1] : 0), (unsigned) this->st_gap_min_[1], (unsigned) this->st_gap_max_[1]);
      ESP_LOGI(TAG, "Статистика: %s", b);
      if (this->kc_t_[3] != nullptr) this->kc_t_[3]->publish_state(b);
    }
    if (this->kc_t_[0] != nullptr) this->kc_t_[0]->publish_state("stats|готово");
  }
  if (this->inj_on_ && this->inj_every_ == 0) {
    // режим «вместо экрана»: кадр A каждые ~4 мс, между кадрами ISR принимает ответы
    while (this->inj_on_ && (int32_t) (millis() - this->inj_until_) < 0) {
      if (!this->last_level_ && micros() - this->last_edge_us_ > 300) {
        InterruptLock lock;
        this->inject_frame_isr_();
      }
      uint32_t t0 = micros();
      while (micros() - t0 < 3300) { if (micros() - t0 > 3000) yield(); }
      yield();
    }
  }
  if (this->inj_on_ && (int32_t) (now - this->inj_until_) >= 0) {
    this->inj_on_ = false;
    char b[220];
    snprintf(b, sizeof(b), "inject|кнопки %s: отправлено %u кадров, линия занята %u",
             key_names(this->inj_keys_).c_str(), (unsigned) this->inj_sent_, (unsigned) this->inj_busy_);
    if (!this->inj_quiet_) {
      ESP_LOGI(TAG, "Свой кадр: %s", b);
      if (this->kc_t_[0] != nullptr) this->kc_t_[0]->publish_state(b);
    }
  }
  this->seq_loop_(now);
  this->ab_loop_(now);
  this->rs_loop_(now);
  this->brine_loop_(now);
  if (this->press_on_ && (int32_t) (now - this->press_until_ms_) >= 0) {
    this->press_on_ = false;
    char b[160];
    uint32_t held = this->press_held_, lost = this->press_lost_;
    snprintf(b, sizeof(b), "press|прижато %u из %u; ответ основной платы: %s (%u кадров)", (unsigned) held, (unsigned) (held + lost),
             key_names(this->press_echo_).c_str(), (unsigned) this->press_echo_n_);
    ESP_LOGI(TAG, "Нажатие из HA: %s", b);
    if (this->kc_t_[0] != nullptr) this->kc_t_[0]->publish_state(b);
  }
  if (this->cap_on_ && this->adc_) {
    // аналог: короткая серия замеров, только в паузе между кадрами (LOW дольше 150 мкс)
    uint32_t t0 = micros();
    while (micros() - t0 < 1500) {
      uint32_t e = this->last_edge_us_;
      if (this->last_level_ || micros() - e < 150) continue;
      float v = this->adc_();
      if (this->last_edge_us_ != e || this->last_level_) continue;   // во время замера пришёл импульс
      float pc = this->adc_scale_ > 0 ? v / this->adc_scale_ * 100.0f : v;
      int b = (int) (pc / 2.0f);
      if (b < 0) b = 0;
      if (b > 49) b = 49;
      if (this->ahist_[b] < 65535) this->ahist_[b]++;
      this->a_n_++; this->a_sum_ += pc;
      if (pc < this->a_min_) this->a_min_ = pc;
      if (pc > this->a_max_) this->a_max_ = pc;
      delayMicroseconds(200);
    }
  }
  if (this->cap_on_ && (int32_t) (now - this->cap_end_ms_) >= 0)
    this->finish_capture_();
  if (this->snap_valid_ && now - this->cand_ms_ >= STABLE_MS &&
      (this->first_snap_ || memcmp(this->cand_, this->last_snap_, NADDR) != 0)) {
    memcpy(this->snap_, this->cand_, NADDR);
    memcpy(this->last_snap_, this->cand_, NADDR);
    this->first_snap_ = false;
    this->process_snapshot_();
  }

  if (now - this->last_check_ms_ >= 1000) {
    this->last_check_ms_ = now;
    if (this->snap_valid_ && !this->first_snap_)
      this->update_regen_(now);
    bool ok = this->snap_valid_ && (now - this->last_ok_ms_) < 3000;
    this->integrate_flow_(now, ok);
    this->publish_bin_(this->data_ok_b_, this->l_ok_, ok);
    this->publish_float_(this->cs_err_s_, this->l_cs_, (float) this->checksum_errors_);

    if (this->raw_t_ != nullptr && this->snap_valid_ && now - this->last_raw_ms_ >= 10000) {
      this->last_raw_ms_ = now;
      char buf[3 * NADDR * 2 + 8];
      int pos = 0;
      for (uint8_t i = 0; i < NADDR; i++)
        pos += snprintf(buf + pos, sizeof(buf) - pos, "%02X ", this->snap_[i]);
      if (pos > 0)
        buf[pos - 1] = 0;
      this->publish_text_(this->raw_t_, this->l_raw_, buf);
    }
  }
}

// ---------------------------------------------------------------------------
//  Расшифровка экрана
// ---------------------------------------------------------------------------
char RunxinComponent::digit_(uint8_t pos) const {
  uint8_t p = 0;
  for (uint8_t s = 0; s < 7; s++)
    if (this->lit_(s, pos))
      p |= (1u << s);
  return seg_to_char(p);
}

void RunxinComponent::process_snapshot_() {
  char d[5];
  for (uint8_t i = 0; i < 5; i++)
    d[i] = this->digit_(i);

  bool dp = this->lit_(A_DP, B_DP);
  bool colon2 = this->lit_(A_COLON2, B_COLON2);
  bool dash = this->lit_(A_DASH, B_DASH);
  bool m3 = this->lit_(A_M3, B_M3);
  bool m3h = this->lit_(A_M3H, B_M3H);
  bool clock = this->lit_(A_CLOCK, B_CLOCK);
  bool key = this->lit_(A_KEY, B_KEY);
  bool wrench = this->lit_(A_WRENCH, B_WRENCH);

  int stage = 0;
  if (this->lit_(A_ST2, B_ST2)) stage = 2;
  else if (this->lit_(A_ST3, B_ST3)) stage = 3;
  else if (this->lit_(A_ST4, B_ST4)) stage = 4;
  else if (this->lit_(A_ST5, B_ST5)) stage = 5;

  // строка "как на экране"
  std::string disp;
  if (d[0] != ' ')
    disp += d[0];
  if (dash)
    disp += '-';
  disp += d[1];
  disp += d[2];
  // на экранах времени двоеточие мигает — показываем его всегда, чтобы текст не скакал "14:50" <-> "1450"
  if ((dp && colon2) || (!dp && (clock || stage > 0)))
    disp += ':';
  else if (dp)
    disp += '.';
  disp += d[3];
  disp += d[4];
  size_t first = disp.find_first_not_of(' ');
  disp = first == std::string::npos ? "" : disp.substr(first);
  if (m3) disp += " m³";
  if (m3h) disp += " m³/h";

  // число из цифр 1..4
  std::string num;
  bool num_ok = true;
  for (uint8_t i = 1; i <= 4; i++) {
    if (d[i] == ' ') {
      if (!num.empty()) num_ok = false;
      continue;
    }
    if (d[i] < '0' || d[i] > '9') num_ok = false;
    num += d[i];
    if (i == 2 && dp && !colon2) num += '.';
  }
  if (num.empty()) num_ok = false;
  float value = num_ok ? strtof(num.c_str(), nullptr) : NAN;

  // время ЧЧ:ММ из цифр 1..4 (пустой разряд = 0)
  bool time_ok = true;
  for (uint8_t i = 1; i <= 4; i++)
    if (d[i] != ' ' && (d[i] < '0' || d[i] > '9')) time_ok = false;
  char tbuf[6];
  snprintf(tbuf, sizeof(tbuf), "%c%c:%c%c", d[1] == ' ' ? '0' : d[1], d[2] == ' ' ? '0' : d[2],
           d[3] == ' ' ? '0' : d[3], d[4] == ' ' ? '0' : d[4]);
  int mm = (tbuf[0] - '0') * 10 + (tbuf[1] - '0');
  int ss = (tbuf[3] - '0') * 10 + (tbuf[4] - '0');

  const char *screen;
  if (wrench) screen = "Меню";
  else if (stage) screen = "Регенерация";
  else if (m3) screen = "Остаток";
  else if (m3h) screen = "Расход";
  else if (clock) screen = "Время";
  else if (dp && colon2) screen = "Время регенерации";
  else screen = "Неизвестно";

  ESP_LOGD(TAG, "Экран: %-18s [%s]", screen, disp.c_str());

  this->publish_text_(this->display_t_, this->l_display_, disp);
  this->publish_text_(this->screen_t_, this->l_screen_, screen);
  this->publish_bin_(this->menu_b_, this->l_menu_, wrench);
  this->publish_bin_(this->lock_b_, this->l_lock_, key);

  if (wrench)
    return;  // значения меню не публикуем

  // Во время регенерации клапан чередует экран этапа (15 с) с экраном часов (15 с).
  // Поэтому регенерация "защёлкивается": держится, пока экран этапа был не дольше
  // REGEN_HOLD_MS назад, иначе она мигала бы каждые 15 с.
  uint32_t now = millis();
  if (stage > 0) {
    this->last_stage_ = stage;
    this->last_stage_ms_ = now;
    if (time_ok) this->last_stage_rem_ = mm + ss / 60.0f;
  }
  this->update_regen_(now);
  if (stage > 0)
    return;

  // объём и расход всегда с десятичной точкой, без двоеточия и значка часов;
  // иначе это переходный кадр — не публикуем
  bool vol_ok = num_ok && dp && !colon2 && !clock && !(m3 && m3h);

  if (m3 && vol_ok) {
    this->publish_float_(this->remaining_s_, this->l_remaining_, value);
    this->handle_remaining_(value);
  } else if (m3h && vol_ok) {
    this->publish_float_(this->flow_s_, this->l_flow_, value);
    this->flow_ = value;
    this->flow_ms_ = millis();
  } else if (clock && time_ok) {
    this->publish_text_(this->valve_time_t_, this->l_vtime_, tbuf);
    if (mm < 24 && ss < 60) { this->vclock_min_ = mm * 60 + ss; this->vclock_ms_ = millis(); }
  } else if (dp && colon2 && time_ok) {
    this->publish_text_(this->regen_start_t_, this->l_rstart_, tbuf);
    if (mm < 24 && ss < 60) this->rstart_min_ = mm * 60 + ss;
  }
}

void RunxinComponent::update_regen_(uint32_t now) {
  // now мог быть взят до того, как в этом же проходе пришёл экран этапа (last_stage_ms_ свежее now):
  // тогда разность "отрицательная" и без этой проверки регенерация на миг сбрасывалась
  uint32_t age = (int32_t) (now - this->last_stage_ms_) > 0 ? now - this->last_stage_ms_ : 0;
  bool regen = this->last_stage_ > 0 && age < REGEN_HOLD_MS;
  if (!regen) this->last_stage_ = 0;
  int st = regen ? this->last_stage_ : 0;
  this->publish_bin_(this->regen_b_, this->l_regen_, regen);
  this->publish_float_(this->stage_num_s_, this->l_stage_num_, (float) st);
  this->publish_text_(this->stage_t_, this->l_stage_, stage_name(st));
  float rem = 0;
  if (regen) {
    rem = this->last_stage_rem_ - age / 60000.0f;
    if (rem < 0) rem = 0;
    rem = roundf(rem * 10.0f) / 10.0f;
  }
  this->publish_float_(this->stage_rem_s_, this->l_stage_rem_, rem);
}

// Остаток дошёл до 0 и ждёт времени регенерации: клапан больше не уменьшает его,
// поэтому воду считаем по мгновенному расходу (экран расхода раз в ~минуту).
void RunxinComponent::integrate_flow_(uint32_t now, bool link_ok) {
  uint32_t dt = now - this->int_ms_;
  this->int_ms_ = now;
  if (this->external_ && (now - this->external_ms_) < EXTERNAL_HOLD_MS) {
    this->flow_acc_ = 0;  // HA досчитывает воду по второму клапану (add_total)
    return;
  }
  bool zero = this->last_remaining_ >= 0 && this->last_remaining_ < 0.005f;
  bool fresh = this->flow_ms_ != 0 && (now - this->flow_ms_) < FLOW_STALE_MS;
  if (!zero || !link_ok || this->l_regen_ == 1 || !fresh || dt > 5000) {
    if (!zero) this->flow_acc_ = 0;
    return;
  }
  if (this->flow_ > 0)
    this->flow_acc_ += this->flow_ * (dt / 3600000.0f);
  if (this->flow_acc_ >= 0.01f) {
    float add = floorf(this->flow_acc_ * 100.0f) / 100.0f;
    this->flow_acc_ -= add;
    this->total_ = roundf((this->total_ + add) * 100.0f) / 100.0f;
    this->persist_(false);
    if (this->total_s_ != nullptr)
      this->total_s_->publish_state(this->total_);
    ESP_LOGD(TAG, "Остаток 0: по расходу %.2f m3/h +%.2f m3, всего %.2f", this->flow_, add, this->total_);
  }
}

void RunxinComponent::handle_remaining_(float r) {
  if (this->last_remaining_ >= 0) {
    float delta = this->last_remaining_ - r;
    // уменьшение = израсходовано; рост = прошла регенерация, не считаем
    // больше 0.3 м³ за один шаг не бывает (экран обновляется каждые 0.01 м³)
    if (delta > 0.0049f && delta < 0.3f) {
      this->total_ = roundf((this->total_ + delta) * 100.0f) / 100.0f;
      this->persist_(false);
      if (this->total_s_ != nullptr)
        this->total_s_->publish_state(this->total_);
    }
  }
  this->last_remaining_ = r;
}

// ---------------------------------------------------------------------------
//  Публикация только при изменении
// ---------------------------------------------------------------------------
void RunxinComponent::persist_(bool force) {
#ifdef USE_ESP8266
  this->pref_rtc_.save(&this->total_);
  float step = this->total_ * 0.05f;
  if (step < 0.01f)
    step = 0.01f;
  if (step > 0.10f)
    step = 0.10f;
#else
  const float step = 0.01f;
#endif
  if (force || this->total_ - this->saved_total_ >= step - 0.0001f) {
    this->pref_flash_.save(&this->total_);
    global_preferences->sync();
    this->saved_total_ = this->total_;
  }
}

// HA добавляет воду, посчитанную по второму клапану (когда у этого остаток 0)
void RunxinComponent::add_total(float v) {
  if (!std::isfinite(v) || v <= 0 || v > 1.0f) return;
  this->ext_acc_ += v;
  if (this->ext_acc_ >= 0.01f) {
    float add = floorf(this->ext_acc_ * 100.0f) / 100.0f;
    this->ext_acc_ -= add;
    this->total_ = roundf((this->total_ + add) * 100.0f) / 100.0f;
    this->persist_(false);
    if (this->total_s_ != nullptr)
      this->total_s_->publish_state(this->total_);
  }
  ESP_LOGD(TAG, "Добавлено извне %.4f m3, всего %.2f", v, this->total_);
}

void RunxinComponent::set_external(bool on) {
  if (on != this->external_)
    ESP_LOGI(TAG, "Учёт при остатке 0: %s", on ? "по второму клапану (HA)" : "по мгновенному расходу");
  this->external_ = on;
  this->external_ms_ = millis();
}

void RunxinComponent::set_total(float v) {
  if (!std::isfinite(v) || v < 0)
    return;
  this->total_ = roundf(v * 100.0f) / 100.0f;
  this->persist_(true);
  if (this->total_s_ != nullptr)
    this->total_s_->publish_state(this->total_);
  ESP_LOGI(TAG, "Water used total set to %.2f m3", this->total_);
}

void RunxinComponent::publish_text_(text_sensor::TextSensor *s, std::string &last, const std::string &v) {
  if (s == nullptr || last == v)
    return;
  last = v;
  s->publish_state(v);
}

void RunxinComponent::publish_float_(sensor::Sensor *s, float &last, float v) {
  if (s == nullptr || (!std::isnan(last) && fabsf(last - v) < 0.0001f))
    return;
  last = v;
  s->publish_state(v);
}

void RunxinComponent::publish_bin_(binary_sensor::BinarySensor *s, int8_t &last, bool v) {
  if (s == nullptr || last == (int8_t) v)
    return;
  last = v;
  s->publish_state(v);
}

}  // namespace runxin
}  // namespace esphome
