#pragma once
#include "Arduino.h"
// Файловая система в памяти.
struct FsData { std::map<std::string, std::vector<uint8_t>> files; };
extern FsData g_fs;
class File {
public:
  File() {}
  File(const std::string& p, bool w) : _p(p), _w(w), _ok(true) { if (w) g_fs.files[p].clear(); }
  explicit operator bool() const { return _ok; }
  size_t read(uint8_t* b, size_t n) { auto& v = g_fs.files[_p]; size_t k = std::min(n, v.size() - _pos); memcpy(b, v.data() + _pos, k); _pos += k; return k; }
  size_t write(const uint8_t* b, size_t n) { auto& v = g_fs.files[_p]; v.insert(v.end(), b, b + n); return n; }
  void close() {}
private:
  std::string _p; bool _w = false, _ok = false; size_t _pos = 0;
};
struct LittleFSClass {
  bool begin() { return true; }
  bool format() { g_fs.files.clear(); return true; }
  bool exists(const char* p) { return g_fs.files.count(p) > 0; }
  bool remove(const char* p) { return g_fs.files.erase(p) > 0; }
  bool rename(const char* a, const char* b) { if (!exists(a)) return false; g_fs.files[b] = g_fs.files[a]; g_fs.files.erase(a); return true; }
  File open(const char* p, const char* m) { if (m[0] == 'r' && !exists(p)) return File(); return File(p, m[0] == 'w'); }
};
extern LittleFSClass LittleFS;
