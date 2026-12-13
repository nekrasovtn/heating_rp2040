#pragma once
// ============================================================================
//  Логика водоподготовки на ESP32 (плата оксидайзера = "мозг").
//  Всё, что раньше считал Home Assistant: соль, BB20, ресурс и прогноз
//  регенерации, байпас, септик, уведомления. HA только показывает и хранит
//  историю. Состояние сохраняется во flash (NVS) и переживает отключения.
// ============================================================================
#include <cmath>
#include <cstring>
#include <string>
#include <deque>
#include "esphome/core/hal.h"
#include "esphome/core/log.h"
#include "esphome/core/helpers.h"
#include "esphome/core/preferences.h"
#include "esphome/core/time.h"

namespace voda {

static const char *const TAG = "voda";
static const uint32_t PERSIST_MAGIC = 0x564F4401;  // "VOD" v1

struct Persist {
  uint32_t magic;
  float salt_mark_kg;     // соли было при последней отметке
  int32_t regen_count;    // регенераций умягчителя с отметки
  float bb_in_base;       // счётчик оксидайзера в момент замены BB20 вход
  float bb_out_base;
  uint32_t bb_in_date;    // дата замены (epoch, с)
  uint32_t bb_out_date;
  double septic_l;        // всего ушло в септик, л
  float cap_ox;           // ресурс между регенерациями, м³
  float cap_so;
  uint32_t ring_hour;     // epoch-час текущей ячейки почасовых колец
  uint8_t ring_idx;
  float ox[24];           // расход по часам за сутки: оксидайзер
  float so[24];           //                           умягчитель
  float bpox[24];         // "чистый" расход для байпаса (оба клапана в норме)
  float bpso[24];
  float sep[24];          // септик, л
};

struct In {
  // клапаны
  float ox_total{NAN}, so_total{NAN}, ox_rem{NAN}, so_rem{NAN};
  bool ox_regen{false}, so_regen{false}, ox_link{false}, so_link{false};
  int ox_stage{0}, so_stage{0};
  float ox_stage_rem{0}, so_stage_rem{0};
  int ox_start_min{-1}, so_start_min{-1};  // время регенерации из меню, минуты от полуночи
  // настройки
  float salt_full{50}, salt_per{2};
  float bb_in_res{30}, bb_in_days{90}, bb_out_res{30}, bb_out_days{90};
  float ox_st[4]{30, 10, 0, 10}, so_st[4]{10, 60, 5, 10};
  float bypass_set{8};
  float ox_drain_lpm{7};  // расход на дренаж при промывке оксидайзера, л/мин (для ресурса BB20 вход)
  bool septic_on{false};
  bool has_so{true};       // есть второй клапан (умягчитель)
  bool single_salt{false}; // один клапан, но с солью (комбинированный фильтр / умягчитель)
  float sep_w1{380}, sep_m1{420}, sep_w24{800}, sep_m24{950};
  // время
  bool tvalid{false};
  uint32_t now{0};
  int hour{0}, minute{0};
};

struct Out {
  float salt_pct{NAN}, salt_kg{NAN}, salt_regens{NAN}, regen_count{NAN};
  float bb_in_used{NAN}, bb_in_left{NAN}, bb_in_days_left{NAN}, bb_in_pct{NAN};
  float bb_out_used{NAN}, bb_out_left{NAN}, bb_out_days_left{NAN}, bb_out_pct{NAN};
  float ox_used24{NAN}, so_used24{NAN};
  float ox_res_pct{NAN}, so_res_pct{NAN}, ox_days{NAN}, so_days{NAN};
  float ox_cap{NAN}, so_cap{NAN};
  float ox_reg_left{0}, ox_reg_prog{0}, so_reg_left{0}, so_reg_prog{0};
  std::string ox_next, so_next;  // ISO-время следующей регенерации (UTC) или ""
  float bypass_pct{NAN}, bypass_24h{NAN};
  float bypass_learned{-1};      // >=0 — новое значение для настройки байпаса
  float septic_total{NAN}, septic_1h{NAN}, septic_24h{NAN}, septic_today{NAN};
  float salt_mark{NAN};
  std::string bb_in_date, bb_out_date;  // дата замены картриджа, ДД.ММ.ГГГГ
};

class Brain {
 public:
  Persist p{};
  In last;  // последние входные данные (для обработчиков событий)
  struct Alert { char cat; std::string title, msg; };  // cat: s соль, b BB20, f прогноз, r регенерация, z ресурс 0, l связь, p септик
  std::deque<Alert> alerts;

