#pragma once

#include <cmath>
#include <string>
#include <functional>
#include "esphome/core/component.h"
#include "esphome/core/hal.h"
#include "esphome/core/helpers.h"
#include "esphome/core/preferences.h"
#include "esphome/components/sensor/sensor.h"
#include "esphome/components/text_sensor/text_sensor.h"
#include "esphome/components/binary_sensor/binary_sensor.h"
#include "keyscan.h"
#ifdef USE_ESP32
#include <soc/soc_caps.h>
#if SOC_RMT_SUPPORTED
#include <driver/rmt_rx.h>
#define RUNXIN_RMT 1
#endif
#endif

namespace esphome {
namespace runxin {

// Протокол Runxin (основная плата -> дисплей), см. документ проекта:
//   покой LOW, импульсы HIGH ~22 мкс, бит = длительность LOW: ~22 мкс = 0, ~47 мкс = 1, LSB первым
//   кадр A (адрес): HIGH ~127, LOW ~25, 8 бит (9 пауз LOW)
//   кадр B (данные): HIGH 22, LOW ~46, HIGH 22, LOW ~19, 8 бит (10 пауз LOW)
//   адреса 0..11 — сегментные линии (бит = разряд, горит = 0), 12 — сумма байтов 0..11

static const uint8_t NADDR = 13;
static const uint8_t MAX_LOWS = 24;
static const uint32_t GAP_US = 400;   // LOW дольше = граница кадра
static const uint8_t LONG_HI = 80;    // первый HIGH длиннее = кадр адреса
static const uint8_t BIT_THR = 34;    // LOW длиннее = бит 1
static const uint16_t RB_SIZE = 512;
static const uint32_t STABLE_MS = 300;
static const uint32_t REGEN_HOLD_MS = 45000;  // сколько держать регенерацию без экрана этапа
static const uint32_t EXTERNAL_HOLD_MS = 600000;  // HA считает за клапан; без подтверждения 10 мин — снова сами
static const uint32_t FLOW_STALE_MS = 150000; // расход старше — не используем для учёта при остатке 0  // экран должен держаться столько, чтобы его принять

class RunxinComponent : public Component {
 public:
  void set_pin(InternalGPIOPin *pin) { this->pin_ = pin; }

  void set_remaining_volume_sensor(sensor::Sensor *s) { this->remaining_s_ = s; }
  void set_flow_rate_sensor(sensor::Sensor *s) { this->flow_s_ = s; }
  void set_total_used_sensor(sensor::Sensor *s) { this->total_s_ = s; }
  void set_regen_stage_number_sensor(sensor::Sensor *s) { this->stage_num_s_ = s; }
  void set_stage_remaining_sensor(sensor::Sensor *s) { this->stage_rem_s_ = s; }
  void set_checksum_errors_sensor(sensor::Sensor *s) { this->cs_err_s_ = s; }

