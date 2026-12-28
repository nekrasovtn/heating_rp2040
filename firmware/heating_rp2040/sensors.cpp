#include "sensors.h"
#include "hw_config.h"
#include <LittleFS.h>
#include <string.h>
#include <cstddef>

// ЗАВОДСКАЯ таблица адресов. ВАЖНО (изменено): это только "зерно" для
// самого первого запуска, когда на RP ещё нет файла /sensors.dat. При
// первом запуске эта таблица ОДИН РАЗ записывается во флеш, дальше
// рабочая таблица живёт на RP и меняется из HA (назначить найденный
// датчик на любой слот / освободить слот). Правка этого файла после
// этого на работу больше НЕ влияет.
//
// Индексы соответствуют config.h: 0-8 - датчики зон (см. ZONES[]), 9 - бойлер.
const DeviceAddress SENSOR_ADDRESSES[SENSOR_COUNT] = {
    {0x28,0xA,0x26,0x6D,0,0,0,0xB8}, // 0: Гостиная - воздух
    {0,0,0,0,0,0,0,0}, // 1: Гостиная - пол
    {0,0,0,0,0,0,0,0}, // 2: Спальня 1 - воздух
    {0,0,0,0,0,0,0,0}, // 3: Спальня 2 - воздух
    {0,0,0,0,0,0,0,0}, // 4: Кухня - пол
    {0,0,0,0,0,0,0,0}, // 5: Санузел 1 - пол
    {0,0,0,0,0,0,0,0}, // 6: Санузел 2 - пол
    {0,0,0,0,0,0,0,0}, // 7: Прихожая - воздух
    {0x28,0x74,0x71,0xE5,0x75,0x25,0xB,0xF6}, // 8: Прихожая - пол
    {0x28,0x52,0xE5,0x70,0,0,0,0xFE}, // 9: Бойлер
    {0x28,0x91,0x8,0x70,0,0,0,0xE}, // 10: Подача (общая труба от источника тепла)
    {0x28,0xF7,0x82,0x6D,0,0,0,0xAC}, // 11: Обратка (общая труба к источнику тепла)
    {0x28,0xA5,0x81,0x48,0,0,0,0x53}, // 12: Улица (v6)
};

static_assert(SENSOR_COUNT <= 24, "SENSOR_COUNT больше ёмкости файла /sensors.dat (PERSIST_CAPACITY)");

// ---------------------------------------------------------------------
//  Вспомогательное
// ---------------------------------------------------------------------
uint16_t SensorHub::crc16(const uint8_t* data, size_t len) {
    uint16_t crc = 0xFFFF;
    for (size_t i = 0; i < len; i++) {
        crc ^= data[i];
        for (uint8_t b = 0; b < 8; b++) {
            if (crc & 1) crc = (crc >> 1) ^ 0xA001;
            else         crc >>= 1;
        }
    }
    return crc;
}

bool SensorHub::isEmptyAddr(const uint8_t* a) {
    for (int b = 0; b < 8; b++) if (a[b] != 0) return false;
    return true;
}

bool SensorHub::sameAddr(const uint8_t* a, const uint8_t* b) {
    return memcmp(a, b, 8) == 0;
}

// Семейства DS18B20 (0x28), DS1822 (0x22), DS18S20 (0x10) + CRC8 адреса.
bool SensorHub::validDs18Addr(const uint8_t* a) {
    if (isEmptyAddr(a)) return false;
    if (a[0] != 0x28 && a[0] != 0x22 && a[0] != 0x10) return false;
    return OneWire::crc8(a, 7) == a[7];
}

bool SensorHub::isAssigned(const uint8_t* a) const {
    for (uint8_t s = 0; s < SENSOR_COUNT; s++)
        if (!isEmptyAddr(_addr[s]) && sameAddr(_addr[s], a)) return true;
    return false;
}