  void setup() {
    this->pref_ = esphome::global_preferences->make_preference<Persist>(esphome::fnv1_hash("voda_brain_v1"), true);
    Persist t{};
    if (this->pref_.load(&t) && t.magic == PERSIST_MAGIC) {
      this->p = t;
      ESP_LOGI(TAG, "Состояние восстановлено: соль %.1f кг/%d рег., септик %.0f л", p.salt_mark_kg, (int) p.regen_count, p.septic_l);
    } else {
      memset(&this->p, 0, sizeof(this->p));
      this->p.magic = PERSIST_MAGIC;
      this->p.salt_mark_kg = 50;
      ESP_LOGW(TAG, "Состояние не найдено — начинаем с нуля");
      this->dirty_ = true;
    }
    // Признак «регенерация уже начата» должен переживать перезапуск ESP:
    // счётчик соли сохраняется сразу при инкременте, а RAM-флаг без этого
    // терялся - и «повторное начало» той же регенерации после перезапуска
    // посреди цикла учитывало соль второй раз.
    this->regen_pref_ = esphome::global_preferences->make_preference<uint8_t>(esphome::fnv1_hash("voda_regen_flags"), true);
    uint8_t flags = 0;
    if (this->regen_pref_.load(&flags) && flags) {
      this->ox_reg_on_ = (flags & 1) != 0;
      this->so_reg_on_ = (flags & 2) != 0;
      ESP_LOGI(TAG, "Признак незавершённой регенерации восстановлен: оксидайзер=%d умягчитель=%d", this->ox_reg_on_, this->so_reg_on_);
    }
    for (float &v : this->sep_min_) v = 0;
  }

  void save(bool force = false) {
    uint32_t ms = (esphome::millis)();
    if (!this->dirty_) return;
    if (!force && ms - this->last_save_ms_ < 600000) return;  // раз в 10 мин
    this->pref_.save(&this->p);
    esphome::global_preferences->sync();
    this->last_save_ms_ = ms;
    this->dirty_ = false;
  }

  // ---------------- события от счётчиков ----------------
  // d — прирост счётчика оксидайзера (вся вода дома), м³
  void on_ox_delta(float d, const In &in) {
    if (!(d > 0.0049f && d < 0.3f)) return;
    this->rotate_(in);
    p.ox[p.ring_idx] += d;
    bool any_regen = in.ox_regen || in.so_regen;
    if (in.septic_on && !any_regen) {
      float l = d * 1000.0f;
      p.septic_l += l;
      p.sep[p.ring_idx] += l;
      this->sep_add_min_(l);
    }
    if (this->clean_(in)) p.bpox[p.ring_idx] += d;
    // BB20 выход не считаем во время промывки умягчителя: счётчик оксидайзера видит и воду
    // на промывку умягчителя, а она уходит в дренаж мимо выходного фильтра
    if (in.so_regen) p.bb_out_base += d;
    this->dirty_ = true;
  }
  void on_so_delta(float d, const In &in) {
    if (!(d > 0.0049f && d < 0.3f)) return;
    this->rotate_(in);
    p.so[p.ring_idx] += d;
    if (this->clean_(in)) p.bpso[p.ring_idx] += d;
    // промывка оксидайзера: его счётчик стоит, вода в дом идёт в обход него через умягчитель —
    // для BB20 вход берём её по счётчику умягчителя с поправкой на байпас (выход не считаем)
    if (in.ox_regen && !in.so_regen) {
      float bp = in.bypass_set / 100.0f;
      if (!(bp >= 0 && bp <= 0.6f)) bp = 0.08f;
      p.bb_in_base -= d / (1.0f - bp);
    }
    this->dirty_ = true;
  }

