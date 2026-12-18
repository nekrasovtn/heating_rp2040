"""Independent Linux panel component for ESPHome."""
import esphome.codegen as cg
import esphome.config_validation as cv
from esphome.components import display, font, lvgl, time
from esphome.components.lvgl import defines as lv_defines
from esphome.const import CONF_ID, PLATFORM_HOST

DEPENDENCIES = ["host", "api", "lvgl"]
AUTO_LOAD = ["font", "time"]

panel_ns = cg.esphome_ns.namespace("boiler_panel")
Panel = panel_ns.class_("Panel", cg.Component)
Framebuffer = panel_ns.class_("Framebuffer", display.Display, cg.PollingComponent)

METRIC = cv.Schema({
    cv.Required("key"): cv.string,
    cv.Required("entity"): cv.string,
    cv.Optional("attribute", default=""): cv.string,
})
ZONE = cv.Schema({
    cv.Required("name"): cv.string,
    cv.Required("entity"): cv.string,
    cv.Optional("power_entity", default=""): cv.string,
    cv.Optional("air_entity", default=""): cv.string,
    cv.Optional("floor_entity", default=""): cv.string,
    cv.Optional("min", default=15): cv.float_,
    cv.Optional("max", default=32): cv.float_,
    cv.Optional("step", default=0.1): cv.positive_float,
    cv.Optional("boiler", default=False): cv.boolean,
})
TARGET = cv.Schema({
    cv.Required("name"): cv.string,
    cv.Required("entity"): cv.string,
})


def enable_widgets(config):
    lv_defines.add_lv_use("label", "arc", "bar", "image")
    keys = [metric["key"] for metric in config["metrics"]]
    if len(set(keys)) != len(keys):
        raise cv.Invalid("Metric keys must be unique")
    for zone in config["zones"]:
        if zone["min"] >= zone["max"]:
            raise cv.Invalid("Zone minimum must be lower than maximum")
    return config


CONFIG_SCHEMA = cv.All(
    cv.Schema({
        cv.GenerateID(): cv.declare_id(Panel),
        cv.Required("lvgl_id"): cv.use_id(lvgl.LvglComponent),
        cv.Required("display_id"): cv.use_id(Framebuffer),
        cv.Required("clock_id"): cv.use_id(time.RealTimeClock),
        cv.Required("font_small"): cv.use_id(font.Font),
        cv.Required("font_normal"): cv.use_id(font.Font),
        cv.Required("font_medium"): cv.use_id(font.Font),
        cv.Required("font_large"): cv.use_id(font.Font),
        cv.Required("font_clock"): cv.use_id(font.Font),
        cv.Optional("simulation", default=False): cv.boolean,
        cv.Optional("arm_toolchain", default=False): cv.boolean,
        cv.Optional("relay_control", default=False): cv.boolean,
        cv.Optional("timezone_label", default=""): cv.string,
        cv.Required("metrics"): cv.ensure_list(METRIC),
        cv.Required("zones"): cv.All(cv.ensure_list(ZONE), cv.Length(min=1, max=8)),
        cv.Optional("button_targets", default=[]): cv.ensure_list(TARGET),
        cv.Optional("salt_button", default=""): cv.string,
        cv.Optional("vent_modes", default=[]): cv.ensure_list(cv.string),
    }).extend(cv.COMPONENT_SCHEMA),
    cv.only_on(PLATFORM_HOST),
    enable_widgets,
)


async def to_code(config):
    cg.add_build_flag("-Wl,--wrap=settimeofday,--wrap=__settimeofday64")
    cg.add_define("USE_HOMEASSISTANT_TIMEZONE")
    if config["arm_toolchain"]:
        from .arm_toolchain import configure_arm_toolchain
        configure_arm_toolchain()
    else:
        cg.add_build_flag("-latomic")
    panel = cg.new_Pvariable(config[CONF_ID])
    await cg.register_component(panel, config)
    for key in ("lvgl_id", "display_id", "clock_id", "font_small", "font_normal",
                "font_medium", "font_large", "font_clock"):
        cg.add(getattr(panel, "set_" + key)(await cg.get_variable(config[key])))
    for key in ("simulation", "relay_control", "timezone_label", "salt_button"):
        cg.add(getattr(panel, "set_" + key)(config[key]))
    for metric in config["metrics"]:
        cg.add(panel.add_metric(metric["key"], metric["entity"], metric["attribute"]))
    for zone in config["zones"]:
        cg.add(panel.add_zone(zone["name"], zone["entity"], zone["power_entity"],
                              zone["air_entity"], zone["floor_entity"],
                              zone["min"], zone["max"], zone["step"], zone["boiler"]))
    for target in config["button_targets"]:
        cg.add(panel.add_target(target["name"], target["entity"]))
    for mode in config["vent_modes"]:
        cg.add(panel.add_vent_mode(mode))
