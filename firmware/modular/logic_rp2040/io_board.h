#pragma once
#include <Arduino.h>
#include "heating_bus.h"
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
    explicit IoBoard(HeatingBus& modbus);

    // Установить состояние ФУНКЦИИ (CH_ZONE_1..CH_VALVE3W_CLOSE). v7.1: номер выхода
    // платы берётся из карты выходов (out_map.h); функция без выхода - ничего не шлём.
    bool setOutput(uint8_t func, bool on);
    bool outputApplied(uint8_t func, bool on) const;
    void pollOutputs();
    void allOff();                                        // v7.1: выключить всё (смена карты выходов)
    // v7.1: входы платы (запросы комнатных термостатов). pollInputs - раз в ~1 с, если есть зоны со входами.
    void pollInputs();
    void serviceMirror();
    bool writeMirror(uint8_t channel, bool on);
    // critical=false (зеркала 14-16): неудача не роняет здоровье связи - необязательная
    // функция не должна флагать «Связь с платой» и блокировать отопление.
    bool writeVerifiedChannel(uint8_t channel, bool on);
    // v7.3.6: подтверждённая сдача выхода перед сменой карты. Верифицированная запись,
    // при отказе сверки/ответа - сырая доводка; false только когда шина не отвечает.
    bool releaseChannel(uint8_t channel);
    bool input(uint8_t ch) const { return ch >= 1 && ch <= 16 && (_inMask & (1u << (ch - 1))); }
    bool inputKnown(uint8_t ch) const { (void)ch; return _inOk; }

    // Текущее известное (последнее применённое и подтверждённое) состояние выхода платы.
    bool getKnownState(uint8_t channel) const;

    // Счётчик подряд идущих неудачных обменов с платой (для FAULT_BIT_IO_BOARD_COMM).
    uint16_t consecutiveFailures() const { return _failCount; }
    bool isLinkHealthy() const {
      return _haveResponse && _failCount < MODBUS_RETRY_COUNT &&
             millis() - _lastOkMs <= MODBUS_COMM_FAULT_TIMEOUT_MS;
    }
    bool probe();                                         // v6.9: проверить связь с платой
    unsigned long lastOkMs() const { return _lastOkMs; }  // когда последний раз плата ответила

private:
    HeatingBus& _modbus;
    unsigned long _lastOkMs = 0;
    uint32_t _knownMask = 0;      // бит = 1, если выход включен (по нашим данным)
    uint32_t _knownValid = 0;
    uint32_t _withoutReadback = 0;
    unsigned long _lastOutputPollMs = 0;
    bool _haveResponse = false;
    uint8_t _polledOutput = 0;
    uint16_t _inMask = 0;
    bool     _inOk = false;
    uint8_t  _inFails = 0;     // бит = 1, если состояние выхода известно (после allOff - нет)
    uint16_t _failCount = 0;
    // v7.3.6: зеркала 14-16 и обучение «канал нельзя читать назад»
    unsigned long _mirrorLastTryMs[3] = {0, 0, 0};
    bool _useInputRegisters = false;
    uint8_t _nextMirror = 14;
    uint8_t _pendingMirrors = 0;
    bool _lastMirrorTarget[3] = {};
    uint8_t  _mirrorFails[3] = {0, 0, 0};
    uint8_t  _readFails[16] = {0};   // подряд неудач сверки при прошедшей записи (выходы 1..16)
    unsigned long _ioLastLogMs = 0;
    void ioLog(const char* msg, uint8_t channel = 0, uint8_t err = 0);   // редкий лог проблем io

    bool writeChannelRaw(uint8_t channel, bool on);
    uint8_t readChannelRaw(uint8_t channel, bool& outOn);
    bool readbackUnsupported(uint8_t error) const;
    void markResponse();
    void markFailure(uint32_t mask);
};
