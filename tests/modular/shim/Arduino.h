#pragma once
// Минимальная подмена Arduino для тестов модульной системы на компьютере.
#include <cstdint>
#include <cstddef>
#include <cstring>
#include <cstdio>
#include <cmath>
#include <string>
#include <map>
#include <vector>
#include <deque>
#include <algorithm>
using std::min; using std::max;
#define F(x) (x)
#define PROGMEM
#define HIGH 1
#define LOW 0
#define OUTPUT 1
#define INPUT 0
#define SERIAL_8N1 0
#define DEC 10
#define HEX 16
extern unsigned long g_nowUs;
inline unsigned long millis() { return g_nowUs / 1000; }
inline unsigned long micros() { return g_nowUs; }
inline void delay(unsigned long ms) { g_nowUs += ms * 1000; }
inline void pinMode(int, int) {}
inline void digitalWrite(int, int) {}
inline void analogReadResolution(int) {}
inline int analogRead(int) { return 0; }
template <class T, class L, class H> inline T constrain(T x, L a, H b) { return x < (T)a ? (T)a : (x > (T)b ? (T)b : x); }
struct Print {
  template <class T> size_t print(T) { return 0; }
  template <class T> size_t print(T, int) { return 0; }
  template <class T> size_t println(T) { return 0; }
  template <class T> size_t println(T, int) { return 0; }
  size_t println() { return 0; }
  int printf(const char*, ...) { return 0; }
};
struct Stream : Print {
  virtual int available() = 0; virtual int read() = 0;
  virtual size_t write(const uint8_t* b, size_t n) = 0; virtual void flush() {}
  virtual ~Stream() {}
};
// «Провод» RS-485: всё, что пишет одна сторона, читает другая.
struct HardwareSerial : Stream {
  std::deque<uint8_t> rx; std::vector<HardwareSerial*> peers;
  int available() override { return (int)rx.size(); }
  int read() override { if (rx.empty()) return -1; int c = rx.front(); rx.pop_front(); return c; }
  size_t write(const uint8_t* b, size_t n) override { for (auto* p : peers) for (size_t i = 0; i < n; i++) p->rx.push_back(b[i]); return n; }
  void begin(unsigned long) {}
  void setTX(int) {} void setRX(int) {}
};
extern HardwareSerial Serial, Serial2;
struct Rp2040 { bool rebooted = false; void reboot() { rebooted = true; } };
extern Rp2040 rp2040;
struct String : std::string {
  String() {} String(const char* s) : std::string(s) {} String(const std::string& s) : std::string(s) {}
  String operator+(const char* o) const { return String(std::string(*this) + o); }
  operator const char*() const { return c_str(); }
};
using std::isnan; using std::isfinite;