  // ---------------- действия ----------------
  void salt_filled(float full) { p.salt_mark_kg = full; p.regen_count = 0; this->dirty_ = true; this->save(true); }
  void salt_set_now(float kg) { p.salt_mark_kg = kg; p.regen_count = 0; this->dirty_ = true; this->save(true); }
  void bb_replaced(bool in_side, float ox_total, uint32_t now) {
    if (in_side) { p.bb_in_base = ox_total; p.bb_in_date = now; } else { p.bb_out_base = ox_total; p.bb_out_date = now; }
    this->dirty_ = true; this->save(true);
  }
  void bb_set_used(bool in_side, float used, float ox_total) {
    if (in_side) p.bb_in_base = ox_total - used; else p.bb_out_base = ox_total - used;
    this->dirty_ = true; this->save(true);
  }
  void bb_set_days(bool in_side, float days, uint32_t now) {
    uint32_t d = now - (uint32_t) (days * 86400.0f);
    if (in_side) p.bb_in_date = d; else p.bb_out_date = d;
    this->dirty_ = true; this->save(true);
  }
  void test_alert() { this->alert_('t', "🔔 Проверка уведомлений", "Плата оксидайзера на связи, уведомления доходят."); }
  // перенос/правка внутреннего состояния (действие voda_set)
  bool set_value(const std::string &k, float v) {
    size_t at = k.find('@');  // "ox@3" — ячейка почасового кольца 3 часа назад (перенос истории)
    if (at != std::string::npos) {
      std::string n = k.substr(0, at);
      int ago = atoi(k.substr(at + 1).c_str());
      if (ago < 0 || ago > 23) return false;
      float *r = n == "ox" ? p.ox : n == "so" ? p.so : n == "bpox" ? p.bpox : n == "bpso" ? p.bpso : n == "sep" ? p.sep : nullptr;
      if (r == nullptr) return false;
      r[(p.ring_idx + 24 - ago) % 24] = v;
      this->dirty_ = true;
      return true;
    }
    if (k == "save") { this->save(true); return true; }
    if (k == "salt_mark_kg") p.salt_mark_kg = v;
    else if (k == "regen_count") p.regen_count = (int32_t) v;
    else if (k == "bb_in_base") p.bb_in_base = v;
    else if (k == "bb_out_base") p.bb_out_base = v;
    else if (k == "bb_in_date") p.bb_in_date = (uint32_t) v;
    else if (k == "bb_out_date") p.bb_out_date = (uint32_t) v;
    else if (k == "septic_l") p.septic_l = v;
    else if (k == "cap_ox") p.cap_ox = v;
    else if (k == "cap_so") p.cap_so = v;
    else return false;
    this->dirty_ = true; this->save(true);
    ESP_LOGI(TAG, "Задано %s = %.3f", k.c_str(), v);
    return true;
  }

