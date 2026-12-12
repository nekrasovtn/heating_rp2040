#pragma once

#ifdef BOILERNAYA_BUS_TEST
#include <ModbusRTUMaster.h>
using HeatingBus = ModbusRTUMaster;
#else
#include <BoilernayaRs485.h>
#endif
