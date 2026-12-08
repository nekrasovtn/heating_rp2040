#pragma once
#include <Arduino.h>

// =======================================================================
//  ОБЩАЯ КОНФИГУРАЦИЯ СИСТЕМЫ ОТОПЛЕНИЯ / БОЙЛЕРА КОСВЕННОГО НАГРЕВА
// =======================================================================

// ---------- RS485 / MODBUS ----------
#define RS485_TX            4     // модульная: как на плате логики рабочего примера (Serial2: TX GP4, RX GP5)
#define RS485_RX            5
#define MODBUS_BAUD         9600
#define IO_BOARD_ADDR       0x01
#define ESP32_HA_ADDR       0x10
#define ESP32_TUYA_ADDR     0x11

// Периоды опроса/обмена (ускорено: 2000->1000 для HA, retry 3->2)
// ВАЖНО: блок обмена с ESP вырос до 70 статусных + 31 уставочных регистров
// (см. ha_link.h) - на 9600 бод одна транзакция pull+push занимает ~230мс.
// HA_LINK_PERIOD_MS увеличен со 100 до 300, чтобы между транзакциями была
// реальная пауза (иначе обмен идёт практически без пауз и может душить
// как саму RS485-шину, так и Wi-Fi ESP - UART на приёме отключает
// прерывания). Если после этого нестабильность останется - следующий шаг:
// поднять MODBUS_BAUD (потребует синхронной правки uart.baud_rate в yaml).
#define IO_POLL_PERIOD_MS       50
#define HA_LINK_PERIOD_MS       300
#define SENSOR_READ_PERIOD_MS   400
#define MODBUS_RETRY_COUNT      2

// ---------- МОДУЛЬНАЯ СИСТЕМА ----------
// Датчики DS18B20 стоят не на этой плате, а на модуле(ях) температур.
#define TEMPS_MODULE_ADDR   144     // адрес основного модуля температур (меняется из HA, «Адреса и выводы»)
#define TEMPS_MODULES_MAX   4       // сколько модулей температур можно подключить (адреса - таблица модулей)
#define MODULAR_SYSTEM      1
// Плата реле модульной системы (как в рабочем примере): адрес 1, выходы - катушки (coil 0 = выход 1).
// Заводская карта выходов: зоны 1-6 -> выходы 1-6, насос смесителя (тёплый пол) -> 7,
// клапан бойлера (однопроводной) -> 8, рециркуляция -> 9; зона 7, насос бойлера и
// «запрос тепла» на реле не подключены (котёл - через модуль OpenTherm). Меняется из приложения.
//                       Z1 Z2 Z3 Z4 Z5 Z6 Z7 пол бойл рец запр кл+ кл-
#define OUT_DEFAULT_MAP  {1, 2, 3, 4, 5, 6, 0, 7,  0,   9,  0,   8,  0}
#define OUT_DEFAULT_PROTO 1     // катушки
// Комнатные термостаты (входы платы реле, как «Запрос нагрева» в примере: DI 0..5 = входы 1..6).
// Зона 5 (Саша) - по датчику, без термостата.
//                         Z1 Z2 Z3 Z4 Z5 Z6 Z7
#define OUT_DEFAULT_INPUTS {1, 2, 3, 4, 0, 6, 0}
#define OUT_DEFAULT_VALVE 1     // однопроводной клапан
#define OPENTHERM_ADDR    56    // модуль OpenTherm (как в рабочем примере)
// v7.2: котёл и учёт энергии по умолчанию (меняется из приложения, см. boiler_cfg.h):
// газовый Mizudo M20TH через модуль OpenTherm - 6,8…20 кВт, учёт по OpenTherm
#define BOILER_DEFAULT_FUEL    1      // 0 электро, 1 газ
#define BOILER_DEFAULT_CTRL    1      // 0 реле «запрос тепла», 1 модуль OpenTherm
#define BOILER_DEFAULT_METHOD  1      // 0 косвенный, 1 OpenTherm
#define BOILER_DEFAULT_PMIN10  68     // кВт ×10
#define BOILER_DEFAULT_PMAX10  200
#define BOILER_DEFAULT_LOAD    50     // % - средняя загрузка для косвенного учёта
#define SCREEN_ADDR       66    // экран схемы (как в рабочем примере): логика пишет ему данные и берёт уставки
// Настройки по умолчанию - как в рабочем примере (применяются при первом запуске, дальше - из HA/экрана)
#define DEFAULT_BOILER_SETPOINT    50.0f   // уставка бойлера ГВС
#define DEFAULT_BOILER_HYSTERESIS  10.0f   // в примере 15 °C; у нас максимум 10
#define DEFAULT_RECIRC_MODE        2       // импульсный: включать на DEFAULT_RECIRC_ON_SEC каждые DEFAULT_RECIRC_PERIOD
#define DEFAULT_RECIRC_ON_SEC      300     // 5 минут, как в примере
#define DEFAULT_RECIRC_PERIOD      30
#define DEFAULT_ZONE5_SETPOINT     22.0f   // уставка пола комнаты Саши