void SensorHub::printAddr(const uint8_t* a) {
    for (int i = 0; i < 8; i++) {
        if (a[i] < 0x10) Serial.print('0');
        Serial.print(a[i], HEX);
        if (i < 7) Serial.print(':');
    }
}

void SensorHub::resetSlotCache(uint8_t slot) {
    _samples[slot] = {};
    _stats[slot] = {};
    _display[slot] = {};
}

// ---------------------------------------------------------------------
//  Хранение таблицы: /sensors.dat (отдельно от settings.dat и energy.dat,
//  чтобы НЕ трогать формат уже работающих настроек). Запись - во
//  временный файл + атомарный rename (как в SettingsStore), и ТОЛЬКО по
//  команде из HA (редкое действие человека), а не периодически.
// ---------------------------------------------------------------------
bool SensorHub::loadTable() {
    File f = LittleFS.open(FILE_PATH, "r");
    if (!f) return false;
    uint8_t raw[sizeof(Persisted) + 1];
    size_t n = f.read(raw, sizeof(raw));                           // +1: файл длиннее ожидаемого - не наш формат
    f.close();
    const uint8_t (*addrs)[8] = nullptr; uint8_t count = 0;
    if (n == sizeof(Persisted)) {
        const Persisted& p = *reinterpret_cast<const Persisted*>(raw);
        if (p.magic != MAGIC || p.version != VERSION || p.count == 0 || p.count > PERSIST_CAPACITY) return false;
        if (p.crc != crc16(raw, offsetof(Persisted, crc))) return false;
        addrs = p.addr; count = p.count;
    } else if (n == sizeof(PersistedV1)) {                          // файл прежних версий (ёмкость 16)
        const PersistedV1& p = *reinterpret_cast<const PersistedV1*>(raw);
        if (p.magic != MAGIC || p.version != 1 || p.count == 0 || p.count > 16) return false;
        if (p.crc != crc16(raw, offsetof(PersistedV1, crc))) return false;
        addrs = p.addr; count = p.count;
    } else return false;
    // Слоты, которых в файле нет (SENSOR_COUNT вырос после записи файла),
    // остаются из заводской таблицы - _addr уже заполнен ею в begin().
    uint8_t use = count < SENSOR_COUNT ? count : SENSOR_COUNT;
    for (uint8_t s = 0; s < use; s++) memcpy(_addr[s], addrs[s], 8);
    return true;
}

bool SensorHub::saveTable() {
    Persisted p{};
    memset(&p, 0, sizeof(p));
    p.magic = MAGIC;
    p.version = VERSION;
    p.count = SENSOR_COUNT;
    for (uint8_t s = 0; s < SENSOR_COUNT; s++) memcpy(p.addr[s], _addr[s], 8);
    p.crc = crc16(reinterpret_cast<const uint8_t*>(&p), offsetof(Persisted, crc));

    File f = LittleFS.open(FILE_PATH_TMP, "w");
    if (!f) return false;
    size_t written = f.write(reinterpret_cast<const uint8_t*>(&p), sizeof(p));
    f.close();
    if (written != sizeof(p)) {
        LittleFS.remove(FILE_PATH_TMP);
        return false;
    }
    // Без remove(): rename в LittleFS атомарно замещает существующий файл.
    bool ok = LittleFS.rename(FILE_PATH_TMP, FILE_PATH);
    if (!ok) return false;

    // Контрольное чтение с файловой системы (редкое событие - можно себе позволить).
    uint8_t before[SENSOR_COUNT][8];
    memcpy(before, _addr, sizeof(before));
    bool loaded = loadTable();
    bool same = loaded && memcmp(before, _addr, sizeof(before)) == 0;
    memcpy(_addr, before, sizeof(before));   // рабочую таблицу не трогаем в любом случае
    if (!same) {
        Serial.println(F("[Sensors] ВНИМАНИЕ: контрольное чтение /sensors.dat не совпало"));
        return false;
    }
    return true;
}

