#pragma once

#include <stddef.h>
#include <stdint.h>

namespace heating {

// Port owns the UART exclusively. Its read, write and busy checks never wait.
template <typename Port>
class RtuMaster {
public:
  explicit RtuMaster(Port& port) : _port(port) {}

  void begin(uint32_t baud, uint8_t gateway, uint8_t relayBoard) {
    _charUs = (10000000u + baud - 1) / baud;  // 8N1
    _frameGapUs = (35000000u + baud - 1) / baud;
    _gateway.address = gateway;
    _relay.address = relayBoard;
  }

  uint8_t readCoils(uint8_t id, uint16_t address, bool* values, uint16_t count) {
    return readBits(id, 1, address, values, count);
  }
  uint8_t readDiscreteInputs(uint8_t id, uint16_t address, bool* values, uint16_t count) {
    return readBits(id, 2, address, values, count);
  }
  uint8_t readHoldingRegisters(uint8_t id, uint16_t address, uint16_t* values, uint16_t count) {
    return readRegisters(id, 3, address, values, count);
  }
  uint8_t readInputRegisters(uint8_t id, uint16_t address, uint16_t* values, uint16_t count) {
    return readRegisters(id, 4, address, values, count);
  }
  uint8_t writeSingleCoil(uint8_t id, uint16_t address, bool value) {
    return writeSingle(id, 5, address, value ? 0xFF00 : 0);
  }
  uint8_t writeSingleHoldingRegister(uint8_t id, uint16_t address, uint16_t value) {
    return writeSingle(id, 6, address, value);
  }
  uint8_t writeMultipleHoldingRegisters(uint8_t id, uint16_t address, const uint16_t* values, uint16_t count,
                                         bool auxiliary = false) {
    if (!values) return InvalidBuffer;
    if (count == 0 || count > 123) return InvalidCount;
    Frame frame(id, 16, address, count);
    frame.bytes[6] = uint8_t(2 * count);
    for (uint16_t i = 0; i < count; ++i) putWord(frame.bytes + 7 + 2 * i, values[i]);
    return exchange(frame, uint16_t(7 + 2 * count), 8, 0, auxiliary);
  }
  // Auxiliary N4D3E16 commands respect heating backoff but never set or clear it.
  uint8_t readAuxHolding(uint8_t id, uint16_t address, uint16_t& value) {
    Frame frame(id, 3, address, 1);
    const uint8_t error = exchange(frame, 6, 7, 2, true);
    if (!error) value = word(frame.bytes + 3);
    return error;
  }
  // Input samples may arrive later than relay acknowledgements. Limit this to
  // one bounded transaction per poll; never change the relay peer's backoff.
  uint8_t readAuxInputs(uint8_t id, uint16_t address, uint16_t* values, uint8_t count) {
    if (!values || !count || count > 16) return InvalidCount;
    Frame frame(id, 3, address, count);
    const uint8_t error = exchange(frame, 6, 5 + 2 * count, 2 * count, true, 150000u);
    if (!error) for (uint8_t i = 0; i < count; ++i) values[i] = word(frame.bytes + 3 + 2 * i);
    return error;
  }
  uint8_t writeAuxHolding(uint8_t id, uint16_t address, uint16_t value) {
    Frame frame(id, 6, address, value);
    return exchange(frame, 6, 8, 0, true);
  }
  uint8_t getExceptionResponse() const { return _exception; }
  uint32_t gatewayFailures() const { return _gateway.failures; }
  uint32_t relayFailures() const { return _relay.failures; }

private:
  // Keep the caller-visible error codes used by the existing firmware.
  enum Error : uint8_t {
    Ok = 0, InvalidAddress = 1, InvalidBuffer = 2, InvalidCount = 3, Timeout = 4,
    BadFrame = 5, BadCrc = 6, WrongAddress = 8, Exception = 9, WrongFunction = 10,
    WrongLength = 11, WrongByteCount = 12, WrongEcho = 14, RetryLater = 16, TxTimeout = 17
  };
  static constexpr uint32_t IDLE_LIMIT_US = 20000;
  static constexpr uint32_t FIRST_BYTE_LIMIT_US = 500000;
  static constexpr uint32_t GATEWAY_RETRY_US = 2000000;
  static constexpr uint32_t RELAY_RETRY_US = 250000;

  struct Peer {
    uint8_t address = 0;
    uint32_t nextProbe = 0;
    uint32_t failures = 0;
    bool waiting = false;
  };
  struct Frame {
    uint8_t bytes[256];
    uint8_t address;
    uint8_t function;
    uint16_t start;
    uint16_t value;
    Frame(uint8_t id, uint8_t fc, uint16_t reg, uint16_t val)
        : address(id), function(fc), start(reg), value(val) {
      bytes[0] = id;
      bytes[1] = fc;
      putWord(bytes + 2, reg);
      putWord(bytes + 4, val);
    }
  };

  Port& _port;
  uint32_t _charUs = 1042;
  uint32_t _frameGapUs = 3646;
  Peer _gateway;
  Peer _relay;
  uint8_t _exception = 0;

  static void putWord(uint8_t* dst, uint16_t value) {
    dst[0] = uint8_t(value >> 8);
    dst[1] = uint8_t(value);
  }
  static uint16_t word(const uint8_t* src) {
    return uint16_t((uint16_t(src[0]) << 8) | src[1]);
  }
  static uint16_t crc(const uint8_t* data, uint16_t size) {
    uint16_t result = 0xFFFF;
    for (uint16_t i = 0; i < size; ++i) {
      result ^= data[i];
      for (uint8_t bit = 0; bit < 8; ++bit)
        result = (result & 1) ? uint16_t((result >> 1) ^ 0xA001) : uint16_t(result >> 1);
    }
    return result;
  }
  static bool due(uint32_t now, uint32_t deadline) {
    return int32_t(now - deadline) >= 0;
  }

