#pragma once
#include <Arduino.h>
#include "config.h"
#include "control.h"
#include "sensors.h"

// =======================================================================
//  v6: КЛИМАТ
//
//  Что делает модуль:
//   1. Уличная температура: слот №12 датчиков (OUTDOOR_SENSOR_IDX) с
//      фильтром от выбросов; если датчик пропал - подхватывает температуру
//      погоды из HA (state.haOutdoorTemp).
//   2. "Индекс солнца" 0..100 %: из HA (любой датчик освещённости/погода),
//      из локального I2C датчика (BH1750 / VEML7700) или с аналогового
//      входа. Источник выбирается в HA, перепрошивать ничего не нужно.
//   3. Упреждающее управление зоны (ZoneClimate::step): ПИД считает не по
//      текущей температуре, а по ожидаемой через N минут - по измеренной
//      скорости роста и по обученной модели "солнце + внутренние
//      тепловыделения". Именно это перестаёт греть, когда в комнату
//      заглянуло солнце.
//   4. Самообучение (режим FULL), без внешних библиотек, 2-3 числа на
//      час суток на зону:
//        - k[час], b[час]: на "свободном выбеге" (нагрева не было >=40 мин)
//          скорость изменения температуры = k*солнце + b (МНК-шаг);
//        - base[корзина улицы]: какая скважность реально держит уставку при
//          такой уличной температуре (погодозависимость).
//      Таблицы хранятся в /climate.dat, пишутся редко (раз в 3 часа и только
//      если были изменения) - флеш не изнашивается.
//   5. Теплопотери дома: кВт "сейчас", Вт/К и средние за сутки.
// =======================================================================

// ----- результат шага зоны -----
struct ClimateOut {
  float predTemp = NAN;   // по какой температуре считает ПИД
  float ffPct    = 0;     // базовая скважность по погоде, %
  float slope    = NAN;   // измеренная скорость, °C/ч
  float sunSlope = 0;     // ожидаемый рост от солнца/фона, °C/ч
  float conf     = 0;     // доверие к модели 0..1
};

// ----- обученные таблицы одной зоны -----
struct ZoneLearn {
  float   k[24];
  float   b[24];
  uint8_t nAll[24];
  uint8_t nSun[24];
  float   base[CLIMATE_BASE_BINS];
  uint8_t nBase[CLIMATE_BASE_BINS];
  void clear();
  void sanitize();
};

class ZoneClimate {
public:
  void begin(ZoneLearn* learn, unsigned long nowMs);
  ClimateOut step(SystemState& st, uint8_t z, float controlTemp, float setpoint,
                  float dtSec, unsigned long nowMs);
  void idle(SystemState& st, uint8_t z);
  void publish(SystemState& st, uint8_t z, const ClimateOut& co);
  bool takeDirty() { bool d = _dirty; _dirty = false; return d; }
  float progressPct() const;      // доля часов суток, по которым уже есть данные
  float slope() const { return _slopeValid ? _slope : NAN; }
private:
  ZoneLearn* _lrn = nullptr;
  float _ring[CLIMATE_SLOPE_SAMPLES];
  uint8_t _ringN = 0, _ringHead = 0;
  float _accSample = 0;           // секунд с прошлого отсчёта
  unsigned long _learnAccMs = 0;
  float _slope = 0; bool _slopeValid = false;
  unsigned long _lastHeatingMs = 0;
  float _prevSp = NAN;
  unsigned long _lastSpChangeMs = 0;
  bool _dirty = false;
  float _lastPredRise = 0;
  void pushSample(float t);
  void learnTick(const SystemState& st, uint8_t z, float controlTemp, float setpoint, unsigned long nowMs);
  float baseDuty(float outdoor, float* confOut) const;
  static uint8_t binFor(float outdoor);
};

// ----- вход "солнце" -----
class SolarInput {
public:
  // Возвращает индекс 0..100 (NAN - источника нет); заполняет state.solar*.
  void update(SystemState& st, unsigned long nowMs);
private:
  bool _wireStarted = false;
  uint8_t _dev = 0;                 // 0 нет, 1=BH1750, 2=VEML7700
  uint8_t _addr = 0;
  unsigned long _lastScanMs = 0; bool _scanned = false;
  unsigned long _lastReadMs = 0;
  uint8_t _failStreak = 0;
  float _lux = NAN;
  bool  _luxFresh = false;
  float _filt = NAN;
  unsigned long _lastFiltMs = 0;
  bool  _adcInit = false;
  void i2cEnsure();
  bool i2cProbe();
  void i2cRead();
  static float vemlCorrect(float lux);
};

