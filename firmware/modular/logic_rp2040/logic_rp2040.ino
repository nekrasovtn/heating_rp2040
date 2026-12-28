#include <Arduino.h>
#include "heating_bus.h"
#include "fw_update.h"
#include "config.h"
#include "control.h"
#include "sensors.h"
#include "io_board.h"
#include "ha_link.h"
#include "settings_store.h"   // НОВОЕ: заменяет старый самодельный EepromData
#include "energy_meter.h"     // НОВОЕ: косвенный счётчик электроэнергии
#include "climate.h"
#include "sterilize.h"
#include "hw_config.h"
#include "small_display.h"      // v7.2/7.4: маленький экран на плате (OLED 128×32), как в модулях примера
#include "out_map.h"            // v7.1: карта выходов платы реле
#include "ot_link.h"            // модульная: котёл через модуль OpenTherm
#include "legacy_screen.h"      // модульная: экран схемы прежней прошивки (адрес 66)
#include "boiler_cfg.h"         // v7.2: котёл (OpenTherm/реле) и учёт энергии (газ)
#include "modules.h"            // v7.3: таблица модулей на шине (версии прошивок)
#include "thermostats.h"        // v7.4: термостаты комнат (адреса 80..86)

heating::PicoUart rs485;
HeatingBus modbus(rs485);
FwUpdate fwUpdate(modbus);   // v6.6: обновление по воздуху
IoBoard   ioBoard(modbus);
OtLink    otLink(modbus);      // модульная: котёл через модуль OpenTherm
LegacyScreen screen(modbus);   // модульная: экран схемы
Thermostats thermos(modbus);   // v7.4: термостаты комнат
uint16_t  sugSeq = 0;          // счётчик изменений с экрана для шлюза
HaLink    haLink(modbus);
SensorHub sensors;
SmallDisplay smallDisplay;     // маленький экран на плате

SystemState state;
ZoneController zoneCtrl[ZONE_COUNT];
SystemModeController sysModeCtrl;
BoilerController boilerCtrl;
Valve3Way valve3w;
PumpController pumpCtrl;
RecircScheduler recircSched;
BoilerDemandController boilerDemandCtrl;
Diagnostics diagnostics;
SettingsStore settingsStore;   // НОВОЕ
EnergyMeter energyMeter;       // НОВОЕ
ClimateManager climate;        // v6
SterilizationController sterilCtrl;   // v6.3

unsigned long lastIoApply = 0;
unsigned long lastHaSync = 0;
unsigned long lastSensorReq = 0;
unsigned long lastControlMs = 0;
unsigned long lastClimSync = 0;   // v6: обмен климатическим блоком с ESP
unsigned long lastSensPush = 0;    // НОВОЕ: когда последний раз отправляли блок датчиков в HA
unsigned long bootMs = 0;
bool sensorsPending = false;

// ВЕСЬ старый блок EEPROM_SIZE / EEPROM_MAGIC / EepromData / saveToEeprom() /
// loadFromEeprom() УДАЛЁН - теперь этим занимается SettingsStore
// (settings_store.h/.cpp): CRC, версия структуры, дебаунс записи во флеш
// (не чаще раза в SETTINGS_SAVE_DEBOUNCE_MS после последнего реального
// изменения настройки - см. config.h), плюс поля ПИД (pidKp/Ki/Kd/
// pidMinDutyPct), которых в старой EepromData не было.