  void set_display_text(text_sensor::TextSensor *s) { this->display_t_ = s; }
  void set_screen_text(text_sensor::TextSensor *s) { this->screen_t_ = s; }
  void set_valve_time_text(text_sensor::TextSensor *s) { this->valve_time_t_ = s; }
  void set_regen_start_time_text(text_sensor::TextSensor *s) { this->regen_start_t_ = s; }
  void set_regen_stage_text(text_sensor::TextSensor *s) { this->stage_t_ = s; }
  void set_raw_text(text_sensor::TextSensor *s) { this->raw_t_ = s; }
  void set_buttons_text(text_sensor::TextSensor *s) { this->buttons_t_ = s; }
  // нажатие кнопок из HA: выход на транзистор, который прижимает линию DATA к GND
  void set_key_out(InternalGPIOPin *pin) { this->kout_pin_ = pin; }
  // mask: 1 Меню, 2 ✓, 4 ▲, 8 ▼ (биты 4..7 байта адреса)
  void press_keys(uint8_t mask, uint32_t ms, uint32_t hold_us = 0);
  // поиск, в какой момент дисплей сообщает о нажатии: подгрузка каждого импульса по очереди
  void slot_scan(uint32_t hold_us, uint32_t ms);
  void key_out_test(uint32_t ms);
  void line_stats(uint32_t seconds);
  void inject_keys(uint32_t keys, uint32_t ms, uint32_t every, uint32_t mode);  // диагностика: свой кадр A после кадра B
  // кнопки клапана: «M B U D L N» (Меню, Назад/этап/регенерация, ▲, ▼, разблокировать, следующий этап)
  bool key_sequence(const std::string &seq);
  bool keys_busy() const { return this->seq_n_ != 0; }
  // солевой бак (умягчитель): доза соли по датчику протока, косвенный расчёт раствора, уровень соли
  enum BrineOut : uint8_t { BO_SALT_CM = 0, BO_SALT_PCT, BO_VOL, BO_TIME, BO_TARGET_VOL, BO_DOSE, BO_SALT_USED, BO_RATE,
                            BO_RINSE_FLOW, BO_DRAW_FLOW, BO_DRAW_TIME, BO_CONC, BO_VEL, BO_COUNT };
  void set_brine_sensor(uint8_t i, sensor::Sensor *s) { if (i < BO_COUNT) this->br_out_[i] = s; }
  void set_brine_text(text_sensor::TextSensor *status, text_sensor::TextSensor *alert) { this->br_status_t_ = status; this->br_alert_t_ = alert; }
  void brine_input(uint8_t kind, float dist_m);   // датчик соли: расстояние до поверхности соли, м (kind оставлен для совместимости)
  void brine_flow_pulses(float total);            // датчик протока на трубке набора (импульсы всего)
  void brine_inlet_pulses(float total);           // счётчик воды на входе умягчителя (импульсы всего)
  void brine_inlet_liters(float liters);          // счётчик воды из HA (литры всего)
  void brine_upstream_total(float m3);            // счётчик оксидайзера до умягчителя (м³), если колонны две
  void brine_cfg(int mode, float ppl, float salt_depth_cm, float salt_full_cm, float inlet_ppl);
  void brine_notify(bool refill, bool regen, bool salt) { this->br_n_refill_ = refill; this->br_n_regen_ = regen; this->br_n_salt_ = salt; }
  // колонна и паспорт смолы: колонна (индекс), инжектор (0 - по колонне), загрузка л, соль г/л,
  // концентрация мин/макс %, скорость мин/макс м/ч, давление бар, добавка воды после сухой соли %
  void brine_resin(int column, int injector, float media_l, float dose_gpl, float cmin, float cmax, float vmin, float vmax,
                   float bar, float dry_pct);
  bool brine_measure_salt(bool manual);
  void brine_salt_added();                        // засыпали сухую соль - в следующий набор добавить воды
  // прервать регенерацию («Назад» на каждом этапе) и повторить её в следующее время регенерации
  void abort_regen();
  void cancel_restart();
  void set_regen_control_text(text_sensor::TextSensor *t) { this->rc_status_t_ = t; }

  void set_regenerating_binary(binary_sensor::BinarySensor *s) { this->regen_b_ = s; }
  void set_keypad_locked_binary(binary_sensor::BinarySensor *s) { this->lock_b_ = s; }
  void set_menu_active_binary(binary_sensor::BinarySensor *s) { this->menu_b_ = s; }
  void set_data_ok_binary(binary_sensor::BinarySensor *s) { this->data_ok_b_ = s; }
  // сканер кнопок
  void add_key_probe(InternalGPIOPin *pin) { if (this->n_probes_ < KS_PROBES) this->probes_[this->n_probes_++].pin = pin; }
  void set_key_capture_text(uint8_t i, text_sensor::TextSensor *s) { if (i < 11) this->kc_t_[i] = s; }
  // аналоговый вход, соединённый с линией DATA (после делителя); scale - полная шкала функции
  void set_adc(std::function<float()> f, float scale) { this->adc_ = std::move(f); this->adc_scale_ = scale; }
  void start_capture(const std::string &step, float seconds);
  void set_model(const std::string &m) { this->model_ = m; }
  std::string model_{"f63p3"};