  // ---------------- раз в несколько секунд ----------------
  void tick(const In &in, Out &o) {
    uint32_t ms = (esphome::millis)();
    this->rotate_(in);
    // промывка оксидайзера: вода на обратную и прямую промывку проходит BB20 вход, но не видна
    // ни одному счётчику — считаем по времени этапа и расходу на дренаж (настройка, л/мин)
    if (this->last_tick_ms_ && in.ox_regen && (in.ox_stage == 2 || in.ox_stage == 5) && in.ox_drain_lpm > 0) {
      float dt_min = (ms - this->last_tick_ms_) / 60000.0f;
      if (dt_min > 0 && dt_min < 1.0f) { p.bb_in_base -= in.ox_drain_lpm * dt_min / 1000.0f; this->dirty_ = true; }
    }
    this->last_tick_ms_ = ms;
    // прирост счётчика оксидайзера (вся вода дома)
    if (!std::isnan(in.ox_total)) {
      if (!std::isnan(this->prev_ox_)) {
        float d = in.ox_total - this->prev_ox_;
        if (d > 0.0049f) this->on_ox_delta(d, in);
      }
      this->prev_ox_ = in.ox_total;
    }
    this->regen_events_(in, ms);
    this->learn_capacity_(in, ms);

    // ---- соль (только если есть клапан с солью)
    bool salt_on = in.has_so || in.single_salt;
    float full = in.salt_full > 0 ? in.salt_full : 50;
    float kg = p.salt_mark_kg - p.regen_count * in.salt_per;
    if (kg < 0) kg = 0;
    o.salt_pct = salt_on ? roundf(clamp_(kg / full * 100.0f, 0, 100)) : NAN;
    o.salt_kg = salt_on ? roundf(kg * 10) / 10 : NAN;
    o.salt_regens = !salt_on ? NAN : in.salt_per > 0 ? floorf(kg / in.salt_per) : 0;
    o.regen_count = p.regen_count;
    o.salt_mark = p.salt_mark_kg;
    o.bb_in_date = date_(p.bb_in_date);
    o.bb_out_date = date_(p.bb_out_date);

    // ---- BB20
    this->bb_(in, true, o.bb_in_used, o.bb_in_left, o.bb_in_days_left, o.bb_in_pct);
    this->bb_(in, false, o.bb_out_used, o.bb_out_left, o.bb_out_days_left, o.bb_out_pct);

    // ---- расход за сутки, ресурс, прогноз
    float ox24 = sum24_(p.ox), so24 = sum24_(p.so);
    o.ox_used24 = roundf(ox24 * 100) / 100;
    o.so_used24 = roundf(so24 * 100) / 100;
    o.ox_cap = p.cap_ox;
    o.so_cap = p.cap_so;
    o.ox_res_pct = res_pct_(in.ox_rem, p.cap_ox);
    o.so_res_pct = res_pct_(in.so_rem, p.cap_so);
    o.ox_days = std::isnan(in.ox_rem) ? NAN : roundf(in.ox_rem / fmaxf(ox24, 0.02f) * 10) / 10;
    o.so_days = std::isnan(in.so_rem) ? NAN : roundf(in.so_rem / fmaxf(so24, 0.02f) * 10) / 10;
    uint32_t ox_next = next_regen_(in, in.ox_rem, ox24, in.ox_start_min);
    uint32_t so_next = next_regen_(in, in.so_rem, so24, in.so_start_min);
    o.ox_next = iso_(ox_next);
    o.so_next = iso_(so_next);
    regen_left_(in.ox_regen, in.ox_stage, in.ox_stage_rem, in.ox_st, o.ox_reg_left, o.ox_reg_prog);
    regen_left_(in.so_regen, in.so_stage, in.so_stage_rem, in.so_st, o.so_reg_left, o.so_reg_prog);

    // ---- байпас
    float bo = sum24_(p.bpox), bs = sum24_(p.bpso);
    if (bo >= 0.3f) {
      float pct = roundf(clamp_((bo - bs) / bo * 100.0f, 0, 100));
      o.bypass_pct = pct;
      if (fabsf(pct - in.bypass_set) >= 1.0f) o.bypass_learned = pct;
    } else {
      o.bypass_pct = roundf(in.bypass_set);
    }
    o.bypass_24h = roundf(fmaxf(0, bo - bs) * 100) / 100;

    // ---- септик
    o.septic_total = roundf((float) p.septic_l);
    o.septic_1h = roundf(this->sep_1h_(ms));
    o.septic_24h = roundf(sum24_(p.sep));
    // сегодня с 00:00 (местное время): текущая ячейка кольца и in.hour предыдущих
    if (in.tvalid) { float st = 0; for (int i = 0; i <= in.hour && i < 24; i++) st += p.sep[(p.ring_idx + 24 - i) % 24]; o.septic_today = roundf(st); }

    // ---- уведомления
    this->notify_(in, o, ms, ox_next, so_next);
    this->save(false);
  }

  // клапану надо досчитывать воду по второму (у него 0, у второго > 0, без регенераций)
  static bool zero_(float r) { return !std::isnan(r) && r >= 0 && r < 0.005f; }
  static bool pos_(float r) { return !std::isnan(r) && r > 0.005f; }
  static bool ok_(const In &in) { return !in.ox_regen && !in.so_regen && in.ox_link && in.so_link; }
  static bool ox_external(const In &in) { return zero_(in.ox_rem) && pos_(in.so_rem) && ok_(in); }

