#pragma once
// =======================================================================
//  v6.9: адреса и выводы, которые можно поменять из Home Assistant
//  (приложение «Бойлерная» -> Настройки отопления -> «Адреса и выводы»).
//
//  Что можно менять:
//    - адрес платы гальваноразвязки (реле) на шине RS-485;
//    - выводы RP2040 для RS-485 (UART1: TX = GP4/8/20/24, RX = GP5/9/21/25);
//    - вывод шины датчиков DS18B20 (1-Wire).
//  Адрес ESP (0x10) не меняется: через него приходят сами команды.
//
//  БЕЗОПАСНОСТЬ (нельзя «окирпичить» связь):
//    1. Новые значения пишутся в /hw_try.dat, RP перезагружается.
//    2. При загрузке /hw_try.dat переименовывается в /hw_trial.dat и
//       значения применяются «на пробу».
//    3. Если за HW_TRIAL_MS после загрузки есть связь и с платой реле, и с ESP,
//       значения становятся постоянными (/hw.dat), пробный файл удаляется.
//    4. Нет связи - пробный файл удаляется и RP перезагружается со старыми
//       значениями. Если RP перезагрузится во время пробы (например, пропало
//       питание), при следующей загрузке проба тоже отменяется.
// =======================================================================
#include <Arduino.h>
#include <ModbusRTUMaster.h>

#define HW_TRIAL_MS        120000UL   // сколько ждать связи с новыми значениями
#define REG_HWCMD_BASE     0x05A0     // ESP -> RP: 0 счётчик команды, 1 адрес реле, 2 TX, 3 RX, 4 вывод 1-Wire
#define REG_HWCMD_COUNT    5
#define REG_HWSTAT_BASE    0x05B0     // RP -> ESP: 0 магия 0xC1D0, 1 адрес реле, 2 адрес ESP, 3 TX, 4 RX,
                                      //            5 вывод 1-Wire, 6 состояние, 7 результат последней команды
#define REG_HWSTAT_COUNT   8
#define HW_MAGIC_VALUE     0xC1D0

// состояние (REG_HWSTAT + 6)
#define HW_STATE_NORMAL    0
#define HW_STATE_TRIAL     1   // идёт проба новых значений
#define HW_STATE_REVERTED  2   // прошлая проба не удалась, вернулись к старым
// результат команды (REG_HWSTAT + 7)
#define HW_RES_NONE        0
#define HW_RES_APPLYING    1   // принято, перезагрузка
#define HW_RES_INVALID     2   // недопустимые значения
#define HW_RES_SAME        3   // ничего не изменилось
#define HW_RES_CONFIRMED   4   // новые значения проверены и сохранены

struct HwValues {
  uint8_t ioAddr;
  uint8_t txPin;
  uint8_t rxPin;
  uint8_t owPin;     // МОДУЛЬНАЯ СИСТЕМА: адрес модуля температур на шине (имя поля - как в классической)
};

class HwConfig {
public:
  // До Serial2.begin(): читает /hw.dat (или заводские значения из config.h) и пробу.
  void begin();
  const HwValues& v() const { return _v; }
  uint8_t espAddr() const;
  // Раз в несколько секунд: команда из HA, подтверждение/откат пробы, статус в ESP.
  void poll(ModbusRTUMaster& mb, bool ioOk, bool espOk, unsigned long nowMs);
  static bool valid(const HwValues& h);
  bool trial() const { return _trial; }
private:
  HwValues _v{};
  uint8_t  _state = HW_STATE_NORMAL;
  uint8_t  _result = HW_RES_NONE;
  bool     _trial = false;
  uint16_t _lastSeq = 0xFFFF;   // 0xFFFF = ещё не читали (первое чтение - только запомнить)
  unsigned long _rebootAtMs = 0;
  static bool load(const char* path, HwValues& out);
  static bool save(const char* path, const HwValues& h);
};

extern HwConfig HW;