// ---------- КАРТА ВЫХОДОВ ПЛАТЫ ГАЛЬВАНОРАЗВЯЗКИ ----------
#define CH_ZONE_1            1
#define CH_ZONE_2            2
#define CH_ZONE_3            3
#define CH_ZONE_4            4
#define CH_ZONE_5            5
#define CH_ZONE_6            6
#define CH_ZONE_7            7
#define CH_PUMP_FLOOR        8
#define CH_PUMP_BOILER       9
#define CH_PUMP_RECIRC       10
#define CH_BOILER_DEMAND     11
#define CH_VALVE3W_OPEN      12
#define CH_VALVE3W_CLOSE     13

#define ZONE_COUNT           7

// ---------- РЕЖИМЫ РЕГУЛИРОВАНИЯ ЗОНЫ ----------
enum ZoneMode : uint8_t {
  ZONE_MODE_AIR = 0,
  ZONE_MODE_FLOOR = 1,
  ZONE_MODE_COMBO = 2
};
// v6.8: бит "зона неактивна" в регистре режима зоны (выключена, нигде не учитывается)
#define ZONE_INACTIVE_BIT 0x10
#define ZONE_MODE_MASK    0x0F

struct ZoneConfig {
  const char* name;
  uint8_t     relayChannel;
  ZoneMode    mode;
  int8_t      airSensorIdx;
  int8_t      floorSensorIdx;
  float       floorSafetyMax;
  uint16_t    pidWindowSec;
};

// МОДУЛЬНАЯ СИСТЕМА - зоны как в рабочем примере (порядок = выходы платы реле 1..6).
// Все зоны - тёплый пол. Зона 5 (комната Саши) регулируется по датчику пола; зоны
// 1-4 и 6 - по комнатным термостатам (входы платы 1-4 и 6, см. OUT_DEFAULT_INPUTS).
// Зона 7 в примере отсутствует - выключена (ZONE7_INACTIVE). Названия меняются в приложении.
// v7.6: у каждой зоны есть место и для датчика воздуха (новые слоты 13..18), пока не назначен - как раньше
static const ZoneConfig ZONES[ZONE_COUNT] = {
  { "Кухня ",          CH_ZONE_1, ZONE_MODE_FLOOR, 13,  0, 32.0f, 1800 },
  { "Зал ",            CH_ZONE_2, ZONE_MODE_FLOOR, 14,  1, 32.0f, 1800 },
  { "Гостевая ",       CH_ZONE_3, ZONE_MODE_FLOOR, 15,  2, 32.0f, 1800 },
  { "Комната Тихона ", CH_ZONE_4, ZONE_MODE_FLOOR, 16,  3, 32.0f, 1800 },
  { "Комната Саши ",   CH_ZONE_5, ZONE_MODE_FLOOR, 17,  5, 32.0f, 1800 },
  { "Коридор ",        CH_ZONE_6, ZONE_MODE_FLOOR, 18,  6, 32.0f, 1800 },
  { "Зона 7 ",         CH_ZONE_7, ZONE_MODE_FLOOR,  7,  8, 32.0f, 1800 },
};
#define ZONE7_INACTIVE   1

