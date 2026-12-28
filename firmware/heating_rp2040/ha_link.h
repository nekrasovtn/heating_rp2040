#pragma once
#include <Arduino.h>
#include "heating_bus.h"
#include "config.h"
#include "control.h"

// =======================================================================
//  РЕГИСТРЫ MODBUS МЕЖДУ RP2040 (master) И ESP8266-МОСТОМ К HA (slave,
//  адрес ESP32_HA_ADDR).
//
//  АРХИТЕКТУРА (НОВОЕ): единственный источник истины по настройкам -
//  RP2040 (хранит их в EEPROM, см. settings_store.h). ESP8266 НИЧЕГО не
//  хранит между своими перезагрузками: все "настроечные" сущности на ESP
//  - это просто зеркало блока REG_STAT_SET_* (то, что реально применено
//  на RP2040), которое ESP подтягивает к себе ОДИН РАЗ сразу после
//  (пере)подключения, и дальше эти локальные сущности - "живое" желаемое
//  значение, которое RP2040 читает через REG_SET_* на каждом опросе.
//
//  Флаг REG_SET_ESP_SYNCED - подтверждение от ESP: "я подтянул к себе
//  актуальные настройки с RP2040, остальным REG_SET_* можно доверять".
//  Пока он равен 0 (сразу после перезагрузки/переподключения ESP),
//  RP2040 ПОЛНОСТЬЮ игнорирует блок REG_SET_* и продолжает работать по
//  тому, что уже загружено из своей EEPROM - иначе "заводские" (из YAML)
//  значения на свежезагруженном ESP тут же затёрли бы реальные настройки
//  (это и была причина потери настроек при отключении питания).
// =======================================================================

// ---- уставки: пишет HA (через локальные сущности ESP), читает RP2040 ----
#define REG_SET_ZONE_BASE          0x0000   // 7 регистров, S_WORD*10
#define REG_SET_BOILER             0x0007
#define REG_SET_BOILER_HYSTERESIS  0x0008
#define REG_SET_RECIRC_MODE        0x0009
#define REG_SET_RECIRC_ON_SEC      0x000A
#define REG_SET_RECIRC_PERIOD_MIN  0x000B
#define REG_SET_RECIRC_SCHED_START 0x000C
#define REG_SET_RECIRC_SCHED_STOP  0x000D
#define REG_SET_HEATING_ENABLE     0x000E
#define REG_SET_SYSTEM_MODE        0x000F
#define REG_SET_DIAGNOSTICS_EN     0x0010
#define REG_SET_BOILER_MODE        0x0011
#define REG_SET_ZONE_MODE_BASE     0x0012   // 7 регистров
#define REG_SET_CURRENT_MINUTE     0x0019
// НОВОЕ:
#define REG_SET_ESP_SYNCED         0x001A   // 0/1, см. пояснение выше
#define REG_SET_PID_KP             0x001B   // Kp*100
#define REG_SET_PID_KI             0x001C   // Ki*1000
#define REG_SET_PID_KD             0x001D   // Kd*100
#define REG_SET_PID_MIN_DUTY       0x001E   // минимальная скважность, %*10
// НОВОЕ: косвенный счётчик энергии
#define REG_SET_BOILER_POWER_LEVEL 0x001F   // 0=3кВт,1=6кВт,2=9кВт
#define REG_SET_ENERGY_PRICE       0x0020   // цена за кВт·ч * 100
#define REG_SET_ENERGY_RESET_CTR   0x0021   // счётчик нажатий кнопки "сбросить" на ESP
// НОВОЕ: команды назначения датчиков (счётчик нажатий + параметры, тот же
// приём, что и у сброса энергии - RP2040 исполняет, только если счётчик
// вырос, см. SensorHub::handleCommand)
#define REG_SET_SENS_CMD_SEQ       0x0022   // счётчик нажатий кнопок "назначить"/"освободить"
#define REG_SET_SENS_CMD_ACTION    0x0023   // 1 = назначить, 2 = освободить слот
#define REG_SET_SENS_CMD_SLOT      0x0024   // номер слота 0..SENSOR_COUNT-1
#define REG_SET_SENS_CMD_ADDR      0x0025   // 4 регистра = 8 байт адреса (старший байт первым)
#define REG_SET_COUNT              0x29     // 41 регистр

