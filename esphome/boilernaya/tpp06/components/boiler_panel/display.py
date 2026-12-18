import esphome.codegen as cg
import esphome.config_validation as cv
from esphome.components import display
from esphome.const import CONF_ID, PLATFORM_HOST
from . import Framebuffer


def display_metadata(config):
    display.add_metadata(config[CONF_ID], 320, 480, byte_order="little_endian")
    return config


CONFIG_SCHEMA = cv.All(
    display.FULL_DISPLAY_SCHEMA.extend({
        cv.GenerateID(): cv.declare_id(Framebuffer),
        cv.Optional("simulation", default=False): cv.boolean,
    }),
    cv.only_on(PLATFORM_HOST),
    display_metadata,
)


async def to_code(config):
    var = cg.new_Pvariable(config[CONF_ID])
    await display.register_display(var, config)
    cg.add(var.set_simulation(config["simulation"]))