  void setup() override;
  void loop() override;
  void dump_config() override;
  float get_setup_priority() const override { return setup_priority::DATA; }

  static void gpio_intr(RunxinComponent *self);
  void set_total(float v);
  void add_total(float v);
  void set_external(bool on);

 protected:
  // ---- ISR ----
  void finish_frame_();
  bool decode_byte_(uint8_t start, uint8_t &val);
  void push_pair_(uint8_t addr, uint8_t val);

  // ---- сканер кнопок ----
  void capture_pair_(uint8_t addr, uint8_t val);
  void finish_capture_();
  std::string describe_probe_(KeyProbe &p);
  KeyProbe probes_[KS_PROBES];
  uint8_t n_probes_{0};
  text_sensor::TextSensor *kc_t_[11]{};
  // «осциллограмма» вокруг укороченного импульса HIGH (так плата дисплея отвечает основной плате)
  uint16_t tr_ring_[48]{};
  uint8_t tr_ring_pos_{0};
  uint16_t tr_[6][36]{};
  uint8_t tr_len_[6]{};
  uint16_t prev_low_{0};
  volatile uint8_t n_tr_{0};
  int8_t tr_cur_{-1};
  uint8_t tr_after_{0};
  std::string trace_text_(uint8_t i);
  // точная запись через аппаратный приёмник RMT (ESP32): длительности считает железо, без задержек прерываний
  bool rmt_on_{false}, rmt_used_{false};
#ifdef RUNXIN_RMT
  rmt_channel_handle_t rmt_ch_{nullptr};
  rmt_receive_config_t rmt_rc_{};
  rmt_symbol_word_t rmt_buf_[64];
  bool rmt_failed_{false};
  bool rmt_start_();
  void rmt_stop_();
  static bool rmt_done_(rmt_channel_handle_t ch, const rmt_rx_done_event_data_t *ev, void *arg);
#endif  // 0 - статус, 1 - DATA, 2..4 - K1..K3, 5 - HIGH, 6 - LOW, 7 - необычные импульсы
  // «сырые» импульсы линии DATA: гистограммы длительностей и импульсы, которых не было в покое
  void cap_isr_(bool lvl, uint32_t d);
  std::string hist_text_(const uint16_t *h, const uint16_t *base, uint8_t nb, bool high, bool idle);
  // LOW: 0..255 мкс по 4, 256..2303 по 32 (паузы между кадрами), 2304+ одной ячейкой
  uint16_t hist_h_[64]{}, hist_l_[129]{}, base_h_[64]{}, base_l_[129]{};
  // аналог: уровень линии в паузах (кнопки могут менять напряжение, а не цифру)
  std::function<float()> adc_;
  float adc_scale_{1};
  uint16_t ahist_[50]{}, abase_[50]{};
  uint32_t a_n_{0}, a_base_n_{0};
  float a_min_{0}, a_max_{0}, a_sum_{0};
  bool base_hist_{false};
  struct Anom { uint16_t d, prev; };   // d: бит 15 = это LOW; prev - предыдущий участок
  Anom anom_[24]{};
  volatile uint8_t n_anom_{0};
  uint16_t last_seg_{0};
  float cap_secs_{1}, base_secs_{1};
  volatile bool cap_on_{false};
  uint32_t cap_end_ms_{0}, cap_start_us_{0};
  std::string cap_step_;
  // адреса 0..12 и 64..76 (вторая таблица) - до 4 разных значений на адрес за захват
  uint8_t cap_vals_[2 * NADDR][4]{};
  uint8_t cap_nv_[2 * NADDR]{};
  uint8_t base_vals_[2 * NADDR][4]{};
  uint8_t base_nv_[2 * NADDR]{};
  bool has_base_{false};
  uint16_t cap_other_addr_[8]{};   // адреса вне 0..12 и 64..76: (адрес<<8)|значение
  uint8_t cap_n_other_{0};
  OddFrame odd_[12]{};
  volatile uint8_t n_odd_{0};
  OddFrame base_odd_[12]{};
  uint8_t n_base_odd_{0};

