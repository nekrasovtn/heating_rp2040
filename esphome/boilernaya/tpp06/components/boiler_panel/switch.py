import esphome.codegen as cg
import esphome.config_validation as cv
from esphome.components import switch
from esphome.const import CONF_ID
from . import Panel, panel_ns

PanelRelay = panel_ns.class_("PanelRelay", switch.Switch, cg.Component)

CONFIG_SCHEMA = switch.switch_schema(PanelRelay).extend({
    cv.Required("panel_id"): cv.use_id(Panel),
    cv.Required("channel"): cv.int_range(min=1, max=3),
}).extend(cv.COMPONENT_SCHEMA)


async def to_code(config):
    var = cg.new_Pvariable(config[CONF_ID])
    await switch.register_switch(var, config)
    await cg.register_component(var, config)
    panel = await cg.get_variable(config["panel_id"])
    cg.add(var.set_panel(panel, config["channel"] - 1))
