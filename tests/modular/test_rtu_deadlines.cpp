#include "../../firmware/libraries/BoilernayaRs485/src/rtu_master.h"

#include <cassert>
#include <cstdio>
#include <deque>
#include <vector>

namespace {

bool due(uint32_t now, uint32_t deadline) {
  return int32_t(now - deadline) >= 0;
}

void appendCrc(std::vector<uint8_t>& frame) {
  uint16_t crc = 0xFFFF;
  for (uint8_t octet : frame) {
    crc ^= octet;
    for (int bit = 0; bit < 8; ++bit) {
      const bool low = crc & 1;
      crc >>= 1;
      if (low) crc ^= 0xA001;
    }
  }
  frame.push_back(uint8_t(crc));
  frame.push_back(uint8_t(crc >> 8));
}

struct FakeUart {
  uint32_t time = 0;
  uint32_t busyUntil = 0;
  uint32_t nextNoise = 0;
  int gatewayRequests = 0;
  int relayRequests = 0;
  uint32_t replyDelay = 3800;
  bool relaySilent = false;
  bool gatewaySilent = false;
  bool noise = false;
  bool noiseAfterRequest = false;
  bool writerStuck = false;
  bool exception = false;
  bool corrupt = false;
  bool echo = false;
  std::vector<uint8_t> request;
  std::deque<std::pair<uint32_t, uint8_t>> receive;

  uint32_t nowUs() { return time += 20; }
  bool txBusy() const { return !due(time, busyUntil); }
  int read() {
    if (noise && due(time, nextNoise)) {
      nextNoise = time + 1042;
      return 0xA5;
    }
    if (receive.empty() || !due(time, receive.front().first)) return -1;
    const uint8_t octet = receive.front().second;
    receive.pop_front();
    return octet;
  }
  bool tryWrite(uint8_t octet) {
    if (writerStuck || txBusy()) return false;
    busyUntil = time + 1042;
    if (echo) receive.emplace_back(busyUntil, octet);
    request.push_back(octet);
    if (request.size() < 7) return true;
    const size_t size = request[1] == 16 ? 9 + request[6] : 8;
    if (request.size() < size) return true;
    respond();
    request.clear();
    return true;
  }

  void respond() {
    const uint8_t id = request[0];
    if (id == 16) ++gatewayRequests;
    if (id == 1) ++relayRequests;
    if (noiseAfterRequest) {
      noise = true;
      nextNoise = busyUntil + 3800;
      return;
    }
    if ((id == 16 && gatewaySilent) || (id == 1 && relaySilent)) return;

    const uint8_t fn = request[1];
    std::vector<uint8_t> frame;
    if (exception) {
      frame = {id, uint8_t(fn | 0x80), 2};
    } else if (fn <= 4) {
      const uint16_t count = (request[4] << 8) | request[5];
      const uint8_t bytes = fn <= 2 ? (count + 7) / 8 : count * 2;
      frame = {id, fn, bytes};
      for (uint8_t i = 0; i < bytes; ++i) frame.push_back(i);
    } else {
      frame.assign(request.begin(), request.begin() + 6);
    }
    appendCrc(frame);
    if (corrupt) frame.back() ^= 1;
    uint32_t ready = busyUntil + replyDelay;
    for (uint8_t octet : frame) {
      receive.emplace_back(ready, octet);
      ready += 1042;
    }
  }
};

}  // namespace

