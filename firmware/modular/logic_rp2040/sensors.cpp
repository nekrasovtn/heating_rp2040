#include "sensors.h"
#include "hw_config.h"
#include <LittleFS.h>
#include <string.h>
#include <cstddef>

// CRC8 адреса 1-Wire (Dallas/Maxim) - своя копия, библиотеки OneWire на этой плате нет.
static uint8_t owCrc8(const uint8_t* a, uint8_t len) {
    uint8_t crc = 0;
    while (len--) {
        uint8_t in = *a++;
        for (uint8_t i = 8; i; i--) {
            uint8_t mix = (crc ^ in) & 0x01;
            crc >>= 1;
            if (mix) crc ^= 0x8C;
            in >>= 1;
        }
    }
    return crc;
}

// Регистры модуля температур (см. firmware/modular/temps_rp2040)
#define TM_REG_TEMP    0x0000
#define TM_REG_COUNT   0x0040
#define TM_REG_ROM     0x0100
#define TM_REG_LINE    0x0080
// v7.3: датчики прежней прошивки модуля температур (пример 241129Temp_to_RS485_Shluz_rp2040):
// каналы 1..5 - эти адреса; канал 0 (бойлер) - единственный датчик на линии GP2 (линия 1 новой прошивки).
// Когда модуль прошит новой прошивкой, назначенные «каналы» сами переходят на настоящие адреса.
static const uint8_t LEGACY_CH_ROM[5][8] = {
    {0x28, 0x61, 0x64, 0x34, 0xD5, 0xD6, 0x00, 0x7C},
    {0x28, 0xC3, 0xA5, 0x57, 0x04, 0xE1, 0x3C, 0x55},
    {0x28, 0x61, 0x64, 0x34, 0xD4, 0x66, 0x2B, 0xD6},
    {0x28, 0xFF, 0x64, 0x1E, 0xDF, 0xCD, 0x72, 0x54},
    {0x28, 0x61, 0x64, 0x34, 0xD4, 0x7F, 0xF5, 0xC0},
};
#define LEGACY_BOILER_LINE 1

// ЗАВОДСКАЯ таблица адресов. ВАЖНО (изменено): это только "зерно" для
// самого первого запуска, когда на RP ещё нет файла /sensors.dat. При
// первом запуске эта таблица ОДИН РАЗ записывается во флеш, дальше
// рабочая таблица живёт на RP и меняется из HA (назначить найденный
// датчик на любой слот / освободить слот). Правка этого файла после
// этого на работу больше НЕ влияет.
//
// Индексы соответствуют config.h: 0-8 - датчики зон (см. ZONES[]), 9 - бойлер.
// Модульная система: заводская таблица - для модуля температур из рабочего примера
// (адрес 144, прежняя прошивка без списка адресов). Его каналы видны как датчики
// с адресами 28:4C:90:<канал>:...: канал 0 - бойлер, 2 - смесительный узел (подача
// в тёплый пол), 4 - улица, 5 - пол комнаты Саши (зона 5). Каналы 1 (котельная) и 3
// остаются «новыми». С модулем температур новой прошивки датчики назначаются из HA.
const DeviceAddress SENSOR_ADDRESSES[SENSOR_COUNT] = {
    {0}, {0}, {0}, {0}, {0},
    {0x28,0x4C,0x90,0x05,0x00,0x00,0x00,0x20},   // 5: пол зоны 5 (комната Саши) - канал 5
    {0}, {0}, {0},
    {0x28,0x4C,0x90,0x00,0x00,0x00,0x00,0xA1},   // 9: бойлер - канал 0
    {0x28,0x4C,0x90,0x02,0x00,0x00,0x00,0xA6},   // 10: подача (смесительный узел) - канал 2
    {0},                                          // 11: обратка - нет в примере
    {0x28,0x4C,0x90,0x04,0x00,0x00,0x00,0xAF},   // 12: улица - канал 4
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
    return owCrc8(a, 7) == a[7];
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
void SensorHub::setModules(const uint8_t* addrs, uint8_t n) {
    uint8_t k = 0;
    for (uint8_t i = 0; i < n && k < TEMPS_MODULES_MAX; i++) {
        if (addrs[i] == 0) continue;
        bool dup = false;
        for (uint8_t j = 0; j < k; j++) if (_mod[j].addr == addrs[i]) dup = true;
        if (dup) continue;
        if (_mod[k].addr != addrs[i]) { _mod[k] = Mod(); _mod[k].addr = addrs[i];
            for (uint8_t d = 0; d < TEMPS_MODULE_DEV_MAX; d++) _mod[k].temp[d] = 0x7FFF; }
        k++;
    }
    for (uint8_t j = k; j < TEMPS_MODULES_MAX; j++) _mod[j] = Mod();
    _modCount = k;
    rebuildFound();
}

void SensorHub::begin() {
    for (int i = 0; i < SENSOR_COUNT; i++) {
        resetSlotCache(i);
        memcpy(_addr[i], SENSOR_ADDRESSES[i], 8);    // заводское зерно
    }
    for (int j = 0; j < SENSOR_MAX_NEW; j++) _newTemp[j] = NAN;
    memset(_new, 0, sizeof(_new));
    memset(_found, 0, sizeof(_found));
    memset(_newPrintedSig, 0, sizeof(_newPrintedSig));
    uint8_t a = HW.v().owPin;                       // основной модуль температур
    setModules(&a, 1);

    // LittleFS уже смонтирована SettingsStore.begin(). Здесь НИКОГДА не форматируем.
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
    }
}

