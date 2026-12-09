#include <BnModule.h>   // «Бойлерная»: Modbus-модуль с паспортом и приёмом прошивки (вместо ModbusRTUSlave)
#include "bn_ota.h"

bool IsMbConnect = 0;

// Массив настроек (сгруппирован по функциональному назначению)
int16_t MassOfSettings[8] = { // Добавлена настройка электрокотла
    1,  // 0: Zima/leto
    // Настройки температур
    22, // 1: TempSetKomntS
    21, // 2: TempSetKomntZ
    20, // 3: TempSetKomntT
    // Настройки отопительной системы
    50, // 4: TempSetBoil
    45, // 5: TempSetKotG
    30, // 6: TimeSetRec
    40  // 7: TempSetKotE (НОВАЯ настройка)
};

// Массив данных (сгруппирован по типам и связанным параметрам)
int16_t MassOfData[18] = {
    0,  // 0: Error - статус ошибки
    // Основные температуры отопительной системы
    0,  // 1: TempOfBoil - температура бойлера
    0,  // 2: TempOfKotG - температура газового котла
    0,  // 3: TempOfUlica - температура улицы
    // Температуры воздуха в помещениях
    0,  // 4: TempOfKomntS - температура воздуха комнаты Саши
    0,  // 5: TempOfKomntZ - температура воздуха зала
    0,  // 6: TempOfKomntT - температура воздуха комнаты Тихона
    0,  // 7: TempOfKotE - температура электрокотла
    0,  // 8: TempOfMixer - температура смесителя
    0,  // 9: TempOfKuhn - температура воздуха кухни
    // Температуры тёплых полов в помещениях
    0,  // 10: TempOfKomntS_P - температура пола комнаты Саши
    0,  // 11: TempOfKomntZ_P - температура пола зала
    0,  // 12: TempOfKorr - температура воздуха коридора
    0,  // 13: TempOfGost - температура воздуха гостевой
    0,  // 14: TempOfKomntT_P - температура пола комнаты Тихона
    0,  // 15: TempOfKuhn_P - температура пола кухни
    0,  // 16: TempOfGost_P - температура пола гостевой
    0,  // 17: TempOfKorr_P - температура пола коридора
};



// Массив статусов (сгруппирован по функциональным блокам)
bool MassOfStatuses[9] = { 
    false,
    false, //MIX_PUMP_STATUS      1
    false, //RECIRC_PUMP_STATUS   2
    false, //KOTEL_STATUS GAZ     3
    false, //SASHA_ROOM_STATUS    4
    false, //HALL_ROOM_STATUS     5
    false, //TIHON_ROOM_STATUS    6 
    false, //BOILER_STATUS        7 
    false  //ELECTRO_KOTEL_STATUS 8
};

// Конфигурация Modbus регистров
// Количество регистров каждого типа
const uint16_t numCoils = 9;               // Битовые регистры (Coils) - RW
const uint16_t numDiscreteInputs = 1;      // DI - только для чтения (переключатель зима/лето)
const uint16_t numHoldingRegisters = 18;   // Holding Registers - RW (данные и статусы)
const uint16_t numInputRegisters = 8;      // Input Registers - только для чтения (Массив настроек)

// Массивы регистров Modbus
bool coils[numCoils];                            // Modbus Coils (RW)
bool discreteInputs[numDiscreteInputs];           // Modbus Discrete Inputs (только чтение)
uint16_t holdingRegisters[numHoldingRegisters];   // Modbus Holding Registers (RW)
uint16_t inputRegisters[numInputRegisters];       // Modbus Input Registers (только чтение)

