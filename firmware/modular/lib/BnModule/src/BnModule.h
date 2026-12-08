#pragma once
// =======================================================================
//  Модульная система «Бойлерная»: общая часть модулей на шине RS-485.
//
//  * BnSlave  - Modbus RTU slave (функции 1,2,3,4,5,6,15,16), без delay().
//  * паспорт модуля - input registers 0xFF00..0xFF07 (одинаковый у всех модулей);
//  * приём прошивки - holding 0xFE00.. (команда, куски), статус в input 0xFE80..
//    Файл пишется штатным Updater (LittleFS + загрузчик arduino-pico), MD5
//    проверяется, при ошибке модуль остаётся на старой прошивке.
//  * служебные настройки модуля (адрес на шине и т.п.) - holding 0xFD00..,
//    применяются «на пробу» так же, как адреса/выводы классического RP2040.
//
//  Регистры самого модуля (температуры, реле, котёл...) модуль отдаёт
//  через обработчик BnRegs - см. пример в модуле температур.
// =======================================================================
#include <Arduino.h>

// ---------- паспорт (input) ----------
#define BN_REG_PASSPORT      0xFF00
#define BN_PASSPORT_COUNT    8
#define BN_MAGIC             0x424E      // "BN"
// типы модулей
#define BN_TYPE_LOGIC        1
#define BN_TYPE_TEMPS        2
#define BN_TYPE_OPENTHERM    3
#define BN_TYPE_RELAY        4
#define BN_TYPE_SCREEN       5
#define BN_TYPE_THERMOSTAT   6
#define BN_TYPE_GATEWAY      7

// флаги ошибок модуля (паспорт, регистр 4)
#define BN_ERR_SMALL_FS      0x8000   // область FS меньше 256 КБ: обновление по шине невозможно
                                      // (прошито из Arduino IDE без «Flash Size: 2MB (Sketch: 1.5MB, FS: 512KB)»)
#define BN_FS_MIN_BYTES      (256UL * 1024UL)
uint32_t bnFsBytes();                 // размер области FS этой прошивки, байт

// ---------- приём прошивки ----------
#define BN_REG_FWCTL         0xFE00   // holding: 0 cmd (1=начать, 2=отмена), 1 session, 2-3 размер, 4-11 MD5
#define BN_FWCTL_COUNT       12
#define BN_REG_FWCHUNK       0xFE10   // holding: 0 session, 1-2 смещение, 3 длина (байт), 4.. данные
#define BN_FW_CHUNK_WORDS    64
#define BN_FWCHUNK_COUNT     (4 + BN_FW_CHUNK_WORDS)
#define BN_REG_FWSTAT        0xFE80   // input: 0-1 нужное смещение, 2 состояние, 3 ошибка, 4 прогресс ‰, 5 session, 6 версия
#define BN_FWSTAT_COUNT      7
enum BnFwState : uint8_t { BN_FW_IDLE = 0, BN_FW_RECV = 1, BN_FW_VERIFY = 2, BN_FW_REBOOT = 3, BN_FW_ERROR = 4,
                           BN_FW_SELF = 5 };   // 5 - модуль сам качает файл (ESP32 по WiFi), мастер только ждёт

// ---------- служебные настройки ----------
#define BN_REG_SVC           0xFD00   // holding: 0 счётчик команды, 1 новый адрес на шине, 2.. по модулю
#define BN_SVC_COUNT         8
#define BN_REG_SVCSTAT       0xFD80   // input: 0 адрес, 1 состояние пробы, 2 результат, 3.. по модулю
#define BN_SVCSTAT_COUNT     8

