#pragma once
#include <Arduino.h>
#include <BnTemperatureSample.h>
#include "heating_bus.h"
#include "config.h"

// МОДУЛЬНАЯ СИСТЕМА: датчики DS18B20 физически подключены к модулю(ям)
// температур на шине RS-485. Модуль сообщает адреса (ROM) и температуры всех
// найденных датчиков; таблица «слот -> адрес» и назначение датчиков из HA -
// здесь, ровно как в классической системе (интерфейс класса тот же).
typedef uint8_t DeviceAddress[8];

// Общее число физических датчиков DS18B20 в системе.
// = уникальные air/floor индексы по зонам (9) + бойлер (1) + подача/обратка (2)
// + улица (1, v6).
// Индексы расставлены в ZONES[] (config.h), BOILER_SENSOR_IDX,
// SUPPLY_SENSOR_IDX, RETURN_SENSOR_IDX, OUTDOOR_SENSOR_IDX.
#define SENSOR_COUNT   19

// НОВОЕ: обнаружение новых датчиков и назначение их на "слоты" из HA.
#define SENSOR_MAX_NEW        6          // сколько НЕназначенных датчиков показываем в HA
#define SENSOR_MAX_FOUND      48         // сколько устройств запоминаем (со всех модулей температур)
#ifndef SENSOR_DISCOVERY_ENABLED
#define SENSOR_DISCOVERY_ENABLED 1       // 0 = выключить поиск (останется только ручная таблица)
#endif
#define SENSOR_DISCOVERY_PERIOD_MS  20000UL  // как часто перечитывать списки адресов модулей
#define TEMPS_MODULE_DEV_MAX  32         // датчиков на одном модуле температур
#define TEMPS_READ_PERIOD_MS  2000UL     // как часто читать температуры с модулей
#define SENSOR_CMD_MIN_INTERVAL_MS  1000UL   // защита флеша: не чаще 1 записи таблицы в секунду

// Результат последней команды из HA (уходит в HA как есть)
enum SensorCmdResult : uint8_t {
  SENSCMD_NONE       = 0,
  SENSCMD_ASSIGNED   = 1,   // датчик назначен на слот
  SENSCMD_CLEARED    = 2,   // слот освобождён
  SENSCMD_BAD_SLOT   = 3,   // номер слота вне диапазона
  SENSCMD_BAD_ADDR   = 4,   // адрес нулевой / не DS18B20 / не сошлась CRC
  SENSCMD_SAVE_FAIL  = 5,   // применено в памяти, но во флеш записать НЕ удалось
  SENSCMD_BUSY       = 6,   // слишком часто, команда проигнорирована
  SENSCMD_BAD_ACTION = 7    // неизвестное действие
};

// ЗАВОДСКАЯ таблица адресов (см. sensors.cpp). ИЗМЕНЕНО: теперь она
// используется ТОЛЬКО как "зерно" при самом первом запуске, когда файла
// /sensors.dat на RP ещё нет. После этого рабочая таблица живёт на RP
// (LittleFS) и меняется из HA - правка sensors.cpp на неё больше не влияет.
//
// Порядок слотов должен совпадать с airSensorIdx/floorSensorIdx в config.h
// и с BOILER_SENSOR_IDX / SUPPLY_SENSOR_IDX / RETURN_SENSOR_IDX.
extern const DeviceAddress SENSOR_ADDRESSES[SENSOR_COUNT];

class SensorHub {
public:
    void attach(HeatingBus* mb) { _mb = mb; }
    // Адреса модулей температур (0 = нет). Первый - из «Адресов и выводов».
    void setModules(const uint8_t* addrs, uint8_t n);
    uint8_t moduleCount() const { return _modCount; }
    uint8_t moduleAddr(uint8_t i) const { return _mod[i].addr; }
    bool    moduleOk(uint8_t i) const { return _mod[i].ok; }
    uint8_t moduleDevices(uint8_t i) const { return _mod[i].count; }
    void begin();
    void requestConversion();          // неблокирующий запрос конвертации
    bool conversionReady();            // прошло ли достаточно времени
    void readAll();                    // прочитать все температуры в кэш

    float getTemp(int8_t idx) const;   // NAN если idx<0 или датчик не отвечает
    bool  isSensorOk(int8_t idx) const;
    SampleState sampleState(int8_t idx) const;
    uint32_t outdoorSampleToken() const { return _samples[OUTDOOR_SENSOR_IDX].token(); }
    bool isAssigned(int8_t idx) const {
        return idx >= 0 && idx < SENSOR_COUNT && !isEmptyAddr(_addr[idx]);
    }

    // ---- НОВОЕ: обнаружение и назначение ----
    // Один шаг неблокирующего поиска датчиков на шине (~15-25 мс, не
    // delay). Вызывать один раз после каждого readAll(), пока конвертация
    // не запущена.
    void discoveryStep(unsigned long nowMs);

    uint8_t        newCount() const { return _newCount; }
    const uint8_t* newAddress(uint8_t i) const { return _new[i]; }
    float          newTemp(uint8_t i) const { return _newTemp[i]; }
    uint8_t        foundTotal() const { return _foundCount; }
    const uint8_t* slotAddress(uint8_t slot) const { return _addr[slot]; }