  uint8_t readBits(uint8_t id, uint8_t fc, uint16_t address, bool* values, uint16_t count) {
    if (!values) return InvalidBuffer;
    if (count == 0 || count > 2000) return InvalidCount;
    Frame frame(id, fc, address, count);
    const uint16_t packed = (count + 7) / 8;
    const uint8_t error = exchange(frame, 6, uint16_t(5 + packed), uint8_t(packed));
    if (error == Ok)
      for (uint16_t i = 0; i < count; ++i) values[i] = (frame.bytes[3 + i / 8] >> (i % 8)) & 1;
    return error;
  }
  uint8_t readRegisters(uint8_t id, uint8_t fc, uint16_t address, uint16_t* values, uint16_t count) {
    if (!values) return InvalidBuffer;
    if (count == 0 || count > 125) return InvalidCount;
    Frame frame(id, fc, address, count);
    const uint8_t error = exchange(frame, 6, uint16_t(5 + 2 * count), uint8_t(2 * count));
    if (error == Ok)
      for (uint16_t i = 0; i < count; ++i) values[i] = word(frame.bytes + 3 + 2 * i);
    return error;
  }
  uint8_t writeSingle(uint8_t id, uint8_t fc, uint16_t address, uint16_t value) {
    Frame frame(id, fc, address, value);
    return exchange(frame, 6, 8, 0);
  }

  uint8_t exchange(Frame& frame, uint16_t length, uint16_t expected, uint8_t byteCount, bool auxiliary = false, uint32_t auxWaitUs = 150000u) {
    _exception = 0;
    if (frame.address == 0 || frame.address > 247) return InvalidAddress;
    Peer* peer = frame.address == _gateway.address ? &_gateway :
                 frame.address == _relay.address ? &_relay : nullptr;
    if (peer && peer->waiting && !due(_port.nowUs(), peer->nextProbe)) return RetryLater;
    const uint16_t checksum = crc(frame.bytes, length);
    frame.bytes[length++] = uint8_t(checksum);
    frame.bytes[length++] = uint8_t(checksum >> 8);
    // uint8_t(Timeout): gcc 13 с -Wextra не допускает смешения enum и int в тернарнике
    const uint8_t error = transmit(frame.bytes, length) ? receive(frame, expected, byteCount, auxiliary ? auxWaitUs : FIRST_BYTE_LIMIT_US) : uint8_t(auxiliary ? TxTimeout : Timeout);
    if (peer && !auxiliary) {
      // An exception is a valid reply. Unsupported optional registers do not take a device offline.
      peer->waiting = error != Ok && error != Exception;
      if (peer->waiting) {
        ++peer->failures;
        peer->nextProbe = _port.nowUs() + (peer == &_gateway ? GATEWAY_RETRY_US : RELAY_RETRY_US);
      }
    }
    return error;
  }

  bool transmit(const uint8_t* data, uint16_t length) {
    uint32_t lastActivity = _port.nowUs();
    const uint32_t idleDeadline = lastActivity + IDLE_LIMIT_US;
    while (true) {
      const uint32_t now = _port.nowUs();
      if (due(now, idleDeadline)) return false;
      if (_port.read() != -1 || _port.txBusy()) lastActivity = now;
      else if (now - lastActivity >= _frameGapUs) break;
    }

    uint16_t offset = 0;
    const uint32_t txDeadline = _port.nowUs() + (length + 4u) * _charUs + IDLE_LIMIT_US;
    while (offset < length || _port.txBusy()) {
      if (due(_port.nowUs(), txDeadline)) return false;
      _port.read();  // discard local echo while the transmitter is active
      if (offset < length && _port.tryWrite(data[offset])) ++offset;
    }
    // Let the receiver finish any local echo; peers must respect the longer RTU frame gap.
    const uint32_t echoDeadline = _port.nowUs() + _charUs;
    while (!due(_port.nowUs(), echoDeadline)) _port.read();
    return true;
  }

  uint8_t receive(Frame& frame, uint16_t expected, uint8_t byteCount, uint32_t firstByteLimit) {
    uint32_t lastByte = _port.nowUs();
    uint32_t deadline = lastByte + firstByteLimit;
    uint16_t length = 0;
    while (true) {
      const uint32_t now = _port.nowUs();
      if (due(now, deadline)) return length == 0 ? Timeout : BadFrame;
      const int byte = _port.read();
      if (byte < -1) return BadFrame;
      if (byte >= 0) {
        if (length == 0) deadline = now + (expected + 8u) * _charUs + IDLE_LIMIT_US;
        if (length == sizeof(frame.bytes)) return WrongLength;
        frame.bytes[length++] = uint8_t(byte);
        lastByte = now;
      } else if (length != 0 && now - lastByte >= _frameGapUs) {
        break;
      }
    }
    if (length < 5) return WrongLength;
    const uint16_t checksum = crc(frame.bytes, length - 2);
    if (frame.bytes[length - 2] != uint8_t(checksum) ||
        frame.bytes[length - 1] != uint8_t(checksum >> 8)) return BadCrc;
    if (frame.bytes[0] != frame.address) return WrongAddress;
    if (frame.bytes[1] == (frame.function | 0x80) && length == 5) {
      _exception = frame.bytes[2];
      return Exception;
    }
    if (frame.bytes[1] != frame.function) return WrongFunction;
    if (length != expected) return WrongLength;
    if (frame.function <= 4) return frame.bytes[2] == byteCount ? Ok : WrongByteCount;
    return word(frame.bytes + 2) == frame.start && word(frame.bytes + 4) == frame.value ? Ok : WrongEcho;
  }
};

}  // namespace heating