// ---------------------------------------------------------------------
//  SensorHub
// ---------------------------------------------------------------------
void SensorHub::begin() {
    _oneWire.begin(HW.v().owPin);
    _sensors.begin();
    _sensors.setWaitForConversion(false);   // неблокирующий режим - критично для RP2040 real-time цикла
    for (int i = 0; i < SENSOR_COUNT; i++) {
        resetSlotCache(i);
        memcpy(_addr[i], SENSOR_ADDRESSES[i], 8);    // заводское зерно
    }
    for (int j = 0; j < SENSOR_MAX_NEW; j++) _newTemp[j] = NAN;
    memset(_new, 0, sizeof(_new));
    memset(_found, 0, sizeof(_found));
    memset(_scanTmp, 0, sizeof(_scanTmp));
    memset(_newPrintedSig, 0, sizeof(_newPrintedSig));

    // LittleFS уже смонтирована SettingsStore.begin() (вызывается в
    // setup() раньше). Здесь НИКОГДА не форматируем - если монтирование
    // не удалось, просто работаем по заводской таблице без сохранения.
    if (!LittleFS.begin()) {
        Serial.println(F("[Sensors] LittleFS недоступна - таблица датчиков заводская, сохранение невозможно"));
        return;
    }
    if (loadTable()) {
        Serial.println(F("[Sensors] sensors.dat загружен"));
    } else {
        Serial.println(F("[Sensors] sensors.dat нет/битый - беру заводскую таблицу и записываю её один раз"));
        _everSaved = saveTable();
        _lastSaveMs = millis();
        Serial.println(_everSaved ? F("[Sensors] заводская таблица сохранена")
                                  : F("[Sensors] НЕ удалось сохранить заводскую таблицу"));
    }
}

void SensorHub::requestConversion() {
    _sensors.requestTemperatures();
    _requestedAt = millis();
    _pending = true;
}

bool SensorHub::conversionReady() {
    // 12-bit разрешение DS18B20 требует ~750мс, берём с запасом
    return _pending && uint32_t(millis() - _requestedAt) >= 800;
}

// Re-read the same scratchpad once, without starting another conversion.
// DallasTemperature reports CRC, power-up and communication errors as
// negative sentinels. Never retry a valid high temperature.
float SensorHub::readSensor(const uint8_t* addr, bool& retried) {
    for (uint8_t attempt = 0; attempt < 2; ++attempt) {
        retried = attempt != 0;
        const float t = _sensors.getTempC(addr);
        if (isfinite(t) && t >= -55.0f && t <= 125.0f) return t;
    }
    return NAN;
}

void SensorHub::readAll() {
    if (!conversionReady()) return;
    _pending = false;
    const uint32_t at = _requestedAt;
    for (int i = 0; i < SENSOR_COUNT; i++) {
        // "пустой" адрес (все нули) = датчик не настроен - пропускаем молча
        if (isEmptyAddr(_addr[i])) { resetSlotCache(i); continue; }

        bool retried;
        const float t = readSensor(_addr[i], retried);
        const uint32_t now = millis();
        auto& stats = _stats[i];
        stats.errors = (stats.errors << 1) | retried;
        if (stats.window < 32) ++stats.window;
        if (_display[i].expired(now)) _display[i].value = NAN;
        if (!isfinite(t)) {
            if (stats.failed < UINT32_MAX) ++stats.failed;
            if (stats.consecutive < UINT16_MAX) ++stats.consecutive;
            _samples[i].reject();
        } else {
            if (retried && stats.retriesOk < UINT32_MAX) ++stats.retriesOk;
            stats.consecutive = 0;
            _samples[i].accept(t, at, at, now);
            if (_samples[i].state(now) == SampleState::Valid)
                _display[i] = {t, at};
        }
    }

    // НОВОЕ: температуры НЕназначенных датчиков (чтобы в HA можно было
    // понять, какой из них какой - например, подержав его в руке).
    for (uint8_t j = 0; j < _newCount; j++) {
        bool retried;
        float t = readSensor(_new[j], retried);
        // 85.0 - значение регистра DS18B20 сразу после включения, до
        // первой конвертации: для списка "новых" показываем как "нет данных".
        _newTemp[j] = t == 85.0f ? NAN : t;
    }
}

