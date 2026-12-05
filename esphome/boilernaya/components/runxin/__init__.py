import esphome.codegen as cg
import esphome.config_validation as cv
from esphome import pins
from esphome.components import binary_sensor, sensor, text_sensor
from esphome.const import (
    CONF_ID,
    CONF_PIN,
    ENTITY_CATEGORY_DIAGNOSTIC,
    STATE_CLASS_MEASUREMENT,
    STATE_CLASS_TOTAL_INCREASING,
)

AUTO_LOAD = ["sensor", "text_sensor", "binary_sensor"]

runxin_ns = cg.esphome_ns.namespace("runxin")
RunxinComponent = runxin_ns.class_("RunxinComponent", cg.Component)

# числовые сенсоры
CONF_REMAINING_VOLUME = "remaining_volume"
CONF_FLOW_RATE = "flow_rate"
CONF_TOTAL_USED = "total_used"
CONF_REGEN_STAGE_NUMBER = "regen_stage_number"
CONF_STAGE_REMAINING = "stage_remaining"
CONF_CHECKSUM_ERRORS = "checksum_errors"
# текстовые
CONF_DISPLAY = "display"
CONF_SCREEN = "screen"
CONF_VALVE_TIME = "valve_time"
CONF_REGEN_START_TIME = "regen_start_time"
CONF_REGEN_STAGE = "regen_stage"
CONF_RAW = "raw"
CONF_BUTTONS = "buttons"
CONF_KEY_OUT = "key_out"
# бинарные
CONF_REGENERATING = "regenerating"
CONF_KEYPAD_LOCKED = "keypad_locked"
CONF_MENU_ACTIVE = "menu_active"
CONF_DATA_OK = "data_ok"
# сканер кнопок
CONF_KEY_PROBES = "key_probes"
CONF_KEY_CAPTURE = "key_capture"
CONF_MODEL = "model"

import json as _json
import os as _os

_PROFILES = _os.path.join(_os.path.dirname(__file__), "profiles")


def _models():
    try:
        return sorted(f[:-5] for f in _os.listdir(_PROFILES) if f.endswith(".json"))
    except OSError:
        return ["f63p3"]

CONFIG_SCHEMA = cv.Schema(
    {
        cv.GenerateID(): cv.declare_id(RunxinComponent),
        cv.Required(CONF_PIN): pins.internal_gpio_input_pin_schema,
        cv.Optional(CONF_REMAINING_VOLUME): sensor.sensor_schema(
            unit_of_measurement="m³",
            accuracy_decimals=2,
            device_class="volume_storage",
            state_class=STATE_CLASS_MEASUREMENT,
            icon="mdi:water-check",
        ),
        cv.Optional(CONF_FLOW_RATE): sensor.sensor_schema(
            unit_of_measurement="m³/h",
            accuracy_decimals=2,
            device_class="volume_flow_rate",
            state_class=STATE_CLASS_MEASUREMENT,
            icon="mdi:water-pump",
        ),
        cv.Optional(CONF_TOTAL_USED): sensor.sensor_schema(
            unit_of_measurement="m³",
            accuracy_decimals=2,
            device_class="water",
            state_class=STATE_CLASS_TOTAL_INCREASING,
            icon="mdi:water",
        ),
        cv.Optional(CONF_REGEN_STAGE_NUMBER): sensor.sensor_schema(
            accuracy_decimals=0,
            icon="mdi:numeric",
        ),
        cv.Optional(CONF_STAGE_REMAINING): sensor.sensor_schema(
            unit_of_measurement="min",
            accuracy_decimals=1,
            icon="mdi:timer-sand",
        ),
        cv.Optional(CONF_CHECKSUM_ERRORS): sensor.sensor_schema(
            accuracy_decimals=0,
            state_class=STATE_CLASS_TOTAL_INCREASING,
            entity_category=ENTITY_CATEGORY_DIAGNOSTIC,
            icon="mdi:alert-circle-outline",
        ),
        cv.Optional(CONF_DISPLAY): text_sensor.text_sensor_schema(icon="mdi:monitor"),
        cv.Optional(CONF_SCREEN): text_sensor.text_sensor_schema(icon="mdi:view-carousel"),
        cv.Optional(CONF_VALVE_TIME): text_sensor.text_sensor_schema(icon="mdi:clock-outline"),
        cv.Optional(CONF_REGEN_START_TIME): text_sensor.text_sensor_schema(icon="mdi:clock-start"),
        cv.Optional(CONF_REGEN_STAGE): text_sensor.text_sensor_schema(icon="mdi:sync"),
        cv.Optional(CONF_RAW): text_sensor.text_sensor_schema(
            entity_category=ENTITY_CATEGORY_DIAGNOSTIC, icon="mdi:code-brackets"
        ),
        cv.Optional(CONF_KEY_OUT): pins.internal_gpio_output_pin_schema,
        cv.Optional(CONF_BUTTONS): text_sensor.text_sensor_schema(icon="mdi:gesture-tap-button"),
        cv.Optional(CONF_REGENERATING): binary_sensor.binary_sensor_schema(icon="mdi:sync"),
        cv.Optional(CONF_KEYPAD_LOCKED): binary_sensor.binary_sensor_schema(icon="mdi:lock"),
        cv.Optional(CONF_MENU_ACTIVE): binary_sensor.binary_sensor_schema(icon="mdi:wrench"),
        cv.Optional(CONF_DATA_OK): binary_sensor.binary_sensor_schema(
            device_class="connectivity", entity_category=ENTITY_CATEGORY_DIAGNOSTIC
        ),
        # модель клапана: профиль components/runxin/profiles/<модель>.json (экран и кнопки)
        cv.Optional(CONF_MODEL, default="f63p3"): cv.All(cv.string_strict, cv.one_of(*_models(), lower=True)),
        cv.Optional(CONF_KEY_PROBES): cv.All(cv.ensure_list(pins.internal_gpio_input_pin_schema), cv.Length(max=3)),
        # 0 - статус, 1 - DATA, 2..4 - K1..K3, 5 - HIGH, 6 - LOW, 7 - необычные импульсы, 8 - аналог
        cv.Optional(CONF_KEY_CAPTURE): cv.All(
            cv.ensure_list(text_sensor.text_sensor_schema(entity_category=ENTITY_CATEGORY_DIAGNOSTIC, icon="mdi:keyboard")),
            cv.Length(max=11),
        ),
    }
).extend(cv.COMPONENT_SCHEMA)