#define BOILER_SENSOR_IDX    9
#define SUPPLY_SENSOR_IDX    10
#define RETURN_SENSOR_IDX    11
#define OUTDOOR_SENSOR_IDX   12     // v6: уличный датчик - постоянный слот №12 (назначается из HA, как все остальные)

// ---------- ПИД зон: значения по умолчанию ----------
// ВАЖНО (НОВОЕ): это больше не единственный источник истины. Реальные
// рабочие значения живут в SystemState (state.pidKp/Ki/Kd/pidMinDutyPct)
// и хранятся на RP2040 в EEPROM (см. settings_store.h) - точно так же,
// как уставки зон, режим бойлера и т.д. Эти #define используются только
// как стартовые значения полей SystemState и как "самый первый" дефолт,
// если EEPROM ещё пуста/повреждена (первая прошивка контроллера).
#define ZONE_PID_KP_DEFAULT          10.0f
#define ZONE_PID_KI_DEFAULT          0.010f
#define ZONE_PID_KD_DEFAULT          0.0f
#define ZONE_MIN_DUTY_PCT_DEFAULT    10.0f

// ---------- Комбинированный режим зоны (AIR+FLOOR) ----------
// Управляющая температура = KAIR*air + KFLOOR*floor.
// Воздух даёт комфорт по ощущениям, пол — быструю реакцию и защиту
// от "перетопа" стяжки. Сумма весов должна быть равна 1.0.
#ifndef ZONE_MIN_SWITCH_SEC
#define ZONE_MIN_SWITCH_SEC      60      // мин. время между переключениями реле зоны
#endif
#ifndef ZONE_PID_INPUT_TAU_SEC
#define ZONE_PID_INPUT_TAU_SEC   60.0f   // постоянная сглаживания входа ПИД
#endif
#define ZONE_COMBO_AIR_WEIGHT    0.6f
#define ZONE_COMBO_FLOOR_WEIGHT  0.4f

// ---------- Бойлер: общие анти-короткоцикловые таймеры ----------
#define BOILER_MIN_ON_SEC    300
#define BOILER_MIN_OFF_SEC   180

// ---------- Бойлер: режимы ----------
#define BOILER_MODE_NORMAL      0
#define BOILER_MODE_STERILIZE   1
#define BOILER_MODE_ECO         2

#define BOILER_STERILIZE_TEMP_C   65.0f
#define BOILER_ECO_TEMP_C         45.0f
#define BOILER_ECO_HYSTERESIS_C   10.0f

// Еженедельная стерилизация (защита от легионеллы)
#define BOILER_WEEKLY_STERILIZE_INTERVAL_MS  (7UL * 24UL * 3600UL * 1000UL)
#define BOILER_STERILIZE_HOLD_MIN            60     // сколько минут (суммарно) держать >= BOILER_STERILIZE_MIN_HOLD_C
#define BOILER_STERILIZE_MIN_HOLD_C          60.0f  // температура, при которой идёт отсчёт выдержки
#define STERIL_START_WINDOW_MIN              180    // v6.8.1: автозапуск только в течение 3 ч после заданного времени
#define STERIL_BOOT_GRACE_MS                 600000UL // v6.8.1: и не раньше 10 мин после включения RP
#define BOILER_STERILIZE_TIMEOUT_MIN         300    // не уложились за это время - стерилизация считается неудачной
// v6.3: результаты и фазы
#define STERIL_IDLE 0
#define STERIL_HEATING 1
#define STERIL_HOLDING 2
#define STERIL_RES_NEVER 0
#define STERIL_RES_OK 1
#define STERIL_RES_FAILED 2
#define STERIL_RES_CANCELLED 3