// v7.0: «память» интегралов ПИД зон (в % мощности) - переживает перезагрузки и обновления.
// Без неё после каждой перезагрузки RP зона часами набирала мощность заново и недогревала.
#include <LittleFS.h>
static const char* PID_FILE = "/pid.dat";
struct PidFile { uint32_t magic; float pct[ZONE_COUNT]; uint32_t sum; };
static uint32_t pidSum(const PidFile& f) { uint32_t s = f.magic; const uint8_t* p = (const uint8_t*)f.pct; for (size_t i = 0; i < sizeof(f.pct); i++) s = s * 31 + p[i]; return s; }
unsigned long lastPidSave = 0;
void loadPidMemory() {
  File fh = LittleFS.open(PID_FILE, "r");
  if (!fh) return;
  PidFile f{}; size_t n = fh.read((uint8_t*)&f, sizeof(f)); fh.close();
  if (n != sizeof(f) || f.magic != 0x50494431UL || f.sum != pidSum(f)) return;
  for (uint8_t i = 0; i < ZONE_COUNT; i++)
    if (isfinite(f.pct[i]) && fabsf(f.pct[i]) <= 100.0f) zoneCtrl[i].pid().setIntegralPct(f.pct[i], state.pidKi);
  Serial.println(F("[PID] интегралы зон восстановлены"));
}
void savePidMemory() {
  PidFile f{}; f.magic = 0x50494431UL;   // "PID1"
  for (uint8_t i = 0; i < ZONE_COUNT; i++) f.pct[i] = zoneCtrl[i].pid().integralPct(state.pidKi);
  f.sum = pidSum(f);
  File fh = LittleFS.open("/pid.tmp", "w");
  if (!fh) return;
  bool ok = fh.write((uint8_t*)&f, sizeof(f)) == sizeof(f); fh.close();
  if (ok) LittleFS.rename("/pid.tmp", PID_FILE);   // rename сам атомарно замещает файл
}

bool computeAnyTrustedZoneOpen() {
  for (uint8_t i = 0; i < ZONE_COUNT; i++) {
    if (!state.zoneValveOn[i]) continue;
    bool suspected = state.faultBits & (FAULT_BIT_ZONE_BASE << i);
    if (!suspected) return true;
  }
  return false;
}

// НОВОЕ: копирует данные обнаружения/привязки датчиков из SensorHub в
// state - оттуда их берёт HaLink::pushSensors().
void mirrorSensorInfo() {
  state.sensNewCount = sensors.newCount();
  for (uint8_t j = 0; j < SENSOR_MAX_NEW; j++) {
    if (j < state.sensNewCount) {
      memcpy(state.sensNewAddr[j], sensors.newAddress(j), 8);
      state.sensNewTemp[j] = sensors.newTemp(j);
    } else {
      memset(state.sensNewAddr[j], 0, 8);
      state.sensNewTemp[j] = NAN;
    }
  }
  for (uint8_t s = 0; s < SENSOR_COUNT; s++)
    memcpy(state.sensSlotAddr[s], sensors.slotAddress(s), 8);
  state.sensFoundTotal = sensors.foundTotal();
  state.sensCmdEchoSeq = sensors.lastCmdSeq();
  state.sensCmdResult  = sensors.lastCmdResult();
}

void setup() {
  Serial.begin(115200);
  HW.begin();                  // v6.9: адреса/выводы из /hw.dat (или заводские из config.h)
  rs485.begin(HW.v().txPin, HW.v().rxPin, MODBUS_BAUD);
  modbus.begin(MODBUS_BAUD, HW.espAddr(), HW.v().ioAddr);

  // Значения по умолчанию для режима зон (используются, если в EEPROM ещё
  // ничего не сохранено - первая прошивка/чистая память). Далее могут
  // быть перезаписаны settingsStore.begin() или настройками из HA.
  for (uint8_t i = 0; i < ZONE_COUNT; i++)
    state.zoneModeRequested[i] = ZONES[i].mode;
  // МОДУЛЬНАЯ: заводские настройки как в рабочем примере (если во flash сохранённых нет -
  // settingsStore.begin() их оставит; сохранённые - перекроют)
  state.boilerSetpoint      = DEFAULT_BOILER_SETPOINT;
  state.boilerHysteresis    = DEFAULT_BOILER_HYSTERESIS;
  state.recircMode          = DEFAULT_RECIRC_MODE;
  state.recircPulseOnSec    = DEFAULT_RECIRC_ON_SEC;
  state.recircPulsePeriodMin = DEFAULT_RECIRC_PERIOD;
  state.zoneSetpoint[4]     = DEFAULT_ZONE5_SETPOINT;
#if ZONE7_INACTIVE
  state.zoneModeRequested[6] |= ZONE_INACTIVE_BIT;
#endif

  // НОВОЕ: settingsStore сам вызывает EEPROM.begin() внутри себя - грузит
  // сохранённые настройки в state, либо (первая прошивка/битая EEPROM)
  // оставляет дефолты из control.h/выше.
  settingsStore.begin(state);
  screen.adoptFirst = !settingsStore.bootWasValid();   // модульная: первый запуск - настройки с экрана

  // НОВОЕ: грузит накопленные кВт·ч из своего отдельного файла - см.
  // energy_meter.h. Порядок относительно settingsStore.begin() не важен
  // (разные файлы, друг с другом не связаны).
  energyMeter.begin();
  OUT.begin();                 // v7.1: карта выходов (после монтирования LittleFS)
  BOILER.begin();              // v7.2: котёл и учёт энергии

  sensors.attach(&modbus);     // МОДУЛЬНАЯ: датчики - на модуле температур (шина RS-485)
  sensors.begin();
  // v6: климат (настройки -> state, обученные таблицы из /climate.dat).
  // После settingsStore.begin() (там монтируется LittleFS).
  climate.begin(state, millis());
  fwUpdate.begin();            // v6.6: убрать firmware.bin после обновления
  sterilCtrl.begin(state, millis());   // v6.3
  for (uint8_t i = 0; i < ZONE_COUNT; i++) zoneCtrl[i].begin(ZONES[i]);
  loadPidMemory();             // v7.0
  sysModeCtrl.begin();
  boilerCtrl.begin();
  valve3w.begin();
  state.valve3wPosition = 2;   // "позиция неизвестна" до первого valve3w.update - насосы не стартуют
  pumpCtrl.begin();
  recircSched.begin();
  boilerDemandCtrl.begin();
  diagnostics.begin();

  for (uint8_t i = 0; i < ZONE_COUNT; i++)
    ioBoard.setOutput(ZONES[i].relayChannel, false);
  ioBoard.setOutput(CH_PUMP_FLOOR,    false);
  ioBoard.setOutput(CH_PUMP_BOILER,   false);
  ioBoard.setOutput(CH_PUMP_RECIRC,   false);
  ioBoard.setOutput(CH_BOILER_DEMAND, false);
  ioBoard.setOutput(CH_VALVE3W_OPEN,  false);
  ioBoard.setOutput(CH_VALVE3W_CLOSE, false);

  bootMs = millis();
  lastControlMs    = bootMs;
  sensors.requestConversion();
  lastSensorReq = bootMs;
}