float SensorHub::getTemp(int8_t idx) const {
    return isAssigned(idx) ? _samples[idx].temperature(millis()) : NAN;
}

float SensorHub::displayTemp(int8_t idx) const {
    if (!isAssigned(idx) || _display[idx].expired(millis())) return NAN;
    return _display[idx].value;
}

SensorHealth SensorHub::health(int8_t idx) const {
    switch (sampleState(idx)) {
        case SampleState::Unassigned: return SensorHealth::Unassigned;
        case SampleState::Waiting: return SensorHealth::Waiting;
        case SampleState::Expired: return SensorHealth::Expired;
        case SampleState::Invalid:
            return isfinite(displayTemp(idx)) ? SensorHealth::Held : SensorHealth::Failed;
        case SampleState::Recovering: return SensorHealth::Recovering;
        case SampleState::Valid: {
            const uint8_t n = _stats[idx].recentErrors();
            return n >= 4 ? SensorHealth::Unstable : n ? SensorHealth::Occasional : SensorHealth::Good;
        }
    }
    return SensorHealth::Failed;
}

SampleState SensorHub::sampleState(int8_t idx) const {
    return isAssigned(idx) ? _samples[idx].state(millis()) : SampleState::Unassigned;
}

bool SensorHub::isSensorOk(int8_t idx) const {
    return sampleState(idx) == SampleState::Valid;
}

// ---------------------------------------------------------------------
//  Поиск новых датчиков. Без delay: за один вызов - ровно один шаг
//  OneWire::search() (одно найденное устройство), так что полный проход
//  растягивается на несколько циклов опроса датчиков.
// ---------------------------------------------------------------------
void SensorHub::rebuildNew() {
    _newCount = 0;
    for (uint8_t f = 0; f < _foundCount && _newCount < SENSOR_MAX_NEW; f++) {
        if (isAssigned(_found[f])) continue;
        memcpy(_new[_newCount], _found[f], 8);
        _newTemp[_newCount] = NAN;
        _newCount++;
    }
    for (uint8_t j = _newCount; j < SENSOR_MAX_NEW; j++) {
        memset(_new[j], 0, 8);
        _newTemp[j] = NAN;
    }

    // Одна строка в Serial при изменении списка (а не на каждом проходе).
    bool changed = (_newPrintedCount != _newCount);
    for (uint8_t j = 0; !changed && j < _newCount; j++)
        if (!sameAddr(_new[j], _newPrintedSig[j])) changed = true;
    if (changed) {
        Serial.print(F("[Sensors] неназначенных датчиков на шине: "));
        Serial.println(_newCount);
        for (uint8_t j = 0; j < _newCount; j++) {
            Serial.print(F("[Sensors]   новый "));
            Serial.print(j + 1);
            Serial.print(F(": "));
            printAddr(_new[j]);
            Serial.println();
        }
        _newPrintedCount = _newCount;
        memcpy(_newPrintedSig, _new, sizeof(_newPrintedSig));
    }
}