  // ---- обработка ----
  void process_snapshot_();
  bool lit_(uint8_t addr, uint8_t bit) const { return !((this->snap_[addr] >> bit) & 1); }
  char digit_(uint8_t pos) const;
  void publish_text_(text_sensor::TextSensor *s, std::string &last, const std::string &v);
  void publish_float_(sensor::Sensor *s, float &last, float v);
  void publish_bin_(binary_sensor::BinarySensor *s, int8_t &last, bool v);
  void handle_remaining_(float r);
  void persist_(bool force);
  void update_regen_(uint32_t now);
  void integrate_flow_(uint32_t now, bool link_ok);

  InternalGPIOPin *pin_{nullptr};
  ISRInternalGPIOPin isr_pin_;

  // состояние ISR
  volatile uint32_t last_edge_us_{0};
  volatile bool last_level_{false};
  bool in_frame_{false};
  uint8_t first_high_{0};
  uint8_t n_{0};
  uint8_t lows_[MAX_LOWS]{};
  uint8_t highs_[MAX_LOWS + 1]{};   // HIGH перед паузой с тем же номером (для статистики по позициям)
  // статистика длительностей по позициям в кадре (пассивно): кто формирует биты кнопок
  volatile bool st_on_{false};
  uint32_t st_until_{0};
  volatile uint32_t st_hs_[2][11]{}, st_ls_[2][11]{}, st_n_[2]{};
  volatile uint32_t st_gap_sum_[2]{}, st_gap_n_[2]{}, st_gap_min_[2]{}, st_gap_max_[2]{};   // паузы после A и после B
  // свой кадр A (только ESP8266: вывод на время импульса переводится в обычный выход и даёт HIGH)
  volatile bool inj_on_{false};
  uint32_t inj_until_{0};
  uint8_t inj_keys_{0}, inj_every_{2}, inj_mode_{0}, inj_addr_{0};
  volatile uint32_t inj_ctr_{0}, inj_sent_{0}, inj_busy_{0}, inj_reply_{0}, inj_garb_{0}, inj_t_{0}, fstart_us_{0};
  volatile uint32_t inj_dt_min_{0xFFFFFFFF}, inj_dt_max_{0};
  volatile bool inj_wait_{false};
  int kpin_num_{-1};
  bool inj_quiet_{false};
  void inject_frame_isr_();
  void kout_release_();
  void start_press_(uint8_t keys, uint32_t ms, uint32_t every, bool quiet);
  // последовательности кнопок
  // экран между нашими кадрами шлёт «ничего не нажато», поэтому плата засчитывает кнопку
  // примерно через 0.8-1.2 с (проверено: 0.7 с - нет, 1 с - да, 1.2 с - не всегда), разблокировку ~5 с
  static const uint16_t KEY_HOLD_MS = 1500, KEY_UNLOCK_MS = 6000;
  static const uint8_t SEQ_MAX = 16, GUARD_LOCKED = 1, GUARD_REGEN = 2, GUARD_REFILL = 3, GUARD_STAGE = 4, GUARD_IDLE = 5;
  uint32_t seq_since_ms_{0};
  struct KeyStep { uint8_t keys; uint8_t guard; uint16_t hold; uint16_t gap; };
  KeyStep seq_[SEQ_MAX]{};
  uint8_t seq_n_{0}, seq_i_{0}, seq_phase_{0};
  uint32_t seq_t_{0};
  bool seq_push_(uint8_t keys, uint16_t hold, uint16_t gap, uint8_t guard);
  void seq_loop_(uint32_t now);
  bool locked_() const;
  int cur_stage_(float *rem) const;
  // солевой бак
  sensor::Sensor *br_out_[BO_COUNT]{};
  text_sensor::TextSensor *br_status_t_{nullptr}, *br_alert_t_{nullptr};
  int br_mode_{0};   // 0 - набор по таймеру клапана, 1 - остановка по датчику протока
  float br_ppl_{450}, br_salt_full_{80}, br_salt_depth_{100}, br_inlet_ppl_{450};
  bool br_n_refill_{true}, br_n_regen_{true}, br_n_salt_{true};
  int br_column_{5}, br_injector_{0};
  float br_media_{50}, br_dose_gpl_{120}, br_cmin_{9}, br_cmax_{12}, br_vmin_{2}, br_vmax_{4}, br_bar_{2.5f}, br_dry_pct_{10};
  // учёт
  float br_salt_dist_{0}, br_salt_cm_{NAN}, br_salt_prev_cm_{NAN}, br_pulses_{0}, br_flow0_{0}, br_fb_pct_{0};
  float br_inlet_{0}, br_up_l_{NAN}, br_mot0_{NAN}, br_rem0_{0}, br_rem3_{0}, br_target_{0}, br_fb_s_{0};
  uint32_t br_salt_ms_{0}, br_fill_ms_{0}, br_act_ms_{0}, br_tick_{0}, br_vol_pub_{0}, br_mot_ms_{0}, br_inlet_ms_{0}, br_up_ms_{0};
  bool br_has_salt_{false}, br_has_flow_{false}, br_has_inlet_{false}, br_acted_{false}, br_salt_done_{false};
  bool br_fb_{false}, br_fb_checked_{false}, br_dry_{false}, br_dry_used_{false}, br_low_sent_{false};
  uint8_t br_tries_{0};
  int br_prev_st_{0};
  struct BrPref { float last_vol; float last_s; float rate; float rinse; uint8_t dry; };
  BrPref br_p_{0, 0, 0, 0, 0};
  ESPPreferenceObject br_pref_;
  void brine_loop_(uint32_t now);
  void brine_status_(const char *s);
  void brine_alert_(char cat, const char *title, const std::string &msg);   // cat: r набор, c раствор, s соль
  void brine_stop_(uint32_t now, const char *why);
  void brine_pub_(uint8_t i, float v, float scale = 10.0f);
  void brine_save_();
  void brine_targets_();
  void brine_indirect_(uint32_t now);
  bool brine_motive_l_(float &l, uint32_t &ms) const;
  // прерывание и повтор регенерации
  text_sensor::TextSensor *rc_status_t_{nullptr};
  int vclock_min_{0}, rstart_min_{-1}, rs_min_{-1};
  uint32_t vclock_ms_{0};
  bool ab_on_{false}, ab_pressing_{false}, rs_pending_{false};
  uint32_t ab_t0_{0}, ab_done_ms_{0}, rs_abort_ms_{0}, rs_try_ms_{0};
  int ab_last_stage_{0};
  uint8_t ab_tries_{0}, rs_tries_{0};
  struct RsPref { uint8_t pending; int16_t min; };
  ESPPreferenceObject rs_pref_;
  void regen_status_(const std::string &s);
  void rs_save_();
  void ab_loop_(uint32_t now);
  void rs_loop_(uint32_t now);
  int16_t pending_addr_{-1};
  volatile uint16_t rb_[RB_SIZE]{};
  volatile uint16_t rb_head_{0};
  volatile uint16_t rb_tail_{0};
  volatile uint32_t isr_overflow_{0};
  volatile uint32_t bad_frames_{0};