// ---------- Насосы ----------
#define FLOOR_PUMP_OFF_DELAY_SEC     120
#define BOILER_PUMP_OFF_DELAY_SEC    120   // НОВОЕ: добег насоса бойлера после снятия boilerHeating
#define BOILER_PRIORITY_RELEASE_SEC  60

// ---------- Трёхходовой клапан ----------
#define VALVE3W_TRAVEL_TIME_MS   3000
#define VALVE3W_OVERRUN_MS       3000
// НОВОЕ: клапан держит позицию ГВС ещё столько же, сколько длится
// cooldown приоритета (синхронно с насосом бойлера/floor pump) - иначе
// клапан уезжает обратно на отопление раньше, чем насос долил остаточное
// тепло бойлера.
// УСТАРЕЛО, БОЛЬШЕ НЕ ИСПОЛЬЗУЕТСЯ: раньше клапан ждал этот фиксированный
// таймер перед переключением. Теперь (см. Valve3Way::update() в
// control.cpp) он ждёт РЕАЛЬНОГО выключения нужного насоса
// (pumpFloorOn/pumpBoilerOn), а не фиксированное время - это точнее и
// не зависит от того, насколько быстро остывает конкретный теплообменник.
// Определение оставлено только чтобы не ломать компиляцию, если где-то
// ещё встречается ссылка.
#define VALVE3W_PRIORITY_RELEASE_SEC   BOILER_PRIORITY_RELEASE_SEC

// ---------- Рециркуляция ГВС ----------
#define RECIRC_MODE_OFF          0
#define RECIRC_MODE_SCHEDULE     1
#define RECIRC_MODE_PULSE        2
#define RECIRC_MODE_BOTH         3
#define RECIRC_MODE_ALWAYS       4

// ---------- Сухой контакт котла ----------
#define BOILER_DEMAND_MIN_CYCLE_SEC  1

// ---------- Сценарии системы ----------
enum SystemMode : uint8_t {
  SYS_MODE_HOME     = 0,
  SYS_MODE_AWAY     = 1,
  SYS_MODE_VACATION = 2,
  SYS_MODE_SUMMER   = 3
};
#define AWAY_SETBACK_C       3.0f
#define VACATION_SETBACK_C   6.0f

// ---------- Диагностика ----------
#define ZONE_FAULT_CHECK_WINDOW_SEC     4500
#define ZONE_FAULT_DROP_C               2.0f
#define PUMP_FLOW_CHECK_DELAY_SEC       60
#define PUMP_FLOW_TOLERANCE_C           1.0f
#define MODBUS_COMM_FAULT_TIMEOUT_MS    5000

// ---------- Биты флагов неисправностей ----------
#define FAULT_BIT_IO_BOARD_COMM        (1u << 0)
#define FAULT_BIT_ESP_COMM             (1u << 1)
#define FAULT_BIT_BOILER_SENSOR        (1u << 2)
#define FAULT_BIT_SUPPLY_RETURN_SENSOR (1u << 3)
#define FAULT_BIT_PUMP_FLOOR           (1u << 4)
#define FAULT_BIT_PUMP_BOILER          (1u << 5)
#define FAULT_BIT_ZONE_BASE            (1u << 8)

// ---------- Хранение настроек (НОВОЕ) ----------
// Все настройки (уставки, режимы, ПИД и т.д.) хранятся ТОЛЬКО здесь, на
// RP2040, во встроенной EEPROM. ESP8266-мост ничего не хранит между
// своими перезагрузками - см. settings_store.h и ha_link.h.
// НОВОЕ: полный сектор флеша (стандартный размер EEPROM-эмуляции на
// RP2040) вместо произвольных 256 байт - некоторые реализации хуже
// работают с нестандартно маленьким размером.
#define SETTINGS_EEPROM_SIZE        4096
#define SETTINGS_SAVE_DEBOUNCE_MS   5000UL   // ждать 5с тишины перед записью во флеш