// ---- статус: пишет RP2040, читает HA ----
#define REG_STAT_ZONE_AIR_BASE     0x0100
#define REG_STAT_ZONE_FLOOR_BASE   0x0107
#define REG_STAT_BOILER_TEMP       0x010E
#define REG_STAT_ZONE_VALVE_MASK   0x010F
#define REG_STAT_PUMP_MASK         0x0110
#define REG_STAT_VALVE3W_POS       0x0111
#define REG_STAT_BOILER_FLAGS      0x0112
#define REG_STAT_FAULT_LOW         0x0113
#define REG_STAT_FAULT_HIGH        0x0114
#define REG_STAT_UPTIME_LOW        0x0115
#define REG_STAT_UPTIME_HIGH       0x0116
#define REG_STAT_SUPPLY_TEMP       0x0117
#define REG_STAT_RETURN_TEMP       0x0118
#define REG_STAT_ZONE_CTRL_BASE    0x0119   // 7 регистров
#define REG_STAT_ZONE_MODE_PACKED  0x0120
#define REG_STAT_ZONE_SENSOR_MASK  0x0121
// НОВОЕ: скважность ПИД по зонам, %*10 (0..1000) - "на сколько процентов
// сейчас греет" каждая зона
#define REG_STAT_ZONE_DUTY_BASE    0x0122   // 7 регистров
// НОВОЕ: эхо реально применённых настроек - то, что сейчас лежит в
// SystemState на RP2040 (после загрузки из EEPROM/применения от HA).
// Единственное, на что ESP имеет право ориентироваться при своей
// (пере)инициализации локальных сущностей - см. REG_SET_ESP_SYNCED выше.
#define REG_STAT_SET_ZONE_BASE          0x0129   // 7 регистров, S_WORD*10
#define REG_STAT_SET_BOILER             0x0130
#define REG_STAT_SET_BOILER_HYST        0x0131
#define REG_STAT_SET_RECIRC_MODE        0x0132
#define REG_STAT_SET_RECIRC_ON_SEC      0x0133
#define REG_STAT_SET_RECIRC_PERIOD_MIN  0x0134
#define REG_STAT_SET_RECIRC_SCHED_START 0x0135
#define REG_STAT_SET_RECIRC_SCHED_STOP  0x0136
#define REG_STAT_SET_HEATING_ENABLE     0x0137
#define REG_STAT_SET_SYSTEM_MODE        0x0138
#define REG_STAT_SET_DIAGNOSTICS_EN     0x0139
#define REG_STAT_SET_BOILER_MODE        0x013A
#define REG_STAT_SET_ZONE_MODE_BASE     0x013B   // 7 регистров
#define REG_STAT_SET_PID_KP             0x0142
#define REG_STAT_SET_PID_KI             0x0143
#define REG_STAT_SET_PID_KD             0x0144
#define REG_STAT_SET_PID_MIN_DUTY       0x0145
// НОВОЕ: эхо настроек счётчика энергии + сами накопленные значения
#define REG_STAT_SET_BOILER_POWER_LEVEL 0x0146
#define REG_STAT_SET_ENERGY_PRICE       0x0147
// Накопленная энергия, десятые доли кВт·ч, 32 бита (low/high) - с
// запасом по диапазону на весь отопительный сезон и дольше.
#define REG_STAT_ENERGY_HEATING_KWH_LOW  0x0148
#define REG_STAT_ENERGY_HEATING_KWH_HIGH 0x0149
#define REG_STAT_ENERGY_DHW_KWH_LOW      0x014A
#define REG_STAT_ENERGY_DHW_KWH_HIGH     0x014B
#define REG_STAT_COUNT              0x4C      // 76 регистров