// Конвертацию делает сам модуль температур (непрерывно). Здесь «запрос» -
// просто начало паузы между чтениями, чтобы не нагружать шину.
void SensorHub::requestConversion() {
    _requestedAt = millis();
}

bool SensorHub::conversionReady() {
    return millis() - _requestedAt >= TEMPS_READ_PERIOD_MS - SENSOR_READ_PERIOD_MS;
}

// Модуль температур ПРЕЖНЕЙ прошивки (пример 241129Temp_to_RS485): нет списка адресов,
// только input-регистры 0..5 = температуры каналов x10; отрицательные - как 100+|t| (x10),
// 0 = датчик не ответил. Каждый канал показываем как датчик с адресом 28:4C:<адрес>:<канал>.
#define LEGACY_TEMPS_CHANNELS 6
static void legacyRom(uint8_t addr, uint8_t ch, uint8_t* r) {
    r[0] = 0x28; r[1] = 0x4C; r[2] = addr; r[3] = ch; r[4] = r[5] = r[6] = 0; r[7] = owCrc8(r, 7);
}
static int16_t legacyDecode(uint16_t v) {
    if (v == 0 || v >= 2300) return (int16_t)0x7FFF;              // 0 - нет ответа датчика
    if (v >= 1000) return (int16_t)(-((int)(v / 10) - 100) * 100); // -t: (100+|t|)*10, дробная часть теряется
    return (int16_t)(v * 10);                                      // x10 -> x100
}

bool SensorHub::readModule(Mod& m) {
    if (!_mb || !m.addr) return false;
    uint16_t hdr[4] = {};
    const uint32_t started = millis();
    const bool probe = !m.probed || uint32_t(started - m.probeAt) >= 60000;
    uint8_t words = (m.timed || probe) ? 4 : 2;
    uint8_t e = _mb->readInputRegisters(m.addr, TM_REG_COUNT, hdr, words);
    // Только явный ответ 02 при пробе означает старую карту. Не понижать
    // профиль на тайм-ауте или после подтверждения расширенного протокола.
    if (words == 4 && !m.timed && e == 9 && _mb->getExceptionResponse() == 2) {
        words = 2;
        e = _mb->readInputRegisters(m.addr, TM_REG_COUNT, hdr, words);
    }
    if (probe && (!e || (e == 9 && _mb->getExceptionResponse() == 2))) {
        m.probed = true;
        m.probeAt = started;
    }
    if (e == 0 && words == 4) m.timed = true;
    if (m.timed && e) return false;
    if (e == 0 && m.legacy) {                                       // v7.3: модуль перепрошили новой прошивкой
        m.legacy = false; m.needRom = true; m.gen = 0xFFFF; m.count = 0;
        Serial.printf("[SENS] модуль %u: новая прошивка - читаю адреса датчиков\n", m.addr);
    }
    if (e == 9 && _mb->getExceptionResponse() == 2) {                           // нет регистра 0x40 - прежняя прошивка
        uint16_t t[LEGACY_TEMPS_CHANNELS];
        if (_mb->readInputRegisters(m.addr, 0, t, LEGACY_TEMPS_CHANNELS) != 0) return false;
        if (!m.legacy || m.count != LEGACY_TEMPS_CHANNELS) {
            m.legacy = true; m.count = LEGACY_TEMPS_CHANNELS; m.gen = 1; m.needRom = false;
            for (uint8_t i = 0; i < LEGACY_TEMPS_CHANNELS; i++) legacyRom(m.addr, i, m.rom[i]);
            rebuildFound();
        }
        m.sampledAt = started;
        m.token = started;
        m.expired = false;
        for (uint8_t i = 0; i < LEGACY_TEMPS_CHANNELS; i++) m.temp[i] = legacyDecode(t[i]);
        return true;
    }
    if (e != 0) return false;
    uint8_t n = hdr[0] > TEMPS_MODULE_DEV_MAX ? TEMPS_MODULE_DEV_MAX : (uint8_t)hdr[0];
    if (m.needRom || n != m.count) { m.needRom = true; return true; }
    // До 1.1.1 каждый обход менял номер таблицы. Проверяем адреса в том же
    // цикле, в том числе при восстановлении связи после перезапуска модуля.
    if (hdr[1] != m.gen || m.fails) {
        Mod check{};
        check.addr = m.addr;
        if (!readRoms(check) || check.gen != hdr[1] || check.count != n) return false;
        if (memcmp(m.rom, check.rom, n * 8) || memcmp(m.line, check.line, n)) {
            m.needRom = true;
            return true;
        }
        m.gen = check.gen;
    }
    if (n == 0) return true;
    uint16_t t[TEMPS_MODULE_DEV_MAX];
    for (uint8_t attempt = 0; attempt < 2; ++attempt) {
        if (_mb->readInputRegisters(m.addr, TM_REG_TEMP, t, n) != 0) return false;
        uint16_t after[4] = {};
        const uint32_t checkAt = millis();
        if (_mb->readInputRegisters(m.addr, TM_REG_COUNT, after, words) != 0 ||
            after[0] != hdr[0] || after[1] != hdr[1]) return false;
        // При смене выборки посреди кадра один раз перечитываем её целиком.
        if (m.timed && hdr[2] != after[2]) {
            hdr[2] = after[2];
            continue;
        }
        m.expired = m.timed && ((after[2] & 1U) || after[3] >= BnTemperatureSample::maxAgeMs);
        m.sampledAt = m.timed ? checkAt - after[3] : started;
        m.token = m.timed ? (uint32_t(m.addr) << 16) | after[2] : started;
        for (uint8_t i = 0; i < n; i++) m.temp[i] = m.expired ? 0x7FFF : (int16_t)t[i];
        return true;
    }
    return false;
}

