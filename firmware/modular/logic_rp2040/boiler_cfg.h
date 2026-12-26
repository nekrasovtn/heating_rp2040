#pragma once
// =======================================================================
//  v7.2 (модульная): КОТЁЛ И УЧЁТ ЭНЕРГИИ - меняется из приложения «Бойлерная»
//  (Настройки отопления -> «Котёл и учёт энергии»), хранится в /boiler.dat.
//
//  Управление котлом:
//    1 - через модуль OpenTherm (адрес 56): «запрос тепла» -> разрешение отопления;
//    0 - без модуля OpenTherm: только реле «запрос тепла» из карты выходов
//        (сухой контакт на клеммы комнатного термостата котла). Модуль не опрашивается.
//  Учёт энергии (сколько тепла отдал котёл, кВт·ч - для «Энергия: отопление/ГВС»
//  и теплопотерь дома):
//    электрокотёл      - время запроса тепла × ступень 3/6/9 кВт (как раньше);
//    газ, OpenTherm    - пока горит пламя: P = Pmin + (Pmax-Pmin)·m, где m - оценка модуляции
//                        по разнице «уставка котла - температура воды» (Mizudo отдаёт по
//                        OpenTherm только пламя, температуру и уставку, модуляцию - нет);
//    газ, косвенный    - время запроса тепла × Pmax × средняя загрузка;
//    у газа всё умножается на поправку k (считает HA по показаниям газового счётчика).
//  Отопление/ГВС делятся по положению НАШЕГО трёхходового клапана (клапан котла не используется).
//
//  Обмен с ESP:
//    ESP -> RP (RP читает) 0x0610: 0 счётчик команды, 1 топливо (0 электро, 1 газ),
//          2 управление (0 реле, 1 OpenTherm), 3 учёт (0 косвенный, 1 OpenTherm),
//          4 Pmin×10 кВт, 5 Pmax×10 кВт, 6 загрузка %, 7 поправка k×1000
//    RP -> ESP (RP пишет) 0x0618: 0 магия 0xB01A, 1 результат, 2..8 как команда 1..7,
//          9 связь OT, 10 пламя, 11 вода ×10, 12 уставка котла ×10, 13 модуляция %,
//          14 мощность сейчас ×10 кВт, 15-16 горелка отопление, с (lo,hi), 17-18 горелка ГВС, с,
//          19-20 пусков горелки (lo,hi)
// =======================================================================
#include <Arduino.h>
#include "heating_bus.h"
#include "control.h"

#define REG_BOILCMD_BASE   0x0610
#define REG_BOILCMD_COUNT  8
#define REG_BOILSTAT_BASE  0x0618
#define REG_BOILSTAT_COUNT 21
#define BOIL_MAGIC         0xB01A
#define BOIL_RES_NONE      0
#define BOIL_RES_APPLIED   1
#define BOIL_RES_INVALID   2
#define BOIL_RES_SAME      3
#define BOIL_MOD_BAND_K    10.0f    // на сколько градусов ниже уставки котёл уже горит на полную

class OtLink;

struct BoilerSettings {
  uint8_t  fuel;      // 0 электро, 1 газ
  uint8_t  ctrl;      // 0 реле, 1 модуль OpenTherm
  uint8_t  method;    // 0 косвенный, 1 OpenTherm
  uint16_t pmin10;    // кВт ×10
  uint16_t pmax10;
  uint8_t  load;      // %
  uint16_t k1000;     // поправка ×1000
};

class BoilerCfg {
public:
  void begin();                                   // после LittleFS
  const BoilerSettings& s() const { return _s; }
  bool otEnabled() const { return _s.ctrl == 1; }
  // Каждый шаг управления: оценка мощности, наработка горелки. Возвращает
  // мощность котла сейчас (кВт тепла) для EnergyMeter; electricKw - ступень электрокотла.
  float update(const SystemState& st, const OtLink& ot, float electricKw, unsigned long nowMs);
  bool heating() const { return _on; }            // котёл сейчас греет (для счётчика энергии)
  // Раз в несколько секунд: команда из HA, статус в ESP.
  void poll(HeatingBus& mb, uint8_t espAddr, const OtLink& ot);
  static bool valid(const BoilerSettings& b);
private:
  BoilerSettings _s{};
  uint8_t  _result = BOIL_RES_NONE;
  uint16_t _lastSeq = 0xFFFF;
  bool     _on = false, _prevFlame = false, _prevKnown = false;
  uint8_t  _prevValve = 2;
  float    _kw = 0, _mod = NAN;
  double   _secHeat = 0, _secDhw = 0;
  uint32_t _starts = 0;
  uint32_t _savedHeat = 0, _savedDhw = 0, _savedStarts = 0;
  unsigned long _lastMs = 0, _lastSaveMs = 0;
  bool save();
};

extern BoilerCfg BOILER;