// ---- НОВОЕ: отдельный (редкий) блок про датчики: пишет RP2040, читает HA.
// Отдельно от основного REG_STAT_* блока, чтобы не удлинять частый обмен
// на 9600 бод: уходит раз в SENSOR_PUSH_PERIOD_MS или сразу после команды.
#define REG_STAT_SENS_BASE         0x0200
#define REG_STAT_SENS_NEW_COUNT    0x0200   // сколько неназначенных датчиков найдено (0..SENSOR_MAX_NEW)
#define REG_STAT_SENS_CMD_SEQ      0x0201   // seq последней исполненной команды
#define REG_STAT_SENS_CMD_RESULT   0x0202   // SensorCmdResult (см. sensors.h)
#define REG_STAT_SENS_FOUND_TOTAL  0x0203   // всего устройств на шине в последнем проходе
#define REG_STAT_SENS_NEW_LIST     0x0204   // SENSOR_MAX_NEW * 5 регистров: 4 адрес + 1 температура*10
#define REG_STAT_SENS_SLOT_LIST    0x0222   // SENSOR_COUNT * 4 регистра: адрес слота (нули = пуст)
#define SENSOR_SLOTS_LEGACY        13       // слоты 0..12 - в старом блоке (ESP любых версий)
#define REG_STAT_SENS_COUNT        (4 + SENSOR_MAX_NEW * 5 + SENSOR_SLOTS_LEGACY * 4)   // 82
#define REG_STAT_SENS_SLOT_EXT     0x0270   // v7.3/7.6 (ESP 3.18+): слоты 13.. по 4 регистра

// ---- v6: КЛИМАТ. Отдельные блоки (старый обмен не затронут; если ESP на
// старой прошивке и этих регистров нет - RP просто молча пропускает эти
// обмены и работает как v5) ----
// Настройки/входы: пишет HA (через ESP), читает RP (раз в CLIMATE_SYNC_PERIOD_MS).
#define REG_CSET_BASE              0x0040
#define REG_CSET_MODE              0x0040   // 0=выкл (как v5), 1=упреждение, 2=упреждение+обучение
#define REG_CSET_LOOKAHEAD_MIN     0x0041   // горизонт прогноза, минуты 0..180
#define REG_CSET_SOLAR_SRC         0x0042   // 0=из HA, 1=локальный I2C, 2=аналоговый вход, 3=выкл
#define REG_CSET_HEADS             0x0043   // 0/1 термоголовки установлены
#define REG_CSET_FF_WEIGHT         0x0044   // вес базовой скважности по погоде, %
#define REG_CSET_RESET_CTR         0x0045   // счётчик нажатий "сбросить обучение"
#define REG_CSET_HA_OUTDOOR        0x0046   // погода из HA, °C*10 (TEMP_NAN_CODE = нет)
#define REG_CSET_HA_SOLAR          0x0047   // индекс солнца из HA, %*10 (0xFFFF = нет)
#define REG_CSET_VALID             0x0048   // 0 до эха, 1 старый обмен, 0xF101 пакет погоды F1
#define REG_CSET_SOLAR_AHEAD       0x0049   // прогноз индекса солнца через ~час из HA, %*10 (0xFFFF = нет)
#define REG_CSET_COUNT             10
// v6.2: отдельный (необязательный) блок - старый ESP его просто не знает
#define REG_CSET2_BASE             0x004A
#define REG_CSET2_DHW_LIMIT        0x004A   // 1 = ограничение ГВС включено, 0 = выключено
#define REG_CSET2_HA_FORECAST      0x004B   // v6.5: ожидаемое изменение уличной температуры через ~2-5 ч, °C*10 (0x7FFF = нет)
#define REG_CSET2_COUNT            1        // (0x004B читается отдельной транзакцией)
// v6.3: стерилизация (необязательный блок настроек из HA)
// v6.5: настройки прогноза/тревог из HA (читаются одной транзакцией; 0xFFFF = "не задано", берётся значение по умолчанию)
#define REG_CSET4_BASE             0x004C   // 0: вес прогноза, %  1: предел изменения, °C*10  2: бойлер холоднее, °C*10
                                            // 3: ... дольше, мин  4: зона холоднее уставки, °C*10  5: ... дольше, мин