 protected:
  esphome::ESPPreferenceObject pref_;
  bool dirty_{false};
  uint32_t last_save_ms_{0};
  uint32_t last_tick_ms_{0};
  float sep_min_[60];
  uint32_t sep_min_key_{0};
  bool inited_{false};
  float prev_ox_{NAN};
  // регенерации
  bool ox_reg_on_{false}, so_reg_on_{false};
  uint32_t ox_reg_change_{0}, so_reg_change_{0}, ox_reg_start_{0}, so_reg_start_{0};
  bool ox_reg_raw_{false}, so_reg_raw_{false};
  uint32_t ox_reg_end_ms_{0}, so_reg_end_ms_{0};
  esphome::ESPPreferenceObject regen_pref_;   // бит 1 = оксидайзер, бит 2 = умягчитель
  uint8_t regen_flags_{0};
  // уведомления
  float prev_salt_{NAN}, prev_bbi_{NAN}, prev_bbo_{NAN}, prev_s1_{NAN}, prev_s24_{NAN};
  int last_daily_19_{-1}, last_daily_20_{-1}, last_4h_{-1};
  uint32_t ox_zero_since_{0}, so_zero_since_{0};
  bool ox_zero_sent_{true}, so_zero_sent_{true};  // true: после перезагрузки не повторять, ждём остаток > 0
  uint32_t ox_nolink_since_{0}, so_nolink_since_{0};
  bool ox_nolink_sent_{false}, so_nolink_sent_{false};

  static float clamp_(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }
  static float sum24_(const float *r) { float s = 0; for (int i = 0; i < 24; i++) s += r[i]; return s; }
  static float res_pct_(float rem, float cap) {
    if (std::isnan(rem)) return NAN;
    float c = fmaxf(cap, rem);
    return c > 0 ? roundf(clamp_(rem / c * 100.0f, 0, 100)) : 0;
  }
  bool clean_(const In &in) const { return pos_(in.ox_rem) && pos_(in.so_rem) && ok_(in); }

  void rotate_(const In &in) {
    if (!in.tvalid) return;
    uint32_t h = in.now / 3600;
    if (p.ring_hour == 0 || h < p.ring_hour) { p.ring_hour = h; this->dirty_ = true; return; }
    if (h == p.ring_hour) return;
    uint32_t steps = h - p.ring_hour;
    if (steps > 24) steps = 24;
    for (uint32_t i = 0; i < steps; i++) {
      p.ring_idx = (p.ring_idx + 1) % 24;
      p.ox[p.ring_idx] = p.so[p.ring_idx] = p.bpox[p.ring_idx] = p.bpso[p.ring_idx] = p.sep[p.ring_idx] = 0;
    }
    p.ring_hour = h;
    this->dirty_ = true;
  }
  void sep_shift_(uint32_t ms) {
    uint32_t key = ms / 60000;
    if (this->sep_min_key_ == 0) this->sep_min_key_ = key;
    uint32_t steps = key - this->sep_min_key_;
    if (steps > 60) steps = 60;
    for (uint32_t i = 1; i <= steps; i++) this->sep_min_[(this->sep_min_key_ + i) % 60] = 0;
    this->sep_min_key_ = key;
  }
  void sep_add_min_(float l) { uint32_t ms = (esphome::millis)(); this->sep_shift_(ms); this->sep_min_[this->sep_min_key_ % 60] += l; }
  float sep_1h_(uint32_t ms) { this->sep_shift_(ms); float s = 0; for (float v : this->sep_min_) s += v; return s; }

  void bb_(const In &in, bool in_side, float &used, float &left, float &days_left, float &pct) {
    float base = in_side ? p.bb_in_base : p.bb_out_base;
    uint32_t date = in_side ? p.bb_in_date : p.bb_out_date;
    float res = in_side ? in.bb_in_res : in.bb_out_res;
    float rdays = in_side ? in.bb_in_days : in.bb_out_days;
    if (std::isnan(in.ox_total)) return;
    float u = fmaxf(0, in.ox_total - base);
    used = roundf(u * 100) / 100;
    left = roundf(fmaxf(0, res - u) * 10) / 10;
    float d = (in.tvalid && date > 0 && in.now > date) ? (in.now - date) / 86400.0f : 0;
    days_left = roundf(fmaxf(0, rdays - d));
    float frac = fmaxf(res > 0 ? u / res : 0, rdays > 0 ? d / rdays : 0);
    pct = roundf(fmaxf(0, 100 - frac * 100));
  }