    // Команда из HA. seq - счётчик нажатий кнопки на ESP: исполняется,
    // только если вырос относительно предыдущего (уменьшение = ESP
    // перезагрузился, не команда - тот же приём, что у сброса энергии).
    // action: 1=назначить addr на slot, 2=освободить slot.
    // Возвращает SensorCmdResult, либо 0 если исполнять было нечего.
    uint8_t handleCommand(uint16_t seq, uint16_t action, uint16_t slot,
                          const uint8_t* addr, unsigned long nowMs);
    uint16_t lastCmdSeq() const { return _lastCmdSeq; }
    uint8_t  lastCmdResult() const { return _lastCmdResult; }

private:
    // Рабочая таблица "слот -> адрес" (нули = слот пуст).
    uint8_t _addr[SENSOR_COUNT][8];

    struct Mod {
        uint8_t  addr = 0;
        bool     ok = false;          // модуль отвечает
        uint8_t  fails = 0;           // неудачных чтений подряд
        uint8_t  count = 0;           // датчиков на модуле
        uint16_t gen = 0xFFFF;        // номер прохода поиска, для которого прочитаны адреса
        bool     needRom = true;
        bool     timed = false, probed = false;
        uint32_t probeAt = 0, sampledAt = 0, token = 0;
        bool     expired = false;
        bool     legacy = false;      // модуль прежней прошивки (без списка адресов)
        uint8_t  rom[TEMPS_MODULE_DEV_MAX][8];
        uint8_t  line[TEMPS_MODULE_DEV_MAX];   // линия 1-Wire датчика (новая прошивка модуля)
        int16_t  temp[TEMPS_MODULE_DEV_MAX];   // x100, 0x7FFF = нет
    };
    HeatingBus* _mb = nullptr;
    Mod     _mod[TEMPS_MODULES_MAX];
    uint8_t _modCount = 0;
    uint8_t _romCursor = 0;
    unsigned long _lastRomCheckMs = 0;
    bool lookup(const uint8_t* a, float& t, const Mod** source = nullptr) const;   // температура датчика по адресу (со всех модулей)
    bool readModule(Mod& m);
    bool migrateLegacy(const Mod& m);                // v7.3: модуль перешёл с прошивки примера - псевдоадреса -> настоящие
    bool readRoms(Mod& m);
    void rebuildFound();
    BnTemperatureSample _samples[SENSOR_COUNT];
    unsigned long _requestedAt = 0;

    // --- поиск ---
    uint8_t       _found[SENSOR_MAX_FOUND][8];
    uint8_t       _foundCount = 0;
    uint8_t       _new[SENSOR_MAX_NEW][8];
    float         _newTemp[SENSOR_MAX_NEW];
    uint8_t       _newCount = 0;
    uint8_t       _newPrintedSig[SENSOR_MAX_NEW][8];
    uint8_t       _newPrintedCount = 0xFF;

    // --- команды ---
    bool          _haveCmdBaseline = false;
    uint16_t      _cmdBaseline = 0;
    uint16_t      _lastCmdSeq = 0;
    uint8_t       _lastCmdResult = SENSCMD_NONE;
    bool          _everSaved = false;
    unsigned long _lastSaveMs = 0;

    // --- хранение (/sensors.dat) ---
    // Capacity фиксирована (16), а число реально используемых слотов
    // хранится в файле (count): если позже SENSOR_COUNT вырастет (например,
    // датчик улицы), старый файл останется валидным - недостающие слоты
    // возьмутся из заводской таблицы.
    // v7.3/7.6: ёмкость 24 (у каждой зоны теперь и «воздух», и «пол»). Файл прежнего формата
    // (ёмкость 16, версия 1) читается как раньше - назначения не теряются.
    static const uint8_t PERSIST_CAPACITY = 24;
    struct Persisted {
        uint32_t magic;
        uint16_t version;
        uint8_t  count;
        uint8_t  reserved;
        uint8_t  addr[PERSIST_CAPACITY][8];
        uint16_t crc;
    };
    struct PersistedV1 {
        uint32_t magic;
        uint16_t version;
        uint8_t  count;
        uint8_t  reserved;
        uint8_t  addr[16][8];
        uint16_t crc;
    };
    static const uint32_t MAGIC = 0x53454E31UL;   // "SEN1"
    static const uint16_t VERSION = 2;
    static constexpr const char* FILE_PATH     = "/sensors.dat";
    static constexpr const char* FILE_PATH_TMP = "/sensors.tmp";

    static uint16_t crc16(const uint8_t* data, size_t len);
    static bool isEmptyAddr(const uint8_t* a);
    static bool sameAddr(const uint8_t* a, const uint8_t* b);
    static bool validDs18Addr(const uint8_t* a);
    bool isAssigned(const uint8_t* a) const;
    void rebuildNew();
    void resetSlotCache(uint8_t slot);
    bool loadTable();
    bool saveTable();
    uint8_t execCommand(uint16_t action, uint16_t slot, const uint8_t* addr, unsigned long nowMs);
    static void printAddr(const uint8_t* a);
};