  // таблица
  uint8_t mem_[NADDR]{};
  uint16_t seen_mask_{0};
  uint8_t snap_[NADDR]{};
  uint8_t last_snap_[NADDR]{};
  uint8_t cand_[NADDR]{};
  uint32_t cand_ms_{0};
  int last_stage_{0};
  uint32_t last_stage_ms_{0};
  float last_stage_rem_{0};
  float flow_{0};
  uint32_t flow_ms_{0};
  uint32_t int_ms_{0};
  float flow_acc_{0};
  float ext_acc_{0};
  bool external_{false};
  uint32_t external_ms_{0};
  bool snap_valid_{false};
  bool first_snap_{true};
  // кнопки (биты 4..7 байта адреса)
  void key_frame_(uint8_t keys);
  static std::string key_names(uint8_t mask);
  uint8_t key_win_[13]{}, key_pos_{0}, key_cnt_[4]{}, key_mask_{0xFF};
  uint8_t cap_keys_{0};
  uint32_t cap_key_frames_{0};
  text_sensor::TextSensor *buttons_t_{nullptr};
  InternalGPIOPin *kout_pin_{nullptr};
  ISRInternalGPIOPin kout_isr_;
  volatile bool press_on_{false};
  volatile uint8_t press_mask_{0};
  volatile uint32_t press_hold_us_{42};
  uint32_t press_until_ms_{0};
  volatile uint32_t press_held_{0}, press_lost_{0};
  volatile uint8_t press_echo_{0};
  volatile uint32_t press_echo_n_{0};
  void slot_scan_loop_(uint32_t now);
  void key_out_test_loop_(uint32_t now);
  volatile uint32_t kt_edges_{0};
  uint32_t kt_edges0_{0}, kt_snaps0_{0}, kt_before_e_{0}, kt_before_s_{0}, kt_t0_{0}, kt_ms_{1000};
  uint8_t kt_state_{0};
  volatile bool slot_on_{false};
  volatile uint8_t slot_type_{0}, slot_pulse_{0};
  volatile uint32_t slot_hold_{12};
  volatile uint32_t frame_ctr_{0}, pair_ctr_{0};
  bool scan_on_{false};
  volatile uint8_t scan_idx_{0};
  uint32_t scan_next_ms_{0}, scan_hold_{12}, scan_ms_{600};
  volatile uint8_t scan_keys_[22]{};
  volatile uint16_t scan_cnt_[22]{};
  uint32_t last_ok_ms_{0};
  uint32_t checksum_errors_{0};
  uint32_t good_snaps_{0};
  uint32_t last_raw_ms_{0};
  uint32_t last_check_ms_{0};