  uint32_t next_regen_(const In &in, float rem, float used24, int start_min) {
    if (!in.tvalid || std::isnan(rem) || start_min < 0) return 0;
    float d = fmaxf(used24, 0.02f);
    uint32_t exp = in.now + (uint32_t) (rem / d * 86400.0f);
    esphome::ESPTime e = esphome::ESPTime::from_epoch_local(exp);
    uint32_t ssm = e.hour * 3600 + e.minute * 60 + e.second;
    uint32_t cand = exp - ssm + start_min * 60;
    if (cand < exp) cand += 86400;
    return cand;
  }
  static std::string iso_(uint32_t t) {
    if (t == 0) return "";
    esphome::ESPTime u = esphome::ESPTime::from_epoch_utc(t);
    return u.strftime("%Y-%m-%dT%H:%M:%S+00:00");
  }
  static std::string date_(uint32_t t) {
    if (t == 0) return "";
    return esphome::ESPTime::from_epoch_local(t).strftime("%d.%m.%Y");
  }
  static std::string hhmm_(uint32_t t) {
    if (t == 0) return "по расписанию";
    return esphome::ESPTime::from_epoch_local(t).strftime("%d.%m в %H:%M");
  }
  static void regen_left_(bool regen, int st, float st_rem, const float *stages, float &left, float &prog) {
    float total = 0;
    for (int i = 0; i < 4; i++) total += stages[i];
    if (!regen || st < 2 || st > 5) { left = 0; prog = 0; return; }
    float l = st_rem;
    for (int i = st + 1; i <= 5; i++) l += stages[i - 2];
    left = roundf(l * 10) / 10;
    prog = total > 0 ? roundf(clamp_((total - l) / total * 100.0f, 0, 100)) : 0;
  }

  void alert_(char cat, const std::string &title, const std::string &msg) {
    ESP_LOGI(TAG, "Уведомление [%c]: %s — %s", cat, title.c_str(), msg.c_str());
    if (this->alerts.size() < 20) this->alerts.push_back(Alert{cat, title, msg});
  }

  // регенерации: начало/конец (подтверждение 60 с), учёт соли
  void set_regen_flag_(uint8_t bit, bool v) {
    uint8_t f = v ? (this->regen_flags_ | bit) : (this->regen_flags_ & (uint8_t) ~bit);
    if (f == this->regen_flags_) return;
    this->regen_flags_ = f;
    this->regen_pref_.save(&this->regen_flags_);
    esphome::global_preferences->sync();
  }
  void regen_one_(bool raw, bool &on, bool &raw_prev, uint32_t &chg, uint32_t &start, uint32_t &end_ms,
                  uint32_t ms, const char *name, bool count_salt, uint8_t flag_bit) {
    if (raw != raw_prev) { raw_prev = raw; chg = ms; }
    if (raw != on && ms - chg >= 60000) {
      on = raw;
      this->set_regen_flag_(flag_bit, on);   // переживает перезапуск ESP посреди регенерации
      if (on) {
        start = ms;
        if (count_salt) { p.regen_count++; this->dirty_ = true; this->save(true); }
        this->alert_('r', std::string("🔄 Регенерация ") + name + " началась", "Вода в доме идёт без очистки до окончания регенерации.");
      } else {
        end_ms = ms;
        uint32_t mins = start ? (ms - start + 60000) / 60000 : 0;
        char b[64];
        snprintf(b, sizeof(b), "Длительность %u мин.", (unsigned) mins);
        this->alert_('r', std::string("✅ Регенерация ") + name + " завершена", b);
      }
    }
  }
  void regen_events_(const In &in, uint32_t ms) {
    this->regen_one_(in.ox_regen, ox_reg_on_, ox_reg_raw_, ox_reg_change_, ox_reg_start_, ox_reg_end_ms_, ms, in.has_so || !in.single_salt ? "оксидайзера" : "умягчителя", !in.has_so && in.single_salt, 1);
    this->regen_one_(in.so_regen, so_reg_on_, so_reg_raw_, so_reg_change_, so_reg_start_, so_reg_end_ms_, ms, "умягчителя", true, 2);
  }
  // ресурс между регенерациями: остаток через минуту после регенерации, либо наибольший остаток
  void learn_capacity_(const In &in, uint32_t ms) {
    auto one = [&](float rem, bool regen, bool link, uint32_t &end_ms, float &cap) {
      if (!link || regen || std::isnan(rem) || rem <= 0 || rem > 50) return;
      if (end_ms && ms - end_ms > 60000) { cap = roundf(rem * 100) / 100; end_ms = 0; this->dirty_ = true; return; }
      if (rem > cap + 0.004f) { cap = roundf(rem * 100) / 100; this->dirty_ = true; }
    };
    one(in.ox_rem, in.ox_regen, in.ox_link, ox_reg_end_ms_, p.cap_ox);
    one(in.so_rem, in.so_regen, in.so_link, so_reg_end_ms_, p.cap_so);
  }

