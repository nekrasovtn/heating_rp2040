#pragma once
#include "Arduino.h"
// Мастер Modbus RTU поверх «провода»: формирует настоящие пакеты с CRC и ждёт
// ответа, «прокручивая» ведомых (функция g_pumpSlaves) - как будто идёт время.
extern void g_pumpSlaves();
typedef uint8_t ModbusRTUMasterError;
class ModbusRTUMaster {
public:
  explicit ModbusRTUMaster(Stream& s, int = -1, int = -1) : _s((HardwareSerial&)s) {}
  void setTimeout(unsigned long) {}
  void begin(unsigned long, uint32_t = 0) {}
  uint8_t readCoils(uint8_t id, uint16_t a, bool* b, uint16_t q) { return rdBits(id, 1, a, b, q); }
  uint8_t readDiscreteInputs(uint8_t id, uint16_t a, bool* b, uint16_t q) { return rdBits(id, 2, a, b, q); }
  uint8_t (*gateway)(uint16_t, uint16_t*, uint16_t) = nullptr;
  uint8_t readHoldingRegisters(uint8_t id, uint16_t a, uint16_t* b, uint16_t q) {
    return gateway ? gateway(a, b, q) : rdRegs(id, 3, a, b, q);
  }
  uint8_t readInputRegisters(uint8_t id, uint16_t a, uint16_t* b, uint16_t q) { return rdRegs(id, 4, a, b, q); }
  uint8_t writeSingleCoil(uint8_t id, uint16_t a, bool v) { uint8_t f[6] = {id, 5, (uint8_t)(a >> 8), (uint8_t)a, (uint8_t)(v ? 0xFF : 0), 0}; return tx(f, 6, 6, nullptr); }
  uint8_t writeSingleHoldingRegister(uint8_t id, uint16_t a, uint16_t v) { uint8_t f[6] = {id, 6, (uint8_t)(a >> 8), (uint8_t)a, (uint8_t)(v >> 8), (uint8_t)v}; return tx(f, 6, 6, nullptr); }
  uint8_t writeMultipleCoils(uint8_t id, uint16_t a, bool* b, uint16_t q) {
    if (!q || q > 1968) return 7;
    const auto bytes = (uint8_t)((q + 7) / 8);
    std::vector<uint8_t> f = {id, 15, (uint8_t)(a >> 8), (uint8_t)a, (uint8_t)(q >> 8), (uint8_t)q, bytes};
    f.resize(7 + bytes);
    for (uint16_t i = 0; i < q; ++i) if (b[i]) f[7 + i / 8] |= 1U << (i % 8);
    return tx(f.data(), f.size(), 6, nullptr);
  }
  uint8_t (*gatewayWrite)(uint16_t, uint16_t*, uint16_t) = nullptr;
  uint8_t writeMultipleHoldingRegisters(uint8_t id, uint16_t a, uint16_t* b, uint16_t q, bool = false) {
    if (gatewayWrite) return gatewayWrite(a,b,q);
    std::vector<uint8_t> f = {id, 16, (uint8_t)(a >> 8), (uint8_t)a, (uint8_t)(q >> 8), (uint8_t)q, (uint8_t)(q * 2)};
    for (uint16_t i = 0; i < q; i++) { f.push_back(b[i] >> 8); f.push_back(b[i] & 0xFF); }
    return tx(f.data(), f.size(), 6, nullptr);
  }
  uint8_t readAuxHolding(uint8_t id, uint16_t address, uint16_t& value) {
    return readHoldingRegisters(id, address, &value, 1);
  }
  uint8_t readAuxInputs(uint8_t id, uint16_t address, uint16_t* values, uint8_t count) {
    return readHoldingRegisters(id, address, values, count);
  }
  uint8_t writeAuxHolding(uint8_t id, uint16_t address, uint16_t value) {
    return writeSingleHoldingRegister(id, address, value);
  }
  uint8_t getExceptionResponse() { return _exc; }
  int transactions = 0, failures = 0;
private:
  HardwareSerial& _s; uint8_t _exc = 0;
  static uint16_t crc(const uint8_t* d, size_t n) { uint16_t c = 0xFFFF; for (size_t i = 0; i < n; i++) { c ^= d[i]; for (int b = 0; b < 8; b++) c = (c & 1) ? (c >> 1) ^ 0xA001 : c >> 1; } return c; }
  uint8_t tx(const uint8_t* f, size_t n, size_t expect, std::vector<uint8_t>* out) {
    transactions++;
    std::vector<uint8_t> p(f, f + n); uint16_t c = crc(f, n); p.push_back(c & 0xFF); p.push_back(c >> 8);
    _s.write(p.data(), p.size());
    std::vector<uint8_t> r;
    for (int t = 0; t < 100; t++) {                       // до 100 мс ожидания ответа
      g_nowUs += 1000; g_pumpSlaves();
      while (_s.available()) r.push_back(_s.read());
      if (r.size() >= 5 && (r[1] & 0x80)) break;
      if (r.size() >= expect + 2) break;
    }
    g_nowUs += 5000; g_pumpSlaves();                      // пауза после пакета
    if (r.size() < 5) { failures++; return 4; }
    uint16_t rc = crc(r.data(), r.size() - 2);
    if ((rc & 0xFF) != r[r.size() - 2] || (rc >> 8) != r[r.size() - 1]) { failures++; return 6; }
    if (r[1] & 0x80) { _exc = r[2]; failures++; return 9; }
    if (out) *out = r;
    return 0;
  }
  uint8_t rdRegs(uint8_t id, uint8_t fc, uint16_t a, uint16_t* b, uint16_t q) {
    uint8_t f[6] = {id, fc, (uint8_t)(a >> 8), (uint8_t)a, (uint8_t)(q >> 8), (uint8_t)q};
    std::vector<uint8_t> r; uint8_t e = tx(f, 6, 3 + q * 2, &r); if (e) return e;
    if (r[2] != q * 2) return 12;
    for (uint16_t i = 0; i < q; i++) b[i] = (r[3 + i * 2] << 8) | r[4 + i * 2];
    return 0;
  }
  uint8_t rdBits(uint8_t id, uint8_t fc, uint16_t a, bool* b, uint16_t q) {
    uint8_t f[6] = {id, fc, (uint8_t)(a >> 8), (uint8_t)a, (uint8_t)(q >> 8), (uint8_t)q};
    std::vector<uint8_t> r; uint8_t e = tx(f, 6, 3 + (q + 7) / 8, &r); if (e) return e;
    for (uint16_t i = 0; i < q; i++) b[i] = r[3 + i / 8] & (1 << (i % 8));
    return 0;
  }
};