// ---------- Косвенный счётчик электроэнергии (НОВОЕ) ----------
// Физического счётчика нет. Потребление считается ПО ВРЕМЕНИ, пока
// реально держится запрос тепла (state.boilerDemandOn - см. control.cpp,
// это и есть сигнал "источник тепла сейчас должен греть"), умноженному
// на вручную выбранную мощность котла. Это ОЦЕНКА, не точное измерение -
// не учитывает пусковые токи, реальный cos φ, КПД и т.п.
// Разделение "отопление / ГВС" делается по позиции трёхходового клапана
// в момент, когда запрос тепла активен (valve3wPosition: 0=отопление,
// 1=ГВС) - см. energy_meter.cpp.
static const float BOILER_POWER_LEVELS_KW[3] = { 3.0f, 6.0f, 9.0f };
// Счётчики копятся отдельным файлом на LittleFS (energy_meter.*), НЕ
// через тот же дебаунс, что обычные настройки (settings_store) - там
// логика "сохранить после тишины", а энергия копится непрерывно, пока
// греет котёл, и "тишины" может не быть часами. Вместо этого - обычный
// периодический таймер записи.
#define ENERGY_SAVE_INTERVAL_MS      300000UL // не чаще раза в 5 минут - беречь флеш

// ---------- Обнаружение/назначение датчиков из HA (НОВОЕ) ----------
// Как часто RP2040 отправляет на ESP блок со списком найденных новых
// датчиков и таблицей "слот -> адрес" (отдельная от основного обмена
// транзакция ~80 регистров, поэтому редкая; сразу после команды из HA
// уходит вне очереди).
#define SENSOR_PUSH_PERIOD_MS        5000UL

// =======================================================================
//  v6: КЛИМАТ - уличная температура, солнце, упреждающее управление,
//  самообучение, теплопотери дома (см. climate.h/.cpp)
// =======================================================================

// ---------- Вход освещённости (солнца): куда подключать ----------
// I2C0: GP4 = SDA, GP5 = SCL (+3.3V, GND). Поддерживаются датчики
// BH1750 (GY-302, адрес 0x23/0x5C) и VEML7700 (адрес 0x10) - определяются
// автоматически, когда в HA выбран источник "Локальный датчик (I2C)".
#define SOLAR_I2C_SDA              4
#define SOLAR_I2C_SCL              5
// Аналоговый вход (любой датчик/делитель с выходом 0..3.3 В): GP26 (ADC0).
#define SOLAR_ADC_PIN              26
// Освещённость, которую считаем "100% солнца" (люкс). Масштаб не критичен -
// обучение само подстраивает коэффициенты; важна только монотонность.
#define SOLAR_LUX_FULL_SCALE       40000.0f
#define SOLAR_FILTER_TAU_SEC       120.0f      // сглаживание индекса солнца
#define SOLAR_I2C_READ_PERIOD_MS   2000UL
#define SOLAR_I2C_RESCAN_MS        30000UL     // как часто искать датчик, пока он не найден

// ---------- Уличная температура ----------
#define OUTDOOR_FILTER_TAU_SEC     120.0f      // сглаживание (датчик на солнце/ветру прыгает)
#define OUTDOOR_JUMP_REJECT_C      6.0f        // скачок больше - считаем выбросом (до 5 раз подряд)
#define OUTDOOR_SENSOR_LOST_MS     600000UL    // 10 мин без датчика -> берём температуру из HA

// ---------- Упреждающее ПИД ----------
#define CLIMATE_MODE_OFF           0           // как в v5: чистый ПИД
#define CLIMATE_MODE_PREDICT       1           // + упреждение по скорости роста температуры
#define CLIMATE_MODE_FULL          2           // + обучение (солнце/внутренние тепловыделения/погода)
#define CLIMATE_LOOKAHEAD_DEFAULT_MIN  60
#define CLIMATE_LOOKAHEAD_MAX_MIN      180
#define CLIMATE_MAX_PRED_RISE_C    0.4f        // v7.0: упреждение не прибавляет больше этого (было 3.0 - недогрев)
#define CLIMATE_MAX_SLOPE_C_PER_H  3.0f
#define CLIMATE_TAPER_BAND_C       0.3f        // мягкий потолок: выход гаснет в ноль на этом участке выше уставки (по прогнозу)
#define CLIMATE_SLOPE_SAMPLES      16          // кольцо: 1 отсчёт в минуту
#define CLIMATE_SLOPE_MIN_SAMPLES  10

// ---------- Обучение ----------
#define CLIMATE_FREE_RUN_SETTLE_MS (40UL * 60UL * 1000UL)  // сколько ждать после последнего нагрева (инерция пола)
#define CLIMATE_LEARN_TICK_MS      (5UL * 60UL * 1000UL)   // шаг обучения
#define CLIMATE_LEARN_RATE         0.12f
#define CLIMATE_LEARN_K_MAX        4.0f        // макс. прирост °C/ч при 100% солнца
#define CLIMATE_LEARN_B_ABS_MAX    1.5f        // макс. |фон| °C/ч
#define CLIMATE_LEARN_MIN_N_SUN    10          // с такого числа отсчётов с солнцем доверяем модели на 100%
#define CLIMATE_BASE_BINS          8
#define CLIMATE_BASE_MIN_N         6           // минимум отсчётов в корзине, чтобы её использовать
#define CLIMATE_BASE_FULL_N        24
#define CLIMATE_BASE_ALPHA         0.10f
#ifndef CLIMATE_STEADY_BAND_C
#define CLIMATE_STEADY_BAND_C      0.35f       // при каком отклонении от уставки режим считается установившимся (для обучения)
#endif
#define CLIMATE_FF_DEFAULT_PCT     80          // вес "базовой скважности по погоде"
// ---------- v6.1: ГВС отнимает время у отопления ----------
// 0 = как v6, 1 = только заморозка интеграла ПИД на время ГВС,
// 2 = заморозка + компенсация доли времени без отопления (скважность /= доступность)
#ifndef DHW_COMP_MODE
#define DHW_COMP_MODE              2
#endif
#define DHW_AVAIL_TAU_SEC          3600.0f     // сглаживание "доли времени, когда отопление доступно"
#define DHW_AVAIL_MIN              0.5f        // компенсация не больше x2
// ---------- v6.2: ограничитель ГВС (бойлер уступает отоплению, только если оно не успевает) ----------
// Значения подобраны по симуляции; любой можно переопределить через -D при сборке.
#ifndef DHW_MAX_CONT_MIN
#define DHW_MAX_CONT_MIN           20      // сколько минут подряд бойлер греет, прежде чем уступить (если дому не хватает тепла)
#endif
#ifndef DHW_YIELD_MIN
#define DHW_YIELD_MIN              25      // на сколько минут бойлер уступает контур отоплению
#endif
#ifndef DHW_STARVE_ON_C
#define DHW_STARVE_ON_C            0.5f    // дому "не хватает": худшая зона холоднее уставки на столько
#endif
#define DHW_STARVE_OFF_C           0.25f   // перестаёт "не хватать", когда недобор меньше этого
#ifndef DHW_STARVE_CONFIRM_MIN
#define DHW_STARVE_CONFIRM_MIN     10      // недобор должен держаться столько минут
#endif
#ifndef DHW_MIN_TEMP_C
#define DHW_MIN_TEMP_C             45.0f   // ниже этой температуры воды бойлер не прерываем НИКОГДА
#endif
#ifndef DHW_MIN_SHARE_FOR_YIELD
#define DHW_MIN_SHARE_FOR_YIELD    0.35f   // уступаем, только если ГВС заняло >=35% времени за последний час (обычный режим - ~25%)
#endif
#define DHW_RECOVER_SLOPE_C_PER_H  0.15f   // если худшая зона уже греется быстрее - дом сам догоняет, не уступаем
#define CLIMATE_SAVE_INTERVAL_MS   (3UL * 3600UL * 1000UL) // таблицы во флеш - не чаще раза в 3 часа
#define CLIMATE_CFG_DEBOUNCE_MS    5000UL
#define CLIMATE_MIN_SAVE_GAP_MS    60000UL     // жёсткий предел частоты записи

