#include "runxin.h"
#include "esphome/core/log.h"
#include "esphome/core/defines.h"
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>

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
  uint8_t d8 = d > 255 ? 255 : (uint8_t) d;

  if (!lvl) {
    // закончился HIGH
    if (!self->in_frame_) {
      self->in_frame_ = true;
      self->n_ = 0;
      self->first_high_ = d8;
    }
  } else {
    // закончился LOW
    if (d > GAP_US) {
      if (self->in_frame_)
        self->finish_frame_();
      self->in_frame_ = false;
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
}

void RunxinComponent::dump_config() {
  ESP_LOGCONFIG(TAG, "Runxin F63P3 display sniffer:");
  LOG_PIN("  Pin: ", this->pin_);
  ESP_LOGCONFIG(TAG, "  Water used total (restored): %.2f m3", this->total_);
}

void RunxinComponent::loop() {
  while (this->rb_tail_ != this->rb_head_) {
    __sync_synchronize();
    uint16_t p = this->rb_[this->rb_tail_];
    this->rb_tail_ = (this->rb_tail_ + 1) % RB_SIZE;
    uint8_t addr = p >> 8, val = p & 0xFF;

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
    } else if (addr >= 64 && addr < 64 + NADDR) {
      this->mem2_[addr - 64] = val;
      this->mem2_seen_ = true;
    }
  }

  uint32_t now = millis();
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
      if (this->mem2_seen_) {
        pos += snprintf(buf + pos, sizeof(buf) - pos, "| ");
        for (uint8_t i = 0; i < NADDR; i++)
          pos += snprintf(buf + pos, sizeof(buf) - pos, "%02X ", this->mem2_[i]);
      }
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
  } else if (dp && colon2 && time_ok) {
    this->publish_text_(this->regen_start_t_, this->l_rstart_, tbuf);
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
