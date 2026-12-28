"""Compile the ESPHome sensor diagnostics lambdas against an in-memory Modbus frame."""
from pathlib import Path
import re
import subprocess
import tempfile
import textwrap

root = Path(__file__).resolve().parents[2]
yaml = (root / "esphome/boilernaya/heating.yaml").read_text()


def block(start, end):
    return textwrap.dedent(yaml.split(start, 1)[1].split(end, 1)[0])


registers = block("      - address: 0x0750", "      - address: 0x0690")
assert "return 0xD501;" in registers
addresses = re.findall(r"address: 0x([0-9A-F]{4})", registers)
assert [int(a, 16) for a in addresses] == list(range(0x760, 0x7CC))
writer = registers.split("write_lambda: |-", 1)[1].split("- {<<:", 1)[0]
report = block("# Последний снимок RP.", "\n  - interval: 10s").split("- lambda: |-", 1)[1]
held = block('name: "SN Удержание температуры"', "\n  - platform: template").split("lambda: |-", 1)[1]
lock = block("          auto lockZone =", "\n  # ==== НОВОЕ (п.2/п.4)")
source = """
#include <cassert>
#include <cmath>
#include <cstdint>
#include <string>
float g_return_temp, g_supply_temp, g_boiler_temp;
#define id(x) x
uint32_t now = 1234;
uint32_t millis() { return now; }
uint32_t sensor_health_ms = 0, sensor_mask_ms = 1234;
uint16_t sensor_health[108]{}, g_zone_sensor_mask = 0, g_fw_rp_ver = 747, g_sens_slot_addr[76]{};
struct Sensor {
    std::string state;
    unsigned updates = 0;
    void publish_state(std::string s) { state = s; ++updates; }
} sensors[18];
namespace esphome::climate {
struct Climate {
    std::string preset = "Комбинированный";
    std::string get_custom_preset() { return preset; }
    Climate& make_call() { return *this; }
    Climate& set_preset(const char* v) { preset = v; return *this; }
    void perform() {}
} zones[7];
}
"""
for i in range(18):
    assert f'name: "SN Диагностика {i}"' in yaml
    source += f"auto *sensor_diag_{i} = &sensors[{i}];\n"
for i in range(1, 8):
    source += f"float g_zone{i}_floor = NAN, g_zone{i}_air = NAN, g_zone{i}_ctrl = NAN;\n"
    source += f"auto *zone{i}_climate = &esphome::climate::zones[{i-1}];\n"
source += "bool writeReg(uint16_t address, uint16_t x) {" + writer + "}\n"
source += "void publish() {" + report + "}\n"
source += "std::string hold() {" + held + "}\n"
source += "void presets() { auto lockZone =" + lock + "}\n"
source += """
int main() {
    uint16_t data[108]{};
    data[48] = (5u << 12) | (32 << 6) | 2;
    data[49] = 2;
    data[50] = 1;
    data[51] = 3;
    data[52] = 2;
    data[53] = 20;
    for (int i = 0; i < 107; ++i) assert(writeReg(0x760 + i, data[i]));
    publish();
    assert(sensors[8].state == "Нет диагностики RP");
    assert(writeReg(0x7CB, 0));
    publish();
    assert(sensors[7].state == "Не назначен");
    assert(sensors[8].state == "Последнее значение · сбои 2/32 · спасено повтором 65539 · потери 131092 · подряд 2");
    publish();
    assert(sensors[8].updates == 2);
    writeReg(0x790, (7u << 12) | (32 << 6) | 8);
    publish();
    assert(sensors[8].state.find("Нестабильно · Восстановление") == 0);
    g_zone7_floor = 25.5f;
    g_zone_sensor_mask = 1 << 6;
    assert(hold() == "Z7 пол");
    g_sens_slot_addr[32] = 0x2800;
    presets();
    assert(zone7_climate->preset == "Комбинированный");
    g_sens_slot_addr[32] = 0;
    presets();
    assert(zone7_climate->preset == "Воздух");
    g_zone_sensor_mask |= 0x4000;
    assert(hold() == "Нет");
    now += 30000;
    publish();
    assert(sensors[8].state == "Нет диагностики RP" && hold() == "Нет связи с RP");
    assert(std::isnan(g_zone7_floor));
}
"""
with tempfile.TemporaryDirectory() as work:
    exe = Path(work) / "sensor_gateway"
    subprocess.run(["g++", "-std=c++17", "-x", "c++", "-", "-o", str(exe)], input=source, text=True, check=True)
    subprocess.run([exe], check=True)
print("ESPHome: sensor counters, stale data, preset retention and hold labels passed")