int main() {
  // An optional diagnostic frame that gets no reply must not stall normal
  // control traffic for the gateway backoff period.
  FakeUart diagnostic;
  heating::RtuMaster<FakeUart> diagBus(diagnostic);
  diagBus.begin(9600, 16, 1);
  diagnostic.gatewaySilent = true;
  uint16_t health[108] = {};
  const auto sent = diagnostic.time;
  assert(diagBus.writeMultipleHoldingRegisters(16, 0x0760, health, 108, true) == 4);
  assert(diagnostic.time - sent < 430000 && !diagBus.gatewayFailures());
  diagnostic.gatewaySilent = false;
  assert(diagBus.readHoldingRegisters(16, 0, health, 1) == 0);

  FakeUart port;
  heating::RtuMaster<FakeUart> bus(port);
  bus.begin(9600, 16, 1);
  uint16_t data[125] = {};
  port.echo = true;
  assert(bus.readHoldingRegisters(16, 0x100, data, 125) == 0);
  assert(data[0] == 0x0001 && data[124] == 0xF8F9);
  assert(bus.writeMultipleHoldingRegisters(16, 0x100, data, 123) == 0);
  assert(bus.writeSingleCoil(1, 7, true) == 0);

  port.gatewaySilent = true;
  auto start = port.time;
  assert(bus.readHoldingRegisters(16, 0, data, 1) == 4);
  assert(port.time - start < 550000);
  for (int i = 0; i < 10; ++i) {
    start = port.time;
    assert(bus.readHoldingRegisters(16, 0, data, 1) == 16);
    assert(port.time - start < 100);
    assert(bus.writeSingleHoldingRegister(1, 11, 0x0200) == 0);
  }
  assert(port.gatewayRequests == 3 && bus.gatewayFailures() == 1 && bus.relayFailures() == 0);
  port.time += 2000001;
  port.gatewaySilent = false;
  assert(bus.readHoldingRegisters(16, 0, data, 1) == 0);

  port.noise = true;
  port.nextNoise = port.time;
  start = port.time;
  assert(bus.writeSingleHoldingRegister(1, 9, 0x0100) == 4);
  assert(port.time - start <= 20100);
  assert(bus.relayFailures() == 1);
  port.time += 250001;
  port.noise = false;
  assert(bus.writeSingleHoldingRegister(1, 9, 0x0100) == 0);

  port.noiseAfterRequest = true;
  start = port.time;
  assert(bus.writeSingleHoldingRegister(1, 9, 0x0200) != 0);
  assert(port.time - start < 60000);
  port.noise = port.noiseAfterRequest = false;
  port.time += 250001;
  assert(bus.writeSingleHoldingRegister(1, 9, 0x0200) == 0);

  port.writerStuck = true;
  start = port.time;
  assert(bus.readHoldingRegisters(16, 0, data, 1) == 4);
  assert(port.time - start < 46000);
  port.writerStuck = false;

  // Unsupported optional registers return an exception without putting the peer on standby.
  port.exception = true;
  assert(bus.readHoldingRegisters(1, 0, data, 1) == 9);
  assert(bus.getExceptionResponse() == 2);
  port.exception = false;
  assert(bus.readHoldingRegisters(1, 0, data, 1) == 0);
  port.corrupt = true;
  data[0] = 1234;
  assert(bus.readHoldingRegisters(1, 0, data, 1) == 6);
  assert(data[0] == 1234);

  // Auxiliary failures on the SAME slave must leave its critical FC06 usable.
  FakeUart relay;
  heating::RtuMaster<FakeUart> isolated(relay);
  isolated.begin(9600, 16, 1);
  uint16_t bits = 0xA55A;
  for (int fault = 0; fault < 3; ++fault) {
    relay.relaySilent = fault == 0;
    relay.exception = fault == 1;
    relay.corrupt = fault == 2;
    const int expected = fault == 0 ? 4 : fault == 1 ? 9 : 6;
    start = relay.time;
    assert(isolated.readAuxHolding(1, 0x00C0, bits) == expected && bits == 0xA55A);
    assert(relay.time - start < 175000);
    assert(isolated.writeAuxHolding(1, 14, 0x0100) == expected);
    relay.relaySilent = relay.exception = relay.corrupt = false;
    assert(isolated.writeSingleHoldingRegister(1, 12, 0x0200) == 0);
    assert(isolated.relayFailures() == 0);
  }
  relay.replyDelay = 100000;
  assert(isolated.writeAuxHolding(1, 16, 0x0200) == 0);
  assert(isolated.readAuxHolding(1, 0x0070, bits) == 0);
  assert(isolated.writeSingleHoldingRegister(1, 12, 0x0200) == 0);
  uint16_t sample[3] = {};
  assert(isolated.readAuxInputs(1, 0x008E, sample, 3) == 0);
  assert(sample[0] == 1 && sample[2] == 0x0405);
  relay.relaySilent = true;
  start = relay.time;
  assert(isolated.readAuxInputs(1, 0x00C0, sample, 1) == 4);
  assert(relay.time - start < 175000);
  relay.relaySilent = false;
  relay.writerStuck = true;
  assert(isolated.readAuxInputs(1, 0x00C0, sample, 1) == 17);
  relay.writerStuck = false;
  relay.replyDelay = 3800;
  assert(isolated.writeSingleHoldingRegister(1, 12, 0x0200) == 0);
  relay.relaySilent = true;
  assert(isolated.writeSingleHoldingRegister(1, 12, 0x0200) == 4);
  relay.relaySilent = false;
  assert(isolated.readAuxHolding(1, 0x00C0, bits) == 16);
  assert(isolated.relayFailures() == 1);
  FakeUart wrap;
  wrap.time = wrap.busyUntil = UINT32_MAX - 1000;
  heating::RtuMaster<FakeUart> wrapBus(wrap);
  wrapBus.begin(9600, 16, 1);
  assert(wrapBus.readHoldingRegisters(1, 0, data, 1) == 0);
  puts("RTU: normal frames, echo, timeouts, noisy line, recovery and timer wrap passed");
}