SENSORS = [
    CONF_REMAINING_VOLUME,
    CONF_FLOW_RATE,
    CONF_TOTAL_USED,
    CONF_REGEN_STAGE_NUMBER,
    CONF_STAGE_REMAINING,
    CONF_CHECKSUM_ERRORS,
]
TEXT_SENSORS = [
    CONF_DISPLAY,
    CONF_SCREEN,
    CONF_VALVE_TIME,
    CONF_REGEN_START_TIME,
    CONF_REGEN_STAGE,
    CONF_RAW,
    CONF_BUTTONS,
]
BINARY_SENSORS = [CONF_REGENERATING, CONF_KEYPAD_LOCKED, CONF_MENU_ACTIVE, CONF_DATA_OK]


async def to_code(config):
    var = cg.new_Pvariable(config[CONF_ID])
    await cg.register_component(var, config)

    cg.add(var.set_model(config[CONF_MODEL]))
    # сканер кнопок на ESP32 пишет импульсы аппаратным приёмником RMT - драйвер ESP-IDF нужно включить
    try:
        from esphome.core import CORE
        from esphome.components import esp32

        if CORE.is_esp32:
            esp32.include_builtin_idf_component("esp_driver_rmt")
    except (ImportError, AttributeError):
        pass
    pin = await cg.gpio_pin_expression(config[CONF_PIN])
    cg.add(var.set_pin(pin))

    for key in SENSORS:
        if key in config:
            s = await sensor.new_sensor(config[key])
            cg.add(getattr(var, f"set_{key}_sensor")(s))
    for key in TEXT_SENSORS:
        if key in config:
            s = await text_sensor.new_text_sensor(config[key])
            cg.add(getattr(var, f"set_{key}_text")(s))
    for key in BINARY_SENSORS:
        if key in config:
            s = await binary_sensor.new_binary_sensor(config[key])
            cg.add(getattr(var, f"set_{key}_binary")(s))
    for p in config.get(CONF_KEY_PROBES, []):
        cg.add(var.add_key_probe(await cg.gpio_pin_expression(p)))
    for i, conf in enumerate(config.get(CONF_KEY_CAPTURE, [])):
        cg.add(var.set_key_capture_text(i, await text_sensor.new_text_sensor(conf)))
    if CONF_KEY_OUT in config:
        cg.add(var.set_key_out(await cg.gpio_pin_expression(config[CONF_KEY_OUT])))
