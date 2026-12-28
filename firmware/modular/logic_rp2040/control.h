#pragma once
#include <Arduino.h>
#include "config.h"
#include <BnForecast.h>
#include <BnResponse.h>
#include "sensors.h"
#include "io_board.h"

class ZoneClimate;   // v6: см. climate.h

struct SystemState {
  BnResponse response;
  // --- уставки (из HA, но реально хранятся и применяются ТОЛЬКО тут -
  // персистентность обеспечивает SettingsStore/EEPROM, см. settings_store.h) ---
  float    zoneSetpoint[ZONE_COUNT]   = {21,21,21,21,21,21,21};
  float    boilerSetpoint             = 55.0f;
  float    boilerHysteresis           = 3.0f;
  uint8_t  recircMode                 = RECIRC_MODE_OFF;
  uint16_t recircPulseOnSec           = 60;
  uint16_t recircPulsePeriodMin       = 30;
  uint16_t recircScheduleStartMin     = 360;
  uint16_t recircScheduleStopMin      = 1380;
  bool     heatingEnabled             = true;
  uint8_t  systemMode                 = SYS_MODE_HOME;
  bool     diagnosticsEnabled         = true;
  uint8_t  boilerMode                 = BOILER_MODE_NORMAL;

  // The HA echo and settings store must keep the user's choices.
  uint8_t effectiveBoilerMode() const {
    if (sterilizationActive) return BOILER_MODE_STERILIZE;
    if (systemMode == SYS_MODE_VACATION ||
        (systemMode == SYS_MODE_AWAY && boilerMode != BOILER_MODE_STERILIZE))
      return BOILER_MODE_ECO;
    return boilerMode;
  }

  unsigned long lastSterilizationMs   = 0;
  bool     sterilizationActive        = false;
  unsigned long sterilizationStartMs  = 0;
  // v6.3: расписание стерилизации (хранится на RP, правится из HA)
  bool     sterEnabled        = true;
  uint8_t  sterDow            = 6;        // 0=Пн ... 6=Вс
  uint16_t sterMinute         = 180;      // 03:00
  uint16_t dayNumber          = 0xFFFF;   // дней с 1970-01-01 по местному времени (от HA через ESP)
  uint16_t sterForceCtr       = 0, sterCancelCtr = 0;  // счётчики нажатий кнопок
  bool     sterCmdValid       = false;    // ESP подтвердил настройки (иначе кнопки не читаем)
  uint8_t  sterPhase          = 0;        // 0 нет, 1 нагрев до 65, 2 выдержка
  uint8_t  sterLastResult     = 0;        // 0 не было, 1 ок, 2 не удалась, 3 отменена
  uint16_t sterLastDay        = 0xFFFF;   // день последней успешной стерилизации
  uint16_t sterHoldMin        = 0;        // сколько минут уже выдержали

  // --- ПИД зон (НОВОЕ: runtime-настраиваемые из HA, хранятся в EEPROM) ---
  float    pidKp         = ZONE_PID_KP_DEFAULT;
  float    pidKi         = ZONE_PID_KI_DEFAULT;
  float    pidKd         = ZONE_PID_KD_DEFAULT;
  float    pidMinDutyPct = ZONE_MIN_DUTY_PCT_DEFAULT;

  // --- НОВОЕ: косвенный счётчик электроэнергии ---
  // Настройки (persist через SettingsStore, как и всё выше):
  uint8_t  boilerPowerLevel  = 0;      // 0=3кВт, 1=6кВт, 2=9кВт (см. BOILER_POWER_LEVELS_KW)
  float    energyPriceRub    = 5.0f;   // цена за 1 кВт·ч
  // Живые (НЕ persist здесь - копии для протокола, см. ha_link.*):
  uint16_t energyResetCounterEcho = 0; // последнее увиденное значение "счётчика нажатий" кнопки сброса с ESP
  float    energyHeatingKwh  = 0.0f;   // текущее накопленное - зеркало из EnergyMeter, для передачи в HA
  float    energyDhwKwh      = 0.0f;   // текущее накопленное - зеркало из EnergyMeter, для передачи в HA