// Local controls and relay commands run before each background exchange.
void syncGateway(unsigned long now) {
  static uint8_t slowStep = 0;
  static bool lastWasFast = false;
  const bool fastDue = now - lastHaSync >= HA_LINK_PERIOD_MS;
  const bool sensorsDue = state.sensForcePush || now - lastSensPush >= SENSOR_PUSH_PERIOD_MS;
  const bool slowDue = slowStep != 0 || now - lastClimSync >= CLIMATE_SYNC_PERIOD_MS;

  if (fastDue && (!lastWasFast || (!sensorsDue && !slowDue))) {
    bool okPull = haLink.pullSetpoints(state);
    bool okPush = haLink.pushStatus(state);
    if (!okPull || !okPush || !haLink.isLinkHealthy())
         state.faultBits |= FAULT_BIT_ESP_COMM;
    else state.faultBits &= ~FAULT_BIT_ESP_COMM;
    // НОВОЕ: команда назначения/освобождения датчика из HA (кнопки на ESP)
    if (state.sensCmdFresh) {
      state.sensCmdFresh = false;
      uint8_t r = sensors.handleCommand(state.sensCmdSeq, state.sensCmdAction,
                                        state.sensCmdSlot, state.sensCmdAddr, now);
      if (r != 0) {
        mirrorSensorInfo();
        state.sensForcePush = true;   // ответ в HA - сразу, не ждать таймера
      }
    }
    lastHaSync = millis();
    lastWasFast = true;
    return;
  }

  lastWasFast = false;
  if (sensorsDue) {
    haLink.pushSensors(state);
    lastSensPush = millis();
    state.sensForcePush = false;
    return;
  }
  if (!slowDue) return;

  switch (slowStep) {
    case 0:
      haLink.pullClimate(state);
      haLink.pushClimate(state);
      break;
    case 1:
      haLink.pullClimate2(state);
      haLink.pushClimate2(state);
      break;
    case 2:
      haLink.pullSterilize(state);
      haLink.pushSterilize(state);
      break;
    case 3:
      fwUpdate.poll(state, now);
      break;
    case 4: {
      const bool ioOk = HW.trial() ? ioBoard.probe() : true;
      const uint32_t lastOk = haLink.lastOkMs();
      const bool espOk = lastOk && now - lastOk < 10000UL;
      HW.poll(modbus, ioOk, espOk, now);
      break;
    }
    case 5:
      OUT.poll(modbus, HW.espAddr(), ioBoard);
      break;
    case 6:
      BOILER.poll(modbus, HW.espAddr(), otLink);  // v7.2: котёл и учёт энергии из HA, состояние котла в HA
      break;
    case 7: {   // v7.3: таблица модулей (модули температур, OpenTherm, экран, плата реле)
      uint8_t a[TEMPS_MODULES_MAX + 3 + ZONE_COUNT]; uint8_t n = 0;
      for (uint8_t i = 0; i < TEMPS_MODULES_MAX; i++) if (sensors.moduleAddr(i)) a[n++] = sensors.moduleAddr(i);
      if (BOILER.otEnabled()) a[n++] = OPENTHERM_ADDR;
      a[n++] = SCREEN_ADDR;
      a[n++] = HW.v().ioAddr;
      for (uint8_t z = 0; z < ZONE_COUNT && n < sizeof(a); z++) if (thermos.present(z)) a[n++] = THERMO_BASE_ADDR + 1 + z;
      MODULES.setAddrs(a, n);
      MODULES.poll(modbus, HW.espAddr(), fwUpdate.busy());
      break;
    }
    case 8:
      haLink.response(state, now);
      break;
  }
  if (++slowStep == 9) {
    slowStep = 0;
    lastClimSync = millis();
  }
}