// Регистры модуля. Вернуть false = такого регистра нет (мастер получит ошибку 02).
class BnRegs {
public:
  virtual bool readInput(uint16_t addr, uint16_t& v)    { (void)addr; (void)v; return false; }
  virtual bool readHolding(uint16_t addr, uint16_t& v)  { (void)addr; (void)v; return false; }
  virtual bool writeHolding(uint16_t addr, uint16_t v)  { (void)addr; (void)v; return false; }
  virtual bool readCoil(uint16_t addr, bool& v)         { (void)addr; (void)v; return false; }
  virtual bool writeCoil(uint16_t addr, bool v)         { (void)addr; (void)v; return false; }
  virtual bool readDiscrete(uint16_t addr, bool& v)     { (void)addr; (void)v; return false; }
  // Конец пакетной записи (FC 15/16) - удобно применять блок целиком.
  virtual void writeDone(uint16_t first, uint16_t count) { (void)first; (void)count; }
  virtual ~BnRegs() {}
};

struct BnModuleInfo {
  uint16_t type;          // BN_TYPE_*
  uint16_t fwVersion;     // 701 = 7.0.1
  uint16_t channels;      // сколько каналов данных (датчиков, реле...)
};

class BnSlave {
public:
  // de = вывод управления передатчиком RS-485 (-1, если модуль сам переключает направление).
  void begin(HardwareSerial& port, uint32_t baud, uint8_t address, BnRegs* regs, const BnModuleInfo& info, int de = -1);
  void poll();                               // вызывать как можно чаще
  uint8_t address() const { return _addr; }
  void setAddress(uint8_t a) { _addr = a; }
  unsigned long lastRequestMs() const { return _lastReqMs; }   // когда мастер последний раз обращался к нам
  uint16_t errorFlags = 0;                   // флаги ошибок модуля - уходят в паспорт
  uint16_t settingsCrc = 0;                  // CRC настроек модуля - уходит в паспорт
  bool fwBusy() const { return _fwState == BN_FW_RECV || _fwState == BN_FW_VERIFY || _fwState == BN_FW_REBOOT || _fwState == BN_FW_SELF; }
  // служебная команда (BN_REG_SVC): модуль получает новые значения через этот колбэк
  void (*onService)(const uint16_t* regs, uint8_t count) = nullptr;
  uint16_t svcStat[BN_SVCSTAT_COUNT] = {0};  // модуль заполняет статус служебных настроек
  // Модуль с WiFi может скачать прошивку сам (быстрее шины): вернуть true - и дальше сообщать
  // fwSelfProgress()/fwSelfDone(). fwSelfDone(false, 0) - не вышло, принять файл по шине.
  bool (*onFwStart)(uint32_t size, const char* md5) = nullptr;
  void fwSelfProgress(uint32_t off);
  void fwSelfDone(bool ok, uint8_t err);
  uint16_t fwSession() const { return _fwSession; }
private:
  bool onFwStartSkip = false;
  void handleFrame(uint8_t* f, uint16_t n);
  void reply(const uint8_t* f, uint16_t n);
  void exception(uint8_t fc, uint8_t code);
  bool rdInput(uint16_t a, uint16_t& v);
  bool rdHolding(uint16_t a, uint16_t& v);
  bool wrHolding(uint16_t a, uint16_t v);
  void fwCommit(uint16_t first, uint16_t count);
  void fwStep();
  static uint16_t crc16(const uint8_t* d, uint16_t n);

  HardwareSerial* _port = nullptr;
  BnRegs* _regs = nullptr;
  BnModuleInfo _info{};
  uint8_t  _addr = 0;
  int      _de = -1;
  uint32_t _charUs = 1042;
  uint8_t  _buf[256];
  uint16_t _len = 0;
  unsigned long _lastByteUs = 0, _lastReqMs = 0;
  // прошивка
  uint16_t _fwCtl[BN_FWCTL_COUNT] = {0};
  uint16_t _fwChunk[BN_FWCHUNK_COUNT] = {0};
  uint8_t  _fwState = BN_FW_IDLE, _fwErr = 0;
  uint16_t _fwSession = 0;
  uint32_t _fwSize = 0, _fwOff = 0;
  bool     _fwChunkReady = false, _fwStartReq = false;
  unsigned long _fwLastProgressMs = 0, _fwRebootAtMs = 0;
  uint16_t _svc[BN_SVC_COUNT] = {0};
};