  // --- режим зон (выбирается из HA, преднастройки термостата) ---
  uint8_t  zoneModeRequested[ZONE_COUNT] = {};
  // Фактически применяемый режим с учётом реальной доступности датчиков
  // (см. ZoneController::update) - именно это значение уходит в HA,
  // чтобы интерфейс мог "отменить" выбор пользователя, если датчика нет.
  uint8_t  zoneEffectiveMode[ZONE_COUNT] = {};
  bool     zoneAirSensorOk[ZONE_COUNT]   = {};
  bool     zoneFloorSensorOk[ZONE_COUNT] = {};
  // Текущее время от HA, минуты от полуночи 0..1439, -1 = неизвестно
  int16_t  currentMinuteOfDay          = -1;

  // --- измерения ---
  float    zoneAirTemp[ZONE_COUNT]    = {};
  float    zoneFloorTemp[ZONE_COUNT]  = {};
  float    boilerTemp                 = NAN;
  float    supplyTemp                 = NAN;
  float    returnTemp                 = NAN;

  // --- вычисленные ---
  float    zoneEffectiveSetpoint[ZONE_COUNT] = {21,21,21,21,21,21,21};
  float    zoneControlTemp[ZONE_COUNT] = {};
  // Скважность ПИД по зоне, 0..100% (НОВОЕ: теперь также уходит в HA -
  // см. REG_STAT_ZONE_DUTY_BASE в ha_link.h - "на сколько процентов
  // сейчас греет" каждая зона).
  float    zoneDutyPct[ZONE_COUNT]    = {};
  float    zoneDutyRawPct[ZONE_COUNT] = {};
  bool     zoneValveOn[ZONE_COUNT]    = {};
  // Регулятор зоны закрыл клапан по пределу температуры пола (floorSafetyMax):
  // обработчик входов термостатов (applyZoneInputs) не должен его переоткрыть.
  bool     zoneFloorLimited[ZONE_COUNT] = {};
  bool zoneSensorBlocked[ZONE_COUNT] = {};
  BnForecast forecast;       // необязательный пакет F1, только в ОЗУ
  float    haOutdoorDelta   = NAN;     // v6.5: ожидаемое изменение уличной температуры на горизонте HA, °C
  // v6.5: параметры, регулируемые из HA (хранит ESP; пока не пришли - значения по умолчанию из config.h)
  float    fcWeight         = CLIMATE_FORECAST_WEIGHT;      // доля учитываемого изменения прогноза, 0..1
  float    fcMaxDelta       = CLIMATE_FORECAST_MAX_DELTA_C; // предел учитываемого изменения, °C
  float    alBoilerColdC    = ALERT_BOILER_COLD_C;
  uint16_t alBoilerMin      = ALERT_BOILER_COLD_ON_MIN;
  float    alHouseColdC     = ALERT_HOUSE_COLD_C;
  uint16_t alHouseMin       = ALERT_HOUSE_ON_MIN;
  float    haWindNowMs      = NAN;     // v6.5: ветер сейчас из HA, м/с
  float    haWindAheadMs    = NAN;     // v6.5: ожидаемый ветер на горизонте HA, м/с
  float    windCoef         = CLIMATE_WIND_COEF_DEFAULT;   // °C на м/с отклонения от обычного ветра
  float    windRefMs        = NAN;     // обычный ветер (медленное среднее)
  float    fcTrust          = FC_LEARN_PRIOR_TRUST;        // 0..1, обученное доверие к прогнозу
  uint16_t fcLearnN         = 0;       // сколько сравнений набрано
  float    climateTeffShift = 0;       // сдвиг "эффективной" уличной температуры (прогноз+ветер), °C
  float    totalDutyPct     = 0;       // общая мощность отопления, % (среднее по зонам)
  uint16_t alertBits        = 0;
  float    zoneFollowDutyPct = 0;      // v6.7: средняя мощность зон с датчиками (для зон без датчиков)
  // v6.7: часы RP и свежесть данных из HA. Время/день приходят от HA через ESP;
  // между синхронизациями (и если ESP/HA пропали) RP ведёт часы сама по millis().
  int16_t  timeRxMin  = -1;  unsigned long timeRxMs = 0;   // последняя принятая минута суток
  uint16_t dayRx      = 0xFFFF; int16_t dayRxMin = -1; unsigned long dayRxMs = 0;
  unsigned long haClimRxMs = 0, haClim2RxMs = 0;           // когда последний раз пришли входы из HA       // v6.5: бит0 = нет горячей воды, бит1 = дом не прогревается
  uint16_t zoneNextOnSec[ZONE_COUNT]  = {};   // v6.4: через сколько секунд реле зоны включится (0 = уже вкл., 65535 = не ожидается)
  bool     floorHeatingBlocked        = false;