void SensorHub::discoveryStep(unsigned long nowMs) {
#if SENSOR_DISCOVERY_ENABLED
    if (!_scanActive) {
        if (!_scanEverDone || nowMs - _lastScanDoneMs >= SENSOR_DISCOVERY_PERIOD_MS) {
            _oneWire.reset_search();
            _scanTmpCount = 0;
            _scanActive = true;
        }
        return;
    }

    uint8_t a[8];
    if (_oneWire.search(a)) {
        if (validDs18Addr(a) && _scanTmpCount < SENSOR_MAX_FOUND) {
            memcpy(_scanTmp[_scanTmpCount], a, 8);
            _scanTmpCount++;
        }
        return;
    }

    // Проход закончен.
    _oneWire.reset_search();
    _scanActive = false;
    _scanEverDone = true;
    _lastScanDoneMs = nowMs;

    // Если шина вообще не ответила (0 устройств), а раньше что-то видели,
    // считаем это сбоем прохода, а не "все датчики пропали" - список не
    // обновляем, чтобы он не мигал.
    if (_scanTmpCount == 0 && _foundCount > 0) return;

    _foundCount = _scanTmpCount;
    memcpy(_found, _scanTmp, sizeof(_found));
    rebuildNew();
#else
    (void)nowMs;
#endif
}

// ---------------------------------------------------------------------
//  Команды из HA
// ---------------------------------------------------------------------
uint8_t SensorHub::handleCommand(uint16_t seq, uint16_t action, uint16_t slot,
                                 const uint8_t* addr, unsigned long nowMs) {
    if (!_haveCmdBaseline) {
        // Первое увиденное значение после старта - только база отсчёта,
        // а не команда (иначе остаток от прошлой сессии ESP выглядел бы
        // как свежее нажатие).
        _cmdBaseline = seq;
        _haveCmdBaseline = true;
        return 0;
    }
    if (seq == _cmdBaseline) return 0;
    if (seq < _cmdBaseline) {
        // Счётчик уменьшился - ESP перезагрузился, это не команда.
        _cmdBaseline = seq;
        return 0;
    }
    _cmdBaseline = seq;

    uint8_t r = execCommand(action, slot, addr, nowMs);
    _lastCmdSeq = seq;
    _lastCmdResult = r;
    return r;
}

uint8_t SensorHub::execCommand(uint16_t action, uint16_t slot, const uint8_t* addr, unsigned long nowMs) {
    if (_everSaved && (nowMs - _lastSaveMs) < SENSOR_CMD_MIN_INTERVAL_MS) return SENSCMD_BUSY;
    if (action != 1 && action != 2) return SENSCMD_BAD_ACTION;
    if (slot >= SENSOR_COUNT) return SENSCMD_BAD_SLOT;

    if (action == 2) {
        if (isEmptyAddr(_addr[slot])) return SENSCMD_CLEARED;   // уже пуст - писать нечего
        memset(_addr[slot], 0, 8);
        resetSlotCache((uint8_t)slot);
        Serial.print(F("[Sensors] слот "));
        Serial.print(slot);
        Serial.println(F(" освобождён"));
    } else {
        if (!validDs18Addr(addr)) return SENSCMD_BAD_ADDR;
        if (sameAddr(_addr[slot], addr)) return SENSCMD_ASSIGNED;   // без изменений - флеш не трогаем
        // Датчик не может быть одновременно на двух слотах: "перенос".
        for (uint8_t s = 0; s < SENSOR_COUNT; s++) {
            if (s != slot && sameAddr(_addr[s], addr)) {
                memset(_addr[s], 0, 8);
                resetSlotCache(s);
                Serial.print(F("[Sensors] датчик снят со слота "));
                Serial.println(s);
            }
        }
        memcpy(_addr[slot], addr, 8);
        resetSlotCache((uint8_t)slot);
        Serial.print(F("[Sensors] слот "));
        Serial.print(slot);
        Serial.print(F(" <- "));
        printAddr(addr);
        Serial.println();
    }

    rebuildNew();
    bool ok = saveTable();
    _everSaved = true;
    _lastSaveMs = nowMs;
    Serial.println(ok ? F("[Sensors] таблица сохранена в /sensors.dat")
                      : F("[Sensors] НЕ УДАЛОСЬ сохранить таблицу (работает до перезагрузки)"));
    if (!ok) return SENSCMD_SAVE_FAIL;
    return action == 2 ? SENSCMD_CLEARED : SENSCMD_ASSIGNED;
}