//const int8_t dePin = 40;                // Управляющий pin для RS-485
// Те же регистры, что у ModbusRTUSlave в прошивке-примере (логика их и читает):
// coils 0..8, DI 0, holding 0..17, input 0..7. Плюс паспорт и приём прошивки (BnModule).
// v1.1: расширенный блок от модуля логики 7.7 (HR 100..233) и «почтовый ящик» новых видов (IR 100..102)
#define EXT_HR_BASE 100
#define EXT_HR_N    134
volatile uint16_t extHr[EXT_HR_N];
volatile unsigned long extLastMs = 0;
volatile uint16_t extSeq = 0, extId = 0, extVal = 0;
class ScreenRegs : public BnRegs {
public:
  bool readCoil(uint16_t a, bool& v) override { if (a >= numCoils) return false; v = coils[a]; return true; }
  bool writeCoil(uint16_t a, bool v) override { if (a >= numCoils) return false; coils[a] = v; return true; }
  bool readDiscrete(uint16_t a, bool& v) override { if (a >= numDiscreteInputs) return false; v = discreteInputs[a]; return true; }
  bool readHolding(uint16_t a, uint16_t& v) override {
    if (a >= EXT_HR_BASE && a < EXT_HR_BASE + EXT_HR_N) { v = extHr[a - EXT_HR_BASE]; return true; }
    if (a >= numHoldingRegisters) return false; v = holdingRegisters[a]; return true; }
  bool writeHolding(uint16_t a, uint16_t v) override {
    if (a >= EXT_HR_BASE && a < EXT_HR_BASE + EXT_HR_N) { extHr[a - EXT_HR_BASE] = v; if (a == EXT_HR_BASE) extLastMs = millis(); return true; }
    if (a >= numHoldingRegisters) return false; holdingRegisters[a] = v; return true; }
  bool readInput(uint16_t a, uint16_t& v) override {
    if (a == 100) { v = extSeq; return true; }
    if (a == 101) { v = extId; return true; }
    if (a == 102) { v = extVal; return true; }
    if (a >= numInputRegisters) return false; v = inputRegisters[a]; return true; }
};
ScreenRegs screenRegs;
BnSlave modbus;                  // Modbus экземпляр (имя - как в примере)
unsigned long lastSeenReqMs = 0;

// Для сохранения настроек в EEPROM
const int EEPROM_SIZE = 128;            // Размер EEPROM (байт)
const int SETTINGS_START_ADDR = 0;      // Адрес начала настроек в EEPROM
unsigned long lastSaveTime = 0;         // Время последнего сохранения
const unsigned long SAVE_INTERVAL = 30000; // v2.1.3: сохранять, когда настройки 30 с не менялись
int16_t lastSavedSettings[8] = {0};     // Кеш последних сохраненных значений

// Для отслеживания связи Modbus
unsigned long lastHeartbeatTime = 0;    // Время последнего сброса ошибки
const unsigned long HEARTBEAT_INTERVAL = 3000; // Интервал проверки связи (1 сек)
const unsigned long CONNECTION_TIMEOUT = 12000; // Таймаут связи (3 сек)
bool connectionErrorFlag = true;        // Флаг ошибки связи

/**
 * Инициализация всех компонентов Modbus
 */
void MBsetup() {
  
  EEPROM.begin(EEPROM_SIZE);// Инициализация EEPROM
  uint16_t signature;
  EEPROM.get(SETTINGS_START_ADDR, signature); // Загрузка настроек из EEPROM
  if (signature == 0x55AB) {
    for (int i = 0; i < 8; i++) {
      EEPROM.get(SETTINGS_START_ADDR + 2 + i * sizeof(int16_t), MassOfSettings[i]);
      lastSavedSettings[i] = MassOfSettings[i]; // Инициализация кеша
    }
    Serial.println("Settings loaded from EEPROM");
  } else { Serial.println("Using default settings");
    // Инициализация кеша значениями по умолчанию
    for (int i = 0; i < 8; i++) {lastSavedSettings[i] = MassOfSettings[i];}
  }
  // Инициализация Modbus регистров
  //coils[0] = (MassOfSettings[0] != 0); // Zima/leto (оставлено для совместимости)
  //discreteInputs[0] = (MassOfSettings[0] != 0); // Zima/leto только для чтения через DI

  // Инициализация holdingRegisters
  //holdingRegisters[0] = MassOfData[0]; // Ошибка
  //for (int i = 1; i < 8; i++) {holdingRegisters[i] = MassOfSettings[i]; // Settings 1-7 (оставлено для совместимости)
  //}
  //for (int i = 0; i < 17; i++) {holdingRegisters[8 + i] = MassOfData[1 + i]; // Data 1-24
  //}

  // Инициализация inputRegisters (IR) - только для чтения, все настройки
  //for (int i = 0; i < 8; i++) { inputRegisters[i] = MassOfSettings[i]; }

  // Настройка Modbus
  modbus.begin(Serial1, 9600, 66, &screenRegs, BnModuleInfo{BN_TYPE_SCREEN, SCREEN_FW_VERSION, 0}); // адрес 66, 9600 - как в примере
  modbus.onFwStart = bnOtaStart;   // обновление: по WiFi из Home Assistant (быстро), иначе по шине

}