  // --- агрегаты ---
  bool     boilerPriority   = false;
  bool     boilerHeating    = false;
  bool     pumpFloorOn      = false;
  bool     pumpBoilerOn     = false;
  bool     pumpRecircOn     = false;
  bool     boilerDemandOn   = false;
  // Запрос котла, реально применённый к выходам (насос подтверждён, команда
  // ушла) - по нему начисляется энергия, чтобы блокировки не завышали кВт·ч.
  bool     boilerDemandApplied = false;
  uint8_t  valve3wPosition  = 0;
  // v6.1: доля времени (сглаженная), когда контур отопления не отдан бойлеру
  bool     dhwBlocked       = false;
  float    dhwAvail         = 1.0f;
  float    dhwComp          = 1.0f;
  // v6.2: ограничитель ГВС
  bool     dhwLimitEnabled  = true;     // настройка из HA (кнопка "ограничение ГВС")
  bool     dhwYield         = false;    // сейчас бойлеру запрещён нагрев - контур отдан отоплению
  uint8_t  dhwLimitState    = 1;        // 0=выкл, 1=норма, 2=дому не хватает тепла, 3=уступаем отоплению
  uint16_t dhwYieldCount    = 0;        // сколько раз уступали с момента старта

  // --- диагностика ---
  uint32_t faultBits = 0;
  unsigned long uptimeSec = 0;

  // --- v6: КЛИМАТ. Настройки (хранятся в /climate.dat, см. climate.h;
  // меняются из HA через блок REG_CSET_*) ---
  uint8_t  climateMode        = CLIMATE_MODE_FULL;
  uint16_t climateLookaheadMin = CLIMATE_LOOKAHEAD_DEFAULT_MIN;
  uint8_t  solarSource        = 0;      // 0=значение из HA, 1=локальный I2C датчик, 2=аналоговый вход, 3=выкл
  bool     headsInstalled     = false;  // термоголовки на зонах установлены (зоны греют независимо)
  uint8_t  ffWeightPct        = CLIMATE_FF_DEFAULT_PCT;
  // Живые входы из HA (не хранятся): NAN = HA значения не передаёт
  float    haOutdoorTemp      = NAN;
  float    haSolarIdx         = NAN;    // 0..100 %
  float    haSolarAheadIdx    = NAN;    // прогноз индекса солнца через ~час (из HA), 0..100 %
  uint16_t climateResetCtrEcho = 0;     // счётчик нажатий "сбросить обучение"
  bool     espSynced          = false;  // ESP подтвердил синхронизацию (копия REG_SET_ESP_SYNCED)
  // Вычисленное (уходит в HA, блок REG_CLIM_*):
  float    outdoorTemp        = NAN;
  float    phaseV[3]          = {NAN, NAN, NAN};   // v7.7: фазы сети из HA (через ESP 3.19) - для экрана схемы
  float    phaseA[3]          = {NAN, NAN, NAN};
  uint8_t  outdoorSource      = 0;      // 0=нет, 1=датчик на RP, 2=погода из HA
  float    solarIdx           = NAN;    // 0..100 % (NAN = источника нет)
  uint8_t  solarActual        = 0;      // 0=нет, 1=HA, 2=BH1750, 3=VEML7700, 4=аналоговый
  float    solarLux           = NAN;
  float    zoneSlope[ZONE_COUNT]    = {};   // °C/ч
  float    zonePredTemp[ZONE_COUNT] = {};   // температура, по которой считает ПИД
  float    zoneFfPct[ZONE_COUNT]    = {};   // вклад "базовой скважности по погоде"
  float    zoneSunSlope[ZONE_COUNT] = {};   // ожидаемый рост от солнца/фона, °C/ч
  float    zoneLearnConf[ZONE_COUNT] = {};  // доверие к обученной модели, %
  float    houseIndoorAvg     = NAN;
  float    houseLossKw        = NAN;    // сколько дом теряет СЕЙЧАС при текущей разнице температур
  float    houseUaWk          = NAN;    // коэффициент теплопотерь, Вт/К
  float    houseLoss24Kw      = NAN;    // средние потери за последние 24 ч, кВт
  float    houseHeat24Kwh     = NAN;    // электроэнергия на отопление за последние 24 ч
  uint8_t  houseLossStatus    = 0;      // 0=нет данных, 1=копим данные, 2=оценка готова, 3=значение из памяти
  float    learnProgressPct   = 0;