// ---------- Обмен климатического блока с ESP ----------
#define CLIMATE_SYNC_PERIOD_MS     2000UL

// ---------- Теплопотери дома ----------
// Оценка: потери = (электроэнергия на отопление - накопление тепла в доме) /
// время; UA = потери / (T_внутри - T_улицы). Накопление считается через
// условную теплоёмкость дома (кВт·ч на 1 °C). Это ОЦЕНКА: свободные
// тепловыделения (солнце, люди, техника) уменьшают потребление котла и
// занижают результат.
#define HOUSE_THERMAL_MASS_KWH_PER_K   8.0f
#define HOUSE_LOSS_BUCKET_SEC          3600UL
#define HOUSE_LOSS_BUCKETS             24
#define HOUSE_LOSS_MIN_BUCKETS         12
#define HOUSE_LOSS_MIN_DELTA_T         4.0f
#define HOUSE_LOSS_UA_ALPHA            0.25f

// v6.4: кооперативная уступка ГВС. Когда ограничитель ГВС требует уступить отоплению
// (dhwYield), но ни одна зона сейчас не греет, котёл может греть бойлер "в окнах"
// между включениями зон и возвращается на отопление ДО следующего включения зоны.
#ifndef DHW_COOP_MODE
#define DHW_COOP_MODE              1      // 0 = жёсткая уступка как в v6.2, 1 = греть бойлер в паузах
#endif
#ifndef DHW_COOP_MIN_GAP_SEC
#define DHW_COOP_MIN_GAP_SEC       660    // начинать нагрев ГВС только если пауза в отоплении не короче
#endif
#ifndef DHW_COOP_STOP_LEAD_SEC
#define DHW_COOP_STOP_LEAD_SEC     150    // снять нагрев ГВС за это время до включения зоны (на выбег насоса и ход клапана)
#endif
#ifndef ZONE_PWM_ALIGN
#define ZONE_PWM_ALIGN             1      // 1 = окна ШИМ всех зон выровнены (общая пауза для ГВС), 0 = как раньше (у каждой зоны свой старт окна)
#endif