// ----- теплопотери дома -----
class HouseLoss {
public:
  void begin(float persistedUa);
  void update(SystemState& st, unsigned long nowMs);
  float ua() const { return _ua; }
  bool takeDirty() { bool d = _dirty; _dirty = false; return d; }
private:
  struct Bucket { float e, tin, tout; bool valid; };
  Bucket _b[HOUSE_LOSS_BUCKETS];
  uint8_t _n = 0, _head = 0;                  // _head - куда писать следующий
  unsigned long _bucketStartMs = 0;
  bool _started = false;
  float _startEnergy = 0;
  double _sumTin = 0, _sumTout = 0; uint32_t _nTin = 0, _nTout = 0, _ticks = 0;
  unsigned long _lastSampleMs = 0;
  float _ua = NAN; bool _uaFromFlash = false;
  float _p24 = NAN, _e24 = NAN; uint8_t _status = 0;
  float _lastSavedUa = NAN;
  bool _dirty = false;
  void finalizeBucket(float energyNow, unsigned long nowMs);
  void recompute();
};

// ----- менеджер -----
class ClimateManager {
public:
  // Загружает /climate.dat (настройки -> state, таблицы -> зоны). Вызывать
  // в setup() ПОСЛЕ LittleFS (SettingsStore.begin()).
  void begin(SystemState& st, unsigned long nowMs);
  // Каждую итерацию loop(): уличная температура, солнце, теплопотери,
  // сохранение. Тяжёлого внутри нет - всё троттлится.
  void update(SystemState& st, const SensorHub& sensors, unsigned long nowMs);
  ZoneClimate& zone(uint8_t i) { return _zone[i]; }
private:
  ZoneClimate _zone[ZONE_COUNT];
  ZoneLearn   _learn[ZONE_COUNT];
  SolarInput  _solar;
  HouseLoss   _house;
  // уличный фильтр
  float _outF = NAN; bool _outHave = false; unsigned long _outLastGoodMs = 0; uint8_t _outOutliers = 0;
  uint32_t _outToken = 0;
  float _outAccepted = NAN, _outCandidate = NAN;
  unsigned long _dhwLastMs = 0;
  // ограничитель ГВС
  unsigned long _starveSince = 0, _dhwSince = 0, _yieldSince = 0;
  bool _starved = false;
  bool _prevBoilerHeating = false;
  // хранение
  struct Cfg { uint8_t mode, solarSource, heads, ffWeight; uint16_t lookaheadMin; uint8_t dhwLimit; };
  Cfg _savedCfg{};
  Cfg _pendingCfg{};
  bool _cfgPending = false; unsigned long _cfgChangedMs = 0;
  bool _tablesDirty = false;
  unsigned long _lastSaveMs = 0; bool _everSaved = false;
  bool _haveResetBaseline = false; uint16_t _resetBaseline = 0;

  struct Persisted {
    uint32_t magic;
    uint16_t version;
    uint16_t length;
    uint8_t  mode, solarSource, heads, ffWeight;
    uint16_t lookaheadMin; uint16_t pad;
    float    ua;
    ZoneLearn z[ZONE_COUNT];
    uint16_t crc;
  };
  static const uint32_t MAGIC = 0x434C494DUL;   // "CLIM"
  static const uint16_t VERSION = 1;
  static constexpr const char* FILE_PATH     = "/climate.dat";
  static constexpr const char* FILE_PATH_TMP = "/climate.tmp";
  static uint16_t crc16(const uint8_t* d, size_t n);
  bool load(SystemState& st);
  bool save(const SystemState& st, unsigned long nowMs);
  void updateOutdoor(SystemState& st, const SensorHub& sensors, unsigned long nowMs);
  void updateAlerts(SystemState& st, unsigned long nowMs);
  void updateForecast(SystemState& st, unsigned long nowMs);   // v6.5: ветер, обучение доверия, общая мощность
  struct FcSample { unsigned long ms; float pred; float out; bool used; };
  FcSample _fcS[12]; uint8_t _fcN = 0;
  unsigned long _fcLastSampleMs = 0, _windLastMs = 0; bool _fcHave = false;
  float _fcSxy = 0, _fcSxx = 0;
  // v6.5: тревоги - "условие держится с" / "восстановление держится с" / включена
  struct AlertState { unsigned long since = 0, okSince = 0; bool on = false; };
  AlertState _alBoiler, _alHouse;
  static void alertStep(AlertState& a, bool cond, bool recovered, unsigned long nowMs, unsigned long onMs, unsigned long offMs);
  void updateDhwAvail(SystemState& st, unsigned long nowMs);
  void updateDhwLimit(SystemState& st, unsigned long nowMs);
  void updateStore(SystemState& st, unsigned long nowMs);
  Cfg cfgOf(const SystemState& st) const;
};