  // --- НОВОЕ: обнаружение/назначение датчиков (заполняется в
  // heating_rp2040.ino из SensorHub, читается в HaLink::pushSensors).
  // Сами привязки "слот -> адрес" хранятся в SensorHub и в /sensors.dat,
  // здесь - только зеркало для передачи в HA. ---
  uint8_t  sensNewCount = 0;
  uint8_t  sensNewAddr[SENSOR_MAX_NEW][8] = {};
  float    sensNewTemp[SENSOR_MAX_NEW] = {};
  uint8_t  sensSlotAddr[SENSOR_COUNT][8] = {};
  uint8_t  sensFoundTotal = 0;
  uint16_t sensCmdEchoSeq = 0;
  uint8_t  sensCmdResult  = 0;
  bool     sensForcePush  = false;   // отправить блок датчиков в HA вне очереди
  // Команда от HA (HaLink::pullSetpoints -> .ino -> SensorHub::handleCommand)
  bool     sensCmdFresh   = false;   // true только если блок команд реально прочитан после синхронизации
  uint16_t sensCmdSeq     = 0;
  uint16_t sensCmdAction  = 0;
  uint16_t sensCmdSlot    = 0;
  uint8_t  sensCmdAddr[8] = {};
};

class ZonePid {
public:
  void begin(uint16_t windowSec);
  void groupWindow(uint16_t base, bool group) {
    _windowSec = group && base == 1800 ? 2400 : base;
  }
  // ИЗМЕНЕНО: коэффициенты теперь передаются параметрами (runtime,
  // из SystemState), а не берутся из #define - позволяет крутить их
  // из HA без перепрошивки.
  // v6: ffPct - "подмешиваемая" базовая скважность (по погоде), 0 = как в v5.
  float compute(float temp, float setpoint, float dtSec,
                float kp, float ki, float kd, float minDutyPct, float ffPct = 0.0f,
                float taperBandC = 0.0f, bool freezeI = false, float tempReal = NAN);
  // v7.0: «память» интеграла в процентах мощности - сохраняется между перезагрузками
  float integralPct(float ki) const { return ki * _integral; }
  void  setIntegralPct(float pct, float ki) { _integral = pct / fmaxf(ki, 0.0001f); }
  bool  shouldBeOn(float dutyPct, unsigned long nowMs);
  uint16_t secToWindowEnd(unsigned long nowMs) const;   // v6.4: до начала следующего окна ШИМ
private:
  float _integral = 0;
  float _prevError = 0;
  uint16_t _windowSec = 900;
  unsigned long _windowStartMs = 0;
  // НОВОЕ: для честной производной - сколько времени реально накопилось
  // с последнего ФАКТИЧЕСКОГО изменения ошибки (а не с прошлого вызова
  // compute(), который происходит практически непрерывно) - см. .cpp.
  float _derivativeAccumSec = 0;
  bool  _wasOn = false;          // для гистерезиса порога минимальной скважности
};