//Синхронизируем  данные с Modbus регистрами
void SyncToModbus() {
  discreteInputs[0] = MassOfSettings[0];    // передаем статусы в модбас
  for (int i = 1; i < 8; i++)   {inputRegisters[i] = MassOfSettings[i]; } // передаем уставки 
}

void SyncFromModbus() {
  
  for (int i = 1; i < 9; i++) {MassOfStatuses[i] = coils[i];       }   // Обновление статусов
  for (int i = 1; i < 18; i++){MassOfData[i] = holdingRegisters[i];}
  
}

//Проверяет необходимость сохранения настроек.
// v2.1.3: запись во флеш - только когда настройки 30 с не менялись (во время записи во флеш экран
// на мгновение сбивается: так он мигнёт один раз после правки, а не на каждое изменение).
void CheckSettingsSave() {
  static int16_t seen[8];
  static bool seenInit = false;
  static unsigned long changedAt = 0;
  if (!seenInit) { memcpy(seen, MassOfSettings, sizeof seen); seenInit = true; }
  if (memcmp(seen, MassOfSettings, sizeof seen) != 0) { memcpy(seen, MassOfSettings, sizeof seen); changedAt = millis(); }

  bool needSave = false;
  for (int i = 0; i < 8; i++) if (MassOfSettings[i] != lastSavedSettings[i]) { needSave = true; break; }
  if (!needSave || millis() - changedAt < SAVE_INTERVAL) return;

  uint16_t signature = 0x55AB;
  EEPROM.put(SETTINGS_START_ADDR, signature);
  for (int i = 0; i < 8; i++) {
    EEPROM.put(SETTINGS_START_ADDR + 2 + i * sizeof(int16_t), MassOfSettings[i]);
    lastSavedSettings[i] = MassOfSettings[i];
  }
  EEPROM.commit();
  Serial.println("Settings saved");
  lastSaveTime = millis();
}
void WriteSetting(uint8_t index, int16_t value) {
  if (index < 8) {
    // Принудительно обновляем кеш для инициирования сохранения
    if (MassOfSettings[index] != value) {
      MassOfSettings[index] = value;
       // Для режима зима/лето немедленно обновляем Modbus DI
      if (index == 0) {
        // только обновляем DI для чтения
        discreteInputs[0] = (value != 0);
        // coils[0] = (value != 0); // оставлено для совместимости
      }
       // Принудительно помечаем изменение для сохранения
      lastSavedSettings[index] = !value; // Гарантирует обнаружение изменения
    }
  }
}

int16_t ReadSetting(uint8_t index)  {if (index < 10) {return MassOfSettings[index];  } return 0;
}
int16_t ReadData(uint8_t index)     {if (index < 19) {return MassOfData[index];     } return 0;
}
bool ReadStatus(uint8_t index)      {if (index < 10) {return MassOfStatuses[index];  } return 0;
}

// Хранит время последней активности (когда IsMbConnect был true)
static unsigned long lastChangeTime = 0;  
// Тайм-аут в миллисекундах (2 секунды)
const unsigned long TIMEOUT = 4000;

void checkHeartbeat() {
    if (IsMbConnect) {lastChangeTime = millis();MassOfData[0] =  1; }// Проверяем, прошло ли 2 секунды с момента последней активности
    if ((millis() - lastChangeTime) >= TIMEOUT) {MassOfData[0] =  0;}// Неактивно 2 секунды или больше
}

void MBloop() {
  modbus.poll();                  // 1. Обработка Modbus запросов
  IsMbConnect = modbus.lastRequestMs() != lastSeenReqMs; lastSeenReqMs = modbus.lastRequestMs();
  bnOtaLoop(modbus);              // скачивание прошивки по WiFi, если идёт
  SyncFromModbus(); // 3. Синхронизация данных из Modbus
  SyncToModbus();   // 2. Синхронизация данных с Modbus

  checkHeartbeat();
  //Serial.print("регистр ошибки  ");
  //Serial.println(MassOfData[0]);

  CheckSettingsSave(); // 5. Проверка необходимости сохранения настроек
}