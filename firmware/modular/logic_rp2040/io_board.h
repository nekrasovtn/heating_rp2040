#pragma once
#include <Arduino.h>
#include <ModbusRTUMaster.h>
#include "config.h"

// Интерфейс к плате гальванической развязки (16 DO / 16 DI) по RS485/Modbus RTU.
//
// РЕЛЕ (DO): пишем через writeSingleHoldingRegister(addr, channel, value),
//   value = 0x0100 (ON) / 0x0200 (OFF)  -- подтверждено рабочим тестом.
// После записи делаем readback (readHoldingRegisters того же регистра),
// если плата поддерживает чтение своего текущего состояния - сверяем.
// Если ваша плата не поддерживает readback данного регистра, readback
// просто не будет использоваться для верификации (см. IO_BOARD_SUPPORTS_READBACK).
#define IO_BOARD_SUPPORTS_READBACK   1

class IoBoard {
public:
    explicit IoBoard(ModbusRTUMaster& modbus);

    // Установить состояние одного выхода (канал 1..16). Возвращает true при успехе.
    bool setOutput(uint8_t channel, bool on);

    // Текущее известное (последнее применённое и подтверждённое) состояние канала.
    bool getKnownState(uint8_t channel) const;

    // Счётчик подряд идущих неудачных обменов с платой (для FAULT_BIT_IO_BOARD_COMM).
    uint16_t consecutiveFailures() const { return _failCount; }
    bool isLinkHealthy() const { return _failCount < MODBUS_RETRY_COUNT; }
    bool probe();                                         // v6.9: проверить связь с платой
    unsigned long lastOkMs() const { return _lastOkMs; }  // когда последний раз плата ответила

private:
    ModbusRTUMaster& _modbus;
    unsigned long _lastOkMs = 0;
    uint16_t _knownMask = 0;      // бит = 1, если канал включен (по нашим данным)
    uint16_t _failCount = 0;

    bool writeChannelRaw(uint8_t channel, bool on);
    bool readChannelRaw(uint8_t channel, bool& outOn);
};