bool SensorHub::readRoms(Mod& m) {
    uint16_t hdr[2];
    if (_mb->readInputRegisters(m.addr, TM_REG_COUNT, hdr, 2) != 0) return false;
    uint8_t n = hdr[0] > TEMPS_MODULE_DEV_MAX ? TEMPS_MODULE_DEV_MAX : (uint8_t)hdr[0];
    uint16_t w[64];
    for (uint8_t first = 0; first < n; first += 16) {                   // по 16 датчиков (64 регистра) за раз
        uint8_t cnt = (n - first) > 16 ? 16 : (n - first);
        if (_mb->readInputRegisters(m.addr, TM_REG_ROM + first * 4, w, cnt * 4) != 0) return false;
        for (uint8_t i = 0; i < cnt; i++)
            for (uint8_t b = 0; b < 4; b++) { m.rom[first + i][b * 2] = w[i * 4 + b] >> 8; m.rom[first + i][b * 2 + 1] = w[i * 4 + b] & 0xFF; }
    }
    for (uint8_t first = 0; first < n; first += 32) {                  // линии (для перехода с примера)
        uint8_t cnt = (n - first) > 32 ? 32 : (n - first);
        if (_mb->readInputRegisters(m.addr, TM_REG_LINE + first, w, cnt) != 0) return false;
        for (uint8_t i = 0; i < cnt; i++) m.line[first + i] = (uint8_t)w[i];
    }
    uint16_t hdr2[2];                                                   // список не поменялся, пока читали?
    if (_mb->readInputRegisters(m.addr, TM_REG_COUNT, hdr2, 2) != 0 || hdr2[0] != hdr[0] || hdr2[1] != hdr[1]) return false;
    m.count = n; m.gen = hdr[1]; m.needRom = false;
    for (uint8_t i = n; i < TEMPS_MODULE_DEV_MAX; i++) m.temp[i] = 0x7FFF;
    return true;
}

bool SensorHub::migrateLegacy(const Mod& m) {
    bool changed = false;
    for (uint8_t s = 0; s < SENSOR_COUNT; s++) {
        const uint8_t* a = _addr[s];
        if (!(a[0] == 0x28 && a[1] == 0x4C && a[2] == m.addr && !a[4] && !a[5] && !a[6] && a[3] < LEGACY_TEMPS_CHANNELS)) continue;
        const uint8_t ch = a[3];
        int found = -1;
        for (uint8_t i = 0; i < m.count && found < 0; i++) {
            if (ch > 0) { if (memcmp(m.rom[i], LEGACY_CH_ROM[ch - 1], 8) == 0) found = i; continue; }
            if (m.line[i] != LEGACY_BOILER_LINE) continue;
            bool known = false;
            for (uint8_t k = 0; k < 5; k++) if (memcmp(m.rom[i], LEGACY_CH_ROM[k], 8) == 0) known = true;
            if (!known) found = i;
        }
        if (found < 0) continue;
        memcpy(_addr[s], m.rom[found], 8);
        Serial.printf("[SENS] слот %u: канал %u прежней прошивки -> ", s, ch); printAddr(_addr[s]); Serial.println();
        changed = true;
    }
    if (changed) saveTable();
    return changed;
}

