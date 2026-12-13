#pragma once
#include <Arduino.h>
#include "config.h"
#include "control.h"

// НОВОЕ: единственное место, где настройки реально сохраняются между
// перезагрузками. ESP8266-мост к HA ничего не хранит - он лишь зеркалит
// то, что здесь загружено/сохранено (см. пояснение в ha_link.h).
//
// ИЗМЕНЕНО: раньше использовался EEPROM.h (упрощённая симуляция на одном
// фиксированном 4КБ секторе флеша, без какой-либо защиты от повреждения
// при неудачном стечении обстоятельств - см. официальную документацию
// arduino-pico, где это прямо названо "simulated EEPROM"). Настройки
// стабильно не переживали перезагрузку, при том что физическая запись
// (EEPROM.commit()) исправно отчитывалась об успехе - то есть данные
// портились уже ПОСЛЕ вроде бы удачной записи.
//
// Теперь используется LittleFS - полноценная файловая система для
// встроенного флеша RP2040, официально документированная как
// power-fail-safe. Запись делается в отдельный временный файл, который
// затем атомарно переименовывается поверх старого (LittleFS.rename) -
// то есть даже при обрыве питания ровно в момент записи вы в худшем
// случае останетесь со старой валидной версией файла, а не с
// повреждённой смесью старого и нового. Предыдущая версия настроек
// дополнительно хранится как /settings.bak (последняя рабочая копия) и
// используется, если основной файл не читается.
//
// Использование (в главном .ino) не изменилось:
//   SettingsStore settingsStore;
//   void setup() {
//     ...
//     settingsStore.begin(state);      // ДО первого haLink.pullSetpoints()
//     ...
//   }
//   void loop() {
//     ...
//     settingsStore.update(state, millis());   // на каждой итерации
//     settingsStore.printBootStatusIfNeeded(millis());  // диагностика
//     ...
//   }
class SettingsStore {
public:
  // Пытается загрузить настройки из LittleFS в state. Если файла нет,
  // он повреждён или структура несовместима (первая прошивка) - state
  // остаётся с дефолтами из control.h, а текущее состояние будет
  // сохранено при первом update() после SETTINGS_SAVE_DEBOUNCE_MS простоя.
  void begin(SystemState& state);

  // Вызывать на каждой итерации главного цикла. Сохраняет во флеш не
  // чаще, чем раз в SETTINGS_SAVE_DEBOUNCE_MS после последнего реального
  // изменения настроек - чтобы не убивать флеш частыми записями при
  // "дребезге" (например, пока пользователь двигает слайдер уставки).
  void update(const SystemState& state, unsigned long nowMs);

  // ВАЖНО: НЕ delay()/while(!Serial) в setup() - это боевой контроллер
  // отопления, который включается в поле без подключённого компьютера
  // (например, после отключения света), и любая блокировка старта ради
  // удобства отладки недопустима - реле должны инициализироваться сразу.
  // Вместо этого: begin() один раз печатает результат загрузки, а этот
  // метод (вызывать из loop(), без всяких условий) молча ничего не
  // делает почти всегда, и только в первые ~10с после старта, раз в
  // секунду, БЕЗ БЛОКИРОВКИ повторяет ту же строку - если монитор порта
  // (native USB) переподключился с задержкой после физического
  // включения питания, он всё равно поймает один из повторов.
  void printBootStatusIfNeeded(unsigned long nowMs);

private:
  struct Persisted {
    uint32_t magic;
    uint16_t version;
    float    zoneSetpoint[ZONE_COUNT];
    float    boilerSetpoint;
    float    boilerHysteresis;
    uint8_t  recircMode;
    uint16_t recircPulseOnSec;
    uint16_t recircPulsePeriodMin;
    uint16_t recircScheduleStartMin;
    uint16_t recircScheduleStopMin;
    uint8_t  heatingEnabled;
    uint8_t  systemMode;
    uint8_t  diagnosticsEnabled;
    uint8_t  boilerMode;
    uint8_t  zoneModeRequested[ZONE_COUNT];
    float    pidKp;
    float    pidKi;
    float    pidKd;
    float    pidMinDutyPct;
    // НОВОЕ (v2): настройки косвенного счётчика энергии - сами
    // накопленные кВт·ч тут НЕ хранятся (см. energy_meter.h, у них
    // отдельный файл со своим ритмом записи), только выбор мощности и цена.
    uint8_t  boilerPowerLevel;
    float    energyPriceRub;
    uint16_t crc;
  };

  static const uint32_t MAGIC   = 0x48545331UL; // "HTS1"
  // НОВОЕ: версия поднята с 1 до 2 из-за добавленных полей выше - старый
  // файл (версии 1) при этом безопасно не пройдёт проверку в load() и
  // будет расценен как "невалидный", система стартует с дефолтов и
  // пересохранит уже в новом формате - никакого ручного вмешательства
  // не требуется, но соответственно старые накопленные значения ПИД/
  // уставок из версии 1 будут потеряны при первом же переходе на эту
  // прошивку (разово).
  static const uint16_t VERSION = 2;
  static constexpr const char* FILE_PATH     = "/settings.dat";
  static constexpr const char* FILE_PATH_TMP = "/settings.tmp";
  static constexpr const char* FILE_PATH_BAK = "/settings.bak";   // последняя рабочая копия

  Persisted     _lastSaved{};
  bool          _haveLastSaved = false;
  Persisted     _lastSeen{};
  bool          _haveLastSeen  = false;
  unsigned long _lastChangeMs  = 0;

  // Для неблокирующего повтора строки о результате загрузки (см.
  // printBootStatusIfNeeded) - НЕ delay(), см. пояснение выше.
  bool          _bootWasValid = false;
public:
  bool bootWasValid() const { return _bootWasValid; }   // модульная: были ли сохранённые настройки при загрузке
private:
  Persisted     _bootSnapshot{};
  uint8_t       _bootPrintCount = 0;
  unsigned long _bootLastPrintMs = 0;

  void snapshot(const SystemState& state, Persisted& out) const;
  static uint16_t crc16(const uint8_t* data, size_t len);
  static bool loadFile(const char* path, Persisted& out);
  bool load(Persisted& out);      // settings.dat, при неудаче - settings.bak
  bool save(const Persisted& p);
};