// v6.5: упреждение по прогнозу погоды. HA присылает ожидаемое ИЗМЕНЕНИЕ уличной температуры
// через ~2-5 ч (прогноз минус прогноз "сейчас", чтобы убрать расхождение с вашим датчиком).
// Базовая скважность по погоде считается для температуры "сейчас + вес * изменение".
#ifndef CLIMATE_FORECAST_WEIGHT
#define CLIMATE_FORECAST_WEIGHT     0.5f    // 0 = игнорировать прогноз
#endif
#ifndef CLIMATE_FORECAST_MAX_DELTA_C
#define CLIMATE_FORECAST_MAX_DELTA_C 8.0f   // ограничение учитываемого изменения, °C
#endif
// v6.5: тревоги (уходят в HA битами REG_CLIM2_ALERTS, уведомления шлёт HA)
#ifndef ALERT_BOILER_COLD_C
#define ALERT_BOILER_COLD_C         40.0f   // бойлер холоднее - "нет горячей воды"
#endif
#ifndef ALERT_BOILER_COLD_ON_MIN
#define ALERT_BOILER_COLD_ON_MIN    30      // ... если так дольше стольки минут
#endif
#ifndef ALERT_BOILER_OK_C
#define ALERT_BOILER_OK_C           45.0f   // тревога снимается, когда теплее
#endif
#ifndef ALERT_BOILER_OK_MIN
#define ALERT_BOILER_OK_MIN         5
#endif
#ifndef ALERT_HOUSE_COLD_C
#define ALERT_HOUSE_COLD_C          2.0f    // дом холоднее уставки на столько - "не прогревается"
#endif
#ifndef ALERT_HOUSE_ON_MIN
#define ALERT_HOUSE_ON_MIN          120
#endif
#ifndef ALERT_HOUSE_OK_C
#define ALERT_HOUSE_OK_C            1.0f
#endif
#ifndef ALERT_HOUSE_OK_MIN
#define ALERT_HOUSE_OK_MIN          10
#endif

// v6.5: ветер. Поправка к "эффективной" уличной температуре: -коэф * (ветер - обычный ветер) [°C на м/с].
// Коэффициент задаётся из HA (0 = ветер не учитывается). "Обычный" ветер - медленное среднее на RP,
// потому что обученные таблицы уже содержат среднюю погоду.
#ifndef CLIMATE_WIND_COEF_DEFAULT
#define CLIMATE_WIND_COEF_DEFAULT   0.3f
#endif
#ifndef CLIMATE_WIND_REF_TAU_H
#define CLIMATE_WIND_REF_TAU_H      48.0f
#endif
#ifndef CLIMATE_WIND_MAX_DEV_MS
#define CLIMATE_WIND_MAX_DEV_MS     8.0f
#endif
#ifndef CLIMATE_TEFF_MAX_SHIFT_C
#define CLIMATE_TEFF_MAX_SHIFT_C    10.0f
#endif
// v6.5: обучение доверия к прогнозу: сравниваем ожидаемое изменение с фактическим через ~3.5 ч
#ifndef FC_LEARN_SAMPLE_MIN
#define FC_LEARN_SAMPLE_MIN         30
#endif
#ifndef FC_LEARN_HORIZON_MIN
#define FC_LEARN_HORIZON_MIN        210
#endif
#ifndef FC_LEARN_MIN_PRED_C
#define FC_LEARN_MIN_PRED_C         0.5f
#endif
#ifndef FC_LEARN_FORGET
#define FC_LEARN_FORGET             0.98f
#endif
#ifndef FC_LEARN_PRIOR_TRUST
#define FC_LEARN_PRIOR_TRUST        0.7f
#endif
#ifndef FC_LEARN_PRIOR_WEIGHT
#define FC_LEARN_PRIOR_WEIGHT       8.0f
#endif

// v6.6: версия прошивки (передаётся в HA) и обновление по воздуху через ESP
#define FW_VERSION_CODE 770     // модульная логика 7.7.0: данные для новых видов экрана схемы и термостатов, фазы сети
// v6.7: зона без датчиков повторяет среднюю мощность зон с датчиками (иначе с термоголовками она бы не грелась никогда)
#ifndef ZONE_NOSENSOR_FOLLOW
#define ZONE_NOSENSOR_FOLLOW        1
#endif
// v6.7: данные из HA (солнце, улица из HA, прогноз, ветер), не обновлявшиеся столько, считаются отсутствующими
#ifndef HA_INPUT_STALE_MS
#define HA_INPUT_STALE_MS           600000UL
#endif
#ifndef FW_OTA_STEP_MS
#define FW_OTA_STEP_MS              20      // не чаще одного шага передачи за столько мс
#endif
#ifndef FW_OTA_STALL_SEC
#define FW_OTA_STALL_SEC            90      // нет прогресса столько секунд - отмена
#endif