#define REG_CSET4_COUNT            6
// v6.5: ветер из HA (отдельная транзакция): 0: сейчас, м/с*10 (0x7FFF=нет)  1: через 2-5 ч, м/с*10  2: коэффициент, °C на м/с *100
#define REG_CSET5_BASE             0x0052
#define REG_CSET5_COUNT            3
#define REG_CSET3_BASE             0x0060
#define REG_CSET3_DAYNUM           0x0060   // дней с 1970-01-01 по местному времени (0xFFFF = нет времени)
#define REG_CSET3_STER_ENABLE      0x0061   // 0/1; 0xFFFF = ESP ещё не подтянул эхо (RP игнорирует)
#define REG_CSET3_STER_DOW         0x0062   // 0=Пн ... 6=Вс
#define REG_CSET3_STER_MINUTE      0x0063   // минуты от полуночи
#define REG_CSET3_STER_FORCE_CTR   0x0064   // счётчик "запустить сейчас"
#define REG_CSET3_STER_CANCEL_CTR  0x0065   // счётчик "отменить"
#define REG_CSET3_COUNT            6

// Статус: пишет RP, читает HA.
#define REG_CLIM_BASE              0x0300
#define REG_CLIM_MAGIC             0x0300   // 0xC11A
#define REG_CLIM_ECHO_MODE         0x0301
#define REG_CLIM_ECHO_LOOKAHEAD    0x0302
#define REG_CLIM_ECHO_SOLAR_SRC    0x0303
#define REG_CLIM_ECHO_HEADS        0x0304
#define REG_CLIM_ECHO_FF_WEIGHT    0x0305
#define REG_CLIM_OUTDOOR           0x0306   // °C*10
#define REG_CLIM_OUTDOOR_SRC       0x0307   // 0=нет, 1=датчик RP, 2=погода из HA
#define REG_CLIM_SOLAR_IDX         0x0308   // %*10 (0xFFFF = нет)
#define REG_CLIM_SOLAR_SRC_ACTUAL  0x0309   // 0=нет, 1=HA, 2=BH1750, 3=VEML7700, 4=аналоговый
#define REG_CLIM_LUX               0x030A   // люксы (до 65535)
#define REG_CLIM_LOSS_NOW          0x030B   // кВт*100 (0xFFFF = нет)
#define REG_CLIM_UA                0x030C   // Вт/К (0xFFFF = нет)
#define REG_CLIM_LOSS_24H          0x030D   // кВт*100, среднее за 24 ч
#define REG_CLIM_HEAT_24H          0x030E   // кВт·ч*10 на отопление за 24 ч
#define REG_CLIM_INDOOR_AVG        0x030F   // °C*10
#define REG_CLIM_LOSS_STATUS       0x0310   // 0=нет данных, 1=копим, 2=готово, 3=из памяти
#define REG_CLIM_LEARN_PROGRESS    0x0311   // %*10
#define REG_CLIM_ZONE_SLOPE        0x0312   // 7 шт, °C/ч*100 (int16)
#define REG_CLIM_ZONE_PRED         0x0319   // 7 шт, °C*10
#define REG_CLIM_ZONE_FF           0x0320   // 7 шт, %*10
#define REG_CLIM_ZONE_SUN          0x0327   // 7 шт, °C/ч*100 (int16)
#define REG_CLIM_ZONE_LEARN        0x032E   // 7 шт, % обучения (0..100)
#define REG_CLIM_COUNT             0x35     // 53 регистра
// v6.2: необязательный блок статуса ограничителя ГВС
#define REG_CLIM2_BASE             0x0340
#define REG_CLIM2_MAGIC            0x0340   // 0xC11B
#define REG_CLIM2_ECHO_DHW_LIMIT   0x0341   // эхо настройки 0/1
#define REG_CLIM2_DHW_STATE        0x0342   // 0=выкл, 1=норма, 2=дому не хватает тепла, 3=уступаем отоплению
#define REG_CLIM2_DHW_SHARE        0x0343   // доля времени ГВС за ~час, %*10
#define REG_CLIM2_DHW_YIELDS       0x0344   // сколько раз уступали с момента старта
#define REG_CLIM2_ALERTS           0x0345   // v6.5 (отдельная транзакция, 5 регистров): 0x0345 биты тревог, 0x0346 доверие к прогнозу %,
                                            // 0x0347 общая мощность отопления %*10, 0x0348 сдвиг Teff °C*10 (знаковый), 0x0349 число сравнений
#define REG_CLIM2_EXT_COUNT        5
#define REG_CLIM2_COUNT            5
// v6.3: статус стерилизации
#define REG_CLIM3_BASE             0x0360
#define REG_CLIM3_MAGIC            0x0360   // 0xC11C
#define REG_CLIM3_ECHO_ENABLE      0x0361
#define REG_CLIM3_ECHO_DOW         0x0362
#define REG_CLIM3_ECHO_MINUTE      0x0363
#define REG_CLIM3_PHASE            0x0364   // 0=нет, 1=нагрев до 65, 2=выдержка
#define REG_CLIM3_LAST_RESULT      0x0365   // 0=не было, 1=ок, 2=не удалась, 3=отменена
#define REG_CLIM3_DAYS_SINCE       0x0366   // дней с последней успешной (0xFFFF = не было)
#define REG_CLIM3_HOLD_MIN         0x0367   // сколько минут выдержки уже набрано
#define REG_CLIM3_COUNT            8
#define CLIM3_MAGIC_VALUE          0xC11C
#define CLIM2_MAGIC_VALUE          0xC11B
#define CLIM_MAGIC_VALUE           0xC11A

#define TEMP_NAN_CODE   0x7FFF

// Optional monoblock DS18B20 diagnostics, separate from the control frame.
#define REG_SENSOR_HEALTH_CAP  0x0750
#define SENSOR_HEALTH_MAGIC    0xD501
#define REG_SENSOR_HEALTH_BASE 0x0760
#define SENSOR_HEALTH_WORDS    6

class HaLink {
public:
  explicit HaLink(HeatingBus& modbus);
  bool pullSetpoints(SystemState& state);
  bool pushStatus(const SystemState& state, const SensorHub& sensors);
  void pushSensorHealth(const SensorHub& sensors, uint32_t now);
  // НОВОЕ: редкий блок про датчики. Его сбой НЕ влияет на _failCount /
  // флаг связи с ESP (необязательный канал).
  bool pushSensors(const SystemState& state);
  // v6: климатический блок. Оба метода НЕ влияют на флаг связи с ESP
  // (необязательный канал - с ESP на старой прошивке просто не работают).
  bool pullClimate(SystemState& state);
  bool pushClimate(const SystemState& state);
  bool pullClimate2(SystemState& state);
  void response(SystemState& state, uint32_t now);
  void tick(SystemState& state, unsigned long nowMs);   // v6.7: часы RP + устаревание входов из HA
  bool pushClimate2(const SystemState& state);
  bool pullSterilize(SystemState& state);
  bool pushSterilize(const SystemState& state);
  bool isLinkHealthy() const { return _failCount < MODBUS_RETRY_COUNT; }
  unsigned long lastOkMs() const { return _lastOkMs; }   // v6.9: когда ESP последний раз ответил
private:
  HeatingBus& _modbus;
  uint32_t _probeMs = 0;
  uint32_t _healthSentMs = 0;
  bool _healthSupported = false;
  bool _a1 = false;
  uint8_t _ventAddr = 0;
  unsigned long _lastOkMs = 0;
  uint16_t _failCount = 0;
  static int16_t tempToReg(float t);
  static float   regToTemp(int16_t r);
};