void loop() {
  unsigned long now = millis();
  state.uptimeSec = (now - bootMs) / 1000UL;

  // 1. Датчики
  if (!sensorsPending && now - lastSensorReq >= SENSOR_READ_PERIOD_MS) {
    sensors.requestConversion();
    lastSensorReq = now;
    sensorsPending = true;
  }
  if (sensorsPending && sensors.conversionReady()) {
    sensors.readAll();
    sensorsPending = false;
    // НОВОЕ: один неблокирующий шаг поиска новых датчиков на шине (между
    // чтением и следующим запросом конвертации, чтобы не мешать ей).
    sensors.discoveryStep(now);
    mirrorSensorInfo();
  }

  // 2b2. v6.7: часы RP и устаревание данных из HA (до логики управления)
  // модульная: экран схемы - данные на экран, изменения настроек с экрана -> в HA
  {
    static unsigned long sugAt = 0;
    static bool sugActive = false;
    if (!sugActive && !sugSeq) sugSeq = (uint16_t)(micros() | 1);   // после перезагрузки номер не повторяет прежний
    static uint8_t sugId = 0; static int16_t sugVal = 0;
    if (!fwUpdate.busy() && screen.update(state, otLink, now)) { sugId = screen.pendingId; sugVal = screen.pendingVal; sugSeq++; sugAt = 0; sugActive = true; }
    if (!fwUpdate.busy() && thermos.update(state, otLink, now)) { sugId = thermos.pendingId; sugVal = thermos.pendingVal; sugSeq++; sugAt = 0; sugActive = true; }
    if (sugActive && now - sugAt >= 2000UL) {      // повторяем, пока шлюз не подтвердит (0x05FB = наш номер)
      sugAt = now;
      uint16_t ack = 0;
      if (modbus.readHoldingRegisters(HW.espAddr(), REG_SUG_BASE + 3, &ack, 1) == 0 && ack == sugSeq) sugActive = false;
      else {
        uint16_t m[3] = {sugSeq, sugId, (uint16_t)sugVal};
        modbus.writeMultipleHoldingRegisters(HW.espAddr(), REG_SUG_BASE, m, 3);   // шлюза нет - не страшно, уже применено
      }
    }
  }

  haLink.tick(state, now);
  smallDisplay.update(state, now);   // маленький экран (если есть)

  // 3. Логика управления
  bool pollMirrorInputs = false;
  float dtSec = (now - lastControlMs) / 1000.0f;
  if (dtSec > 0) {
    sysModeCtrl.update(state, now);
    state.supplyTemp = sensors.getTemp(SUPPLY_SENSOR_IDX);
    state.returnTemp  = sensors.getTemp(RETURN_SENSOR_IDX);
    state.boilerTemp = sensors.getTemp(BOILER_SENSOR_IDX);  // current sample before counting hot minutes
    sterilCtrl.update(state, now);     // v6.3: до климата и бойлера
    // v6: уличная температура, индекс солнца, теплопотери, сохранение обучения
    climate.update(state, sensors, now);
    { // v6.7: средняя мощность зон с датчиками (по прошлому шагу) - для зон без датчиков
      float s = 0; uint8_t n = 0;
      for (uint8_t i = 0; i < ZONE_COUNT; i++)
        if (!isnan(state.zoneControlTemp[i])) { s += state.zoneDutyPct[i]; n++; }
      state.zoneFollowDutyPct = n ? s / n : 0.0f;
    }
    for (uint8_t i = 0; i < ZONE_COUNT; i++)
      zoneCtrl[i].update(state, sensors, i, dtSec, climate.zone(i));
    {   // v7.1: зоны от комнатных термостатов (вход платы)
      bool any = false;
      for (uint8_t i = 0; i < ZONE_INPUTS; i++) if (OUT.zoneInput(i)) any = true;
      static unsigned long lastIn = 0;
      if ((any || OUT.hasMirrors()) && now - lastIn >= 1000UL) {
        if (any) ioBoard.pollInputs();  // thermostats need this sample for control
        else pollMirrorInputs = true;
        lastIn = now;
      }
      if (any) applyZoneInputs(state, ioBoard);
    }
    boilerCtrl.update(state, sensors, dtSec);
    diagnostics.update(state, now);
    bool anyTrustedZoneOpen = computeAnyTrustedZoneOpen();
    pumpCtrl.update(state, anyTrustedZoneOpen, now);
    boilerDemandCtrl.update(state, anyTrustedZoneOpen, now);
    // НОВОЕ: косвенный счётчик энергии - BOILER.heating() для электро и
    // «газа косвенно» возвращает boilerDemandApplied (запрос, реально
    // применённый к выходам в ПРЕДЫДУЩЕМ тике раздела 4 - лаг в пределах
    // десятков мс, не критично; блокировки, удержавшие реле выключенным,
    // энергию не начисляют), для газа по OpenTherm - фактическое пламя.
    // Позиция клапана - текущая. Мощность берётся по выбранному в HA
    // уровню (0=3кВт,1=6кВт,2=9кВт).
    {   // v7.2: мощность по типу котла и способу учёта (электро - ступень, газ - OpenTherm/косвенно)
      float kw = BOILER.update(state, otLink, BOILER_POWER_LEVELS_KW[state.boilerPowerLevel], now);
      energyMeter.update(BOILER.heating(), state.valve3wPosition, kw, now);
    }
    energyMeter.handleResetRequest(state.energyResetCounterEcho, now);
    state.energyHeatingKwh = energyMeter.heatingKwh();
    state.energyDhwKwh     = energyMeter.dhwKwh();
    // Время приходит от HA через ESP (см. HaLink::pullSetpoints); если
    // связи/времени нет - state.currentMinuteOfDay == -1 и расписание
    // рециркуляции просто не сработает (это штатно обрабатывается внутри).
    recircSched.update(state, state.currentMinuteOfDay, now);
    if (now - lastPidSave >= 600000UL) { savePidMemory(); lastPidSave = now; }   // v7.0: раз в 10 минут
    lastControlMs = now;
  }

  // 4. Физические выходы
  if (now - lastIoApply >= IO_POLL_PERIOD_MS) {
    valve3w.update(state, ioBoard, state.boilerPriority, now, !BOILER.otEnabled() || otLink.offConfirmed());
    applyHeatingOutputs(state, ioBoard, BOILER.otEnabled() ? &otLink : nullptr);
    lastIoApply = now;
  }
  if (pollMirrorInputs) ioBoard.pollInputs();
  ioBoard.serviceMirror();



  syncGateway(millis());
  fwUpdate.step(millis());

  // 5. НОВОЕ: настройки - не таймер "раз в 10с", а дебаунс внутри
  // SettingsStore (пишет во флеш только если что-то реально изменилось
  // и после SETTINGS_SAVE_DEBOUNCE_MS "тишины" - см. config.h). Вызывать
  // нужно каждую итерацию, сама решит, когда действительно писать.
  settingsStore.update(state, now);

  // 6. НОВОЕ: неблокирующий повтор строки о результате загрузки EEPROM
  // в первые ~10с после старта - на случай, если монитор порта (native
  // USB) переподключился не сразу после физического включения питания.
  // Внутри - НЕ delay(), просто "если пора - напечатать", loop() не ждёт.
  settingsStore.printBootStatusIfNeeded(now);
}