class ZoneController {
public:
  void begin(const ZoneConfig& cfg);
  // v6: zc - климатическая "приставка" этой зоны (упреждение + обучение).
  void update(SystemState& state, const SensorHub& sensors, uint8_t zoneIdx, float dtSec,
              ZoneClimate& zc);
  ZonePid& pid() { return _pid; }   // v7.0: для сохранения интеграла
private:
  ZoneConfig _cfg;
  ZonePid _pid;
  float _tRealFilt = NAN;           // v7.0: сглаженная РЕАЛЬНАЯ температура (для интеграла)
  // v6.4: фильтр входа ПИД и минимальное время между переключениями реле зоны
  float _tFilt = NAN;
  bool  _valve = false;
  unsigned long _lastSwitchMs = 0;
  bool  _switchedOnce = false;
};

class SystemModeController {
public:
  void begin();
  void update(SystemState& state, unsigned long nowMs);
};

class BoilerController {
public:
  void begin();
  void update(SystemState& state, const SensorHub& sensors, float dtSec);
private:
  unsigned long _lastOnMs = 0;
  unsigned long _lastOffMs = 0;
  bool _everOn = false;
  bool _everOff = false;
  bool _heating = false;
};

class Valve3Way {
public:
  void begin();
  // Учитываем состояние выходов реле и время хода клапана.
  void update(SystemState& state, IoBoard& io, bool boilerPriority, unsigned long nowMs, bool boilerOff = true);
  bool isIdle() const { return _phase == IDLE; }
private:
  enum Phase { IDLE, MOVING_TO_DHW, MOVING_TO_HEATING };
  Phase _phase = IDLE;
  unsigned long _moveStartMs = 0;
  bool _driveAccepted = false;
  int8_t _knownPosition = -1;
};

class OtLink;
void applyHeatingOutputs(SystemState& state, IoBoard& io, OtLink* ot = nullptr);

class PumpController {
public:
  void begin();
  void update(SystemState& state, bool anyTrustedZoneOpen, unsigned long nowMs);
private:
  // ИЗМЕНЕНО: раньше называлось "_everTrustedZoneOpen" и означало только
  // "была ли открыта зона". Теперь означает более широкое условие "насос
  // пола сейчас оправдан" (зона открыта И бойлер не забрал приоритет) -
  // см. .cpp: и закрытие зоны, и появление приоритета бойлера гасят
  // насос ОДИНАКОВО, через FLOOR_PUMP_OFF_DELAY_SEC, а не мгновенно.
  bool _everFloorPumpJustified = false;
  unsigned long _lastFloorPumpJustifiedMs = 0;
  bool _everPriorityCleared = false;
  unsigned long _boilerPriorityClearedAtMs = 0;
  bool _boilerPriorityPrev = false;
  // НОВОЕ: добег насоса бойлера после снятия boilerHeating
  bool _everBoilerHeatingOn = false;
  unsigned long _lastBoilerHeatingOnMs = 0;
};

class RecircScheduler {
public:
  void begin();
  void update(SystemState& state, int currentMinuteOfDay, unsigned long nowMs);
private:
  unsigned long _cycleStartMs = 0;
};

class BoilerDemandController {
public:
  void begin();
  void update(SystemState& state, bool anyTrustedZoneOpen, unsigned long nowMs);
private:
  bool _lastState = false;
  bool _everChanged = false;
  unsigned long _lastChangeMs = 0;
};

class Diagnostics {
public:
  void begin();
  void update(SystemState& state, unsigned long nowMs);
private:
  struct ZoneTrack {
    uint8_t mode = 0;
    bool tracking = false;
    unsigned long startMs = 0;
    float startTemp = NAN;
  };
  ZoneTrack _zoneTrack[ZONE_COUNT];
  bool _pumpTracking = false;
  unsigned long _pumpTrackStartMs = 0;
  int8_t _trackedPump = -1;
};