  void notify_(const In &in, const Out &o, uint32_t ms, uint32_t ox_next, uint32_t so_next) {
    char b[512];
    bool first = !this->inited_;
    this->inited_ = true;
    // --- соль
    if (!std::isnan(o.salt_pct)) {
      snprintf(b, sizeof(b), "В солевом баке ≈%.0f %% (≈%.1f кг), хватит примерно на %.0f рег. Засыпьте соль и нажмите «Соль засыпана».",
               o.salt_pct, o.salt_kg, o.salt_regens);
      bool crit = o.salt_pct <= 10, low = o.salt_pct <= 20 && !crit;
      if (!first) {
        if (crit && !(prev_salt_ <= 10)) this->alert_('s', "🧂 КРИТИЧЕСКИ мало соли", std::string(b) + " Без соли умягчитель перестаёт умягчать воду.");
        else if (low && !(prev_salt_ <= 20)) this->alert_('s', "🧂 Мало соли (20%)", b);
      }
      if (in.tvalid && in.minute == 0 && in.hour % 4 == 0 && crit && last_4h_ != in.hour) {
        last_4h_ = in.hour;
        if (!first) this->alert_('s', "🧂 КРИТИЧЕСКИ мало соли", std::string(b) + " Без соли умягчитель перестаёт умягчать воду.");
      }
      if (in.tvalid && in.hour == 19 && in.minute == 0 && last_daily_19_ != (int) (in.now / 86400)) {
        if (low) this->alert_('s', "🧂 Мало соли (20%)", b);
      }
      prev_salt_ = o.salt_pct;
    }
    // --- BB20
    auto bb = [&](float pct, float &prev, const char *n, bool daily) {
      if (std::isnan(pct)) return;
      snprintf(b, sizeof(b), "%s: осталось %.0f %% ресурса. После замены нажмите «Картридж заменён».", n, pct);
      if (!first && pct < 10 && !(prev < 10)) this->alert_('b', "🧽 Замена картриджа", b);
      else if (daily && pct < 10) this->alert_('b', "🧽 Замена картриджа", b);
      prev = pct;
    };
    bool daily19 = in.tvalid && in.hour == 19 && in.minute == 0 && last_daily_19_ != (int) (in.now / 86400);
    bb(o.bb_in_pct, prev_bbi_, "BB20 вход (перед оксидайзером)", daily19);
    bb(o.bb_out_pct, prev_bbo_, in.has_so || in.single_salt ? "BB20 выход (после умягчителя)" : "BB20 выход (после оксидайзера)", daily19);
    if (daily19) last_daily_19_ = in.now / 86400;
    // --- прогноз регенерации на ночь (20:00)
    if (in.tvalid && in.hour == 20 && in.minute == 0 && last_daily_20_ != (int) (in.now / 86400)) {
      last_daily_20_ = in.now / 86400;
      if (ox_next && ox_next < in.now + 16 * 3600) {
        const char *nm = in.has_so || !in.single_salt ? "оксидайзера" : "умягчителя";
        snprintf(b, sizeof(b), "Сегодня ночью %s ожидается регенерация %s. Остаток %.2f м³.", hhmm_(ox_next).c_str(), nm, in.ox_rem);
        this->alert_('f', std::string("💧 Регенерация ") + nm, b);
      }
      if (so_next && so_next < in.now + 16 * 3600) {
        snprintf(b, sizeof(b), "Сегодня ночью %s ожидается регенерация умягчителя. Остаток %.2f м³.", hhmm_(so_next).c_str(), in.so_rem);
        this->alert_('f', "💧 Регенерация умягчителя", b);
      }
    }
    // --- ресурс исчерпан (остаток 0 две минуты)
    auto zero = [&](float rem, bool regen, bool link, uint32_t &since, bool &sent, const char *n, uint32_t next, bool other_ok) {
      if (!link || regen || !zero_(rem)) { if (pos_(rem)) sent = false; since = 0; return; }
      if (since == 0) since = ms;
      if (!sent && ms - since > 120000) {
        sent = true;
        float hrs = (in.tvalid && next > in.now) ? (next - in.now) / 3600.0f : -1;
        snprintf(b, sizeof(b), "%s: остаток до регенерации 0. Регенерация %s%s. До неё вода считается %s.", n, hhmm_(next).c_str(),
                 hrs >= 0 ? (std::string(" — через ~") + std::to_string((int) roundf(hrs)) + " ч").c_str() : "",
                 other_ok ? "по второму клапану" : "по мгновенному расходу");
        this->alert_('z', std::string("Вода: ") + n + " — ресурс исчерпан", b);
      }
    };
    zero(in.ox_rem, in.ox_regen, in.ox_link, ox_zero_since_, ox_zero_sent_, in.has_so || !in.single_salt ? "Оксидайзер" : "Умягчитель", ox_next, pos_(in.so_rem));
    zero(in.so_rem, in.so_regen, in.so_link, so_zero_since_, so_zero_sent_, "Умягчитель", so_next, pos_(in.ox_rem));
    // --- нет связи 15 минут
    auto nolink = [&](bool link, uint32_t &since, bool &sent, const char *n) {
      if (link) { since = 0; sent = false; return; }
      if (since == 0) since = ms;
      if (!sent && ms - since > 900000) { sent = true; this->alert_('l', "⚠️ Нет связи с клапаном", std::string(n) + ": данные с клапана не приходят 15 минут."); }
    };
    nolink(in.ox_link, ox_nolink_since_, ox_nolink_sent_, in.has_so || !in.single_salt ? "Оксидайзер" : "Умягчитель");
    if (in.has_so) nolink(in.so_link, so_nolink_since_, so_nolink_sent_, "Умягчитель");
    // --- септик
    if (in.septic_on) {
      auto sep = [&](float v, float &prev, float warn, float max, bool hour) {
        if (std::isnan(v)) return;
        if (!first && !std::isnan(prev)) {
          if (v > max && prev <= max) {
            snprintf(b, sizeof(b), hour ? "За последний час в септик ушло %.0f л — это максимум (%.0f л/ч). Остановите сброс воды."
                                        : "Сегодня с 00:00 в септик ушло %.0f л — суточный лимит (%.0f л) достигнут. Нагрузка за последние 24 часа — %.0f л.", v, max, o.septic_24h);
            this->alert_('p', hour ? "Септик: залповый сброс МАКСИМАЛЬНЫЙ" : "Септик: суточный лимит МАКСИМАЛЬНЫЙ", b);
          } else if (v > warn && prev <= warn) {
            snprintf(b, sizeof(b), hour ? "За последний час в септик ушло %.0f л (максимум %.0f л/ч). Лучше переждать с сильным расходом воды."
                                        : "Сегодня с 00:00 в септик ушло %.0f л (лимит %.0f л). Нагрузка за последние 24 часа — %.0f л.", v, max, o.septic_24h);
            this->alert_('p', hour ? "Септик: залповый сброс близок к максимуму" : "Септик: суточный лимит приближается", b);
          }
        }
        prev = v;
      };
      sep(o.septic_1h, prev_s1_, in.sep_w1, in.sep_m1, true);
      sep(o.septic_today, prev_s24_, in.sep_w24, in.sep_m24, false);
    }
  }
};

}  // namespace voda

inline voda::Brain &voda_brain() {
  static voda::Brain b;
  return b;
}