bool SensorHub::lookup(const uint8_t* a, float& t, const Mod** source) const {
    for (uint8_t k = 0; k < _modCount; k++) {
        const Mod& m = _mod[k];
        if (!m.ok || m.fails || m.needRom) continue;
        for (uint8_t i = 0; i < m.count; i++) {
            if (memcmp(m.rom[i], a, 8) != 0) continue;
            if (source) *source = &m;
            if (m.temp[i] == (int16_t)0x7FFF) return false;
            t = m.temp[i] / 100.0f;
            return true;
        }
    }
    return false;
}

void SensorHub::readAll() {
    for (uint8_t k = 0; k < _modCount; k++) {
        Mod& m = _mod[k];
        if (readModule(m)) { m.fails = 0; m.ok = true; }
        else if (++m.fails >= 3) { m.ok = false; m.fails = 3; }      // 3 промаха подряд (~6 с) - модуль молчит
    }
    for (int i = 0; i < SENSOR_COUNT; i++) {
        if (isEmptyAddr(_addr[i])) { resetSlotCache(i); continue; }
        float t;
        const Mod* src = nullptr;
        if (lookup(_addr[i], t, &src) && t >= -55.0f && t <= 125.0f)
            _samples[i].accept(t, src->token, src->sampledAt, millis());
        else
            _samples[i].reject(src && src->expired ? SampleState::Expired : SampleState::Invalid);
    }
    for (uint8_t j = 0; j < _newCount; j++) {
        float t;
        _newTemp[j] = (lookup(_new[j], t) && t != 85.0f) ? t : NAN;
    }
}

float SensorHub::getTemp(int8_t idx) const {
    return isAssigned(idx) ? _samples[idx].temperature(millis()) : NAN;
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

void SensorHub::rebuildFound() {
    uint8_t n = 0;
    for (uint8_t k = 0; k < _modCount; k++) {
        const Mod& m = _mod[k];
        if (m.needRom && m.gen == 0xFFFF && !m.legacy) continue;          // адреса ещё ни разу не прочитаны
        for (uint8_t i = 0; i < m.count && n < SENSOR_MAX_FOUND; i++) {
            if (!validDs18Addr(m.rom[i])) continue;
            memcpy(_found[n++], m.rom[i], 8);
        }
    }
    _foundCount = n;
    rebuildNew();
}

// Один шаг: дочитать адреса у модуля, у которого изменился список датчиков
// (не больше одного модуля за вызов - шина не занимается надолго).
void SensorHub::discoveryStep(unsigned long nowMs) {
#if SENSOR_DISCOVERY_ENABLED
    // Фоновая сверка по очереди. Не помечать соседние модули недоступными.
    if (_modCount && nowMs - _lastRomCheckMs >= SENSOR_DISCOVERY_PERIOD_MS / _modCount) {
        _lastRomCheckMs = nowMs;
        Mod& next = _mod[_romCursor++ % _modCount];
        if (next.ok && !next.legacy && !next.needRom) {
            Mod check{};
            check.addr = next.addr;
            if (readRoms(check) && (check.count != next.count || check.gen != next.gen ||
                memcmp(next.rom, check.rom, check.count * 8) || memcmp(next.line, check.line, check.count)))
                next.needRom = true;
        }
    }
    for (uint8_t k = 0; k < _modCount; k++) {
        Mod& m = _mod[k];
        if (m.legacy) { m.needRom = false; continue; }             // у прежней прошивки адреса постоянные
        if (!m.needRom || !m.ok) continue;
        uint16_t oldGen = m.gen; uint8_t oldCount = m.count; uint8_t old[TEMPS_MODULE_DEV_MAX][8];
        memcpy(old, m.rom, sizeof(old));
        if (readRoms(m)) {
            if (migrateLegacy(m)) { for (uint8_t s = 0; s < SENSOR_COUNT; s++) resetSlotCache(s); rebuildFound(); }
            else if (oldGen == 0xFFFF || m.count != oldCount || memcmp(old, m.rom, sizeof(old)) != 0) rebuildFound();
        }
        return;
    }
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
