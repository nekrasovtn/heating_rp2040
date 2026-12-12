#pragma once

#include "rtu_master.h"
#include <hardware/gpio.h>
#include <hardware/uart.h>
#include <pico/time.h>

namespace heating {

class PicoUart {
public:
  void begin(uint8_t tx, uint8_t rx, uint32_t baud) {
    uart_init(uart1, baud);
    uart_set_format(uart1, 8, 1, UART_PARITY_NONE);
    gpio_set_function(tx, GPIO_FUNC_UART);
    gpio_set_function(rx, GPIO_FUNC_UART);
    gpio_pull_up(rx);
  }
  uint32_t nowUs() const { return time_us_32(); }
  bool txBusy() const { return uart_get_hw(uart1)->fr & UART_UARTFR_BUSY_BITS; }
  bool tryWrite(uint8_t byte) {
    if (!uart_is_writable(uart1)) return false;
    uart_get_hw(uart1)->dr = byte;
    return true;
  }
  int read() {
    if (!uart_is_readable(uart1)) return -1;
    const uint32_t value = uart_get_hw(uart1)->dr;
    if (value & (UART_UARTDR_OE_BITS | UART_UARTDR_BE_BITS | UART_UARTDR_PE_BITS | UART_UARTDR_FE_BITS)) {
      uart_get_hw(uart1)->rsr = 0;
      return -2;
    }
    return int(value & UART_UARTDR_DATA_BITS);
  }
};

}  // namespace heating

using HeatingBus = heating::RtuMaster<heating::PicoUart>;
