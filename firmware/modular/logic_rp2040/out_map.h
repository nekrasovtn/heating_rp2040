#pragma once
// =======================================================================
//  v7.1: КАРТА ВЫХОДОВ - какой выход платы реле за что отвечает.
//  Меняется из приложения «Бойлерная» (Настройки отопления -> «Выходы платы реле»).
//
//  Логика по-прежнему работает с «функциями» CH_ZONE_1..CH_VALVE3W_CLOSE
//  (config.h, номера 1..13); IoBoard переводит функцию в номер выхода платы
//  через эту карту. 0 = функция не подключена (команда просто не отправляется).
//
//  Тип платы:
//    0 - плата гальваноразвязки: holding-регистр = номер выхода, 0x0100 вкл / 0x0200 выкл;
//    1 - плата реле Modbus: катушка (coil) = номер выхода - 1.
//  Трёхходовой клапан:
//    0 - с приводом «открыть/закрыть» (два выхода, импульс на время хода);
//    1 - однопроводной: выход «на бойлер» включён, пока клапан на бойлере.
//
//  Зона от комнатного термостата: если зоне задан ВХОД платы (1..16), логика не
//  регулирует её сама, а открывает клапан зоны, пока на входе есть сигнал (запрос
//  тепла от термостата). Насосы и котёл учитывают такую зону как обычную.
//
//  Обмен с ESP:
//    ESP -> RP (RP читает) 0x05C0: 0 счётчик команды, 1..13 выходы функций, 14 тип платы, 15 тип клапана
//                          0x05F0: 0..6 входы термостатов зон 1..7 (0 = нет)
//    RP -> ESP (RP пишет)  0x05D0: 0 магия 0x0C7A, 1 результат, 2..14 выходы, 15 тип платы, 16 тип клапана,
//                          17..23 входы термостатов зон
// =======================================================================
#include <Arduino.h>
#include "heating_bus.h"

#define OUT_FUNC_COUNT      13
#define OUT_MAX_CHANNEL     16
#define REG_OUTCMD_BASE     0x05C0
#define REG_OUTCMD_COUNT    16
#define REG_OUTSTAT_BASE    0x05D0
#define REG_OUTSTAT_COUNT   24
#define REG_ZONEIN_BASE     0x05F0
#define ZONE_INPUTS         7
#define OUT_MAGIC           0x0C7A
#define OUT_RES_NONE        0
#define OUT_RES_APPLIED     1
#define OUT_RES_INVALID     2   // номер выхода вне 0..16 или один выход на две функции
#define OUT_RES_SAME        3
#define OUT_RES_SAVE_FAIL   4

#define OUT_PROTO_GALVANIC  0
#define OUT_PROTO_COILS     1
#define OUT_VALVE_TWO_WIRE  0
#define OUT_VALVE_SINGLE    1

class IoBoard;

class OutMap {
public:
  void begin();                                        // /outputs.dat или заводская карта
  uint8_t ch(uint8_t func) const { return (func >= 1 && func <= OUT_FUNC_COUNT) ? _ch[func - 1] : 0; }
  // Two bits per output 14..16: 0 disabled, 1..3 selects DI14..16.
  uint8_t mirrorInput(uint8_t channel) const {
    if (channel < 14 || channel > 16) return 0;
    const uint8_t source = (_mirrors >> ((channel - 14) * 2)) & 3;
    return source ? 13 + source : 0;
  }
  bool hasMirrors() const { return _mirrors != 0; }
  uint8_t proto() const { return _proto; }
  uint8_t valveMode() const { return _valve; }
  uint8_t zoneInput(uint8_t zone) const { return zone < ZONE_INPUTS ? _in[zone] : 0; }   // 0 = зона регулируется логикой
  // Раз в несколько секунд: команда из HA и статус в ESP. io - чтобы выключить старые выходы.
  void poll(HeatingBus& mb, uint8_t espAddr, IoBoard& io);
private:
  uint8_t _mirrors = 0;
  uint8_t _ch[OUT_FUNC_COUNT];
  uint8_t _in[ZONE_INPUTS] = {0};
  uint8_t _proto = OUT_PROTO_GALVANIC, _valve = OUT_VALVE_TWO_WIRE, _result = OUT_RES_NONE;
  uint16_t _lastSeq = 0xFFFF;
  void defaults();
  bool load();
  bool save();
};

extern OutMap OUT;

struct SystemState;
void applyZoneInputs(SystemState& st, IoBoard& io);