  // расход воды
  float total_{0};
  float saved_total_{0};
  ESPPreferenceObject pref_flash_;
  ESPPreferenceObject pref_rtc_;
  float last_remaining_{-1};

  // последние опубликованные значения
  std::string l_display_, l_screen_, l_vtime_, l_rstart_, l_stage_, l_raw_;
  float l_remaining_{NAN}, l_flow_{NAN}, l_stage_num_{NAN}, l_stage_rem_{NAN}, l_cs_{NAN};
  int8_t l_regen_{-1}, l_lock_{-1}, l_menu_{-1}, l_ok_{-1};

  sensor::Sensor *remaining_s_{nullptr}, *flow_s_{nullptr}, *total_s_{nullptr}, *stage_num_s_{nullptr},
      *stage_rem_s_{nullptr}, *cs_err_s_{nullptr};
  text_sensor::TextSensor *display_t_{nullptr}, *screen_t_{nullptr}, *valve_time_t_{nullptr},
      *regen_start_t_{nullptr}, *stage_t_{nullptr}, *raw_t_{nullptr};
  binary_sensor::BinarySensor *regen_b_{nullptr}, *lock_b_{nullptr}, *menu_b_{nullptr}, *data_ok_b_{nullptr};
};

}  // namespace runxin
}  // namespace esphome
