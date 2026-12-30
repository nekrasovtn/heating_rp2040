// HA contract for C3H3-AI/ha-lixiang 1.8.14. Only bind an exact, registered
// platform, device, route and domain. Titles and entity_ids can be renamed.
// Android reads local APK assets. HA serves versioned images alongside the web app.
const li9Image = name => LI9_IMAGES[name] || name;
const LiVehicle = (() => {
  const seats = ["fl", "fr", "sl", "sr", "tl", "tr"];
  const seatKey = (i, sign) => "fan_seat_" + seats[i] + (sign < 0 ? "_vent" : "_heat");
  const domains = {
    sensor: [
      "battery_level",
      "fuel_level",
      "inside_temp",
      "charge_limit",
      "charge_status",
      "charge_power",
      "charge_current_ac",
      "charge_voltage_ac",
      "ogc_charge_current",
      "ogc_charge_voltage",
      "charge_remain_time",
      "tire_fl",
      "tire_fr",
      "tire_rl",
      "tire_rr"
    ],
    binary_sensor: ["charge_gun_ac", "charge_gun_dc"],
    lock: ["lock_central"],
    number: ["num_charge_limit"],
    climate: ["climate_front"],
    switch: ["sw_wheel_heat"],
    fan: [
      "fan_wheel_heat",
      ...seats.flatMap((_, i) => (i < 4 ? [seatKey(i, 1), seatKey(i, -1)] : [seatKey(i, 1)]))
    ]
  };
  const labels = new Map(
    Object.entries({
      充电中: "Заряжается",
      充电完成: "Зарядка завершена",
      充电告警: "Ошибка зарядки",
      已停止: "Зарядка остановлена",
      已插枪: "Кабель подключён",
      未充电: "Не заряжается",
      预约充电: "По расписанию",
      电池加热: "Подогрев батареи",
      电池加热中: "Подогрев батареи",
      电池保温: "Обогрев батареи",
      电池保温中: "Обогрев батареи",
      3: "Заряжается",
      30: "Заряжается",
      130: "Зарядка завершена",
      charging: "Заряжается"
    })
  );
  function bindings(entries) {
    const cars = new Map();
    for (const entry of entries) {
      if (
        entry?.platform !== "lixiang_auto" ||
        !entry.device_id ||
        entry.disabled_by ||
        !entry.unique_id?.startsWith("lixiang_auto_")
      )
        continue;
      const id = entry.entity_id;
      const key = domains[domainOf(id)]?.find((k) => entry.unique_id.endsWith("_" + k));
      if (!key) continue;
      const prefix = entry.unique_id.slice(0, -key.length);
      const car = cars.get(entry.device_id) || { prefix, ids: {} };
      if (prefix !== car.prefix || car.ids[key]) car.ambiguous = true;
      car.ids[key] = id;
      cars.set(entry.device_id, car);
    }
    return new Map([...cars].filter(([, v]) => !v.ambiguous).map(([id, v]) => [id, v.ids]));
  }
  const number = (v) => (v == null || v === "" || !Number.isFinite(+v) ? null : +v);
  const round = (v) => Math.round(v * 10) / 10;
  const pct = (v) => (v != null && v >= 0 && v <= 100 ? Math.round(v) : null);
  const hour = 3600000;
  function minutes(v) {
    if (v == null || v <= 0) return "";
    const m = Math.ceil(v);
    return [m >= 60 ? Math.floor(m / 60) + " ч" : "", m % 60 ? (m % 60) + " мин" : ""]
      .filter(Boolean)
      .join(" ");
  }
  function demoHistory() {
    const volts = [
      234, 232, 231, 228, 228, 230, 229, 227, 229, 230, 231, 231, 229, 228, 231, 230, 231, 230, 229
    ];
    const amps = [
      0, 16, 30, 31.8, 32, 31.6, 31.9, 31.4, 31.8, 32, 31.7, 31.2, 31.9, 32, 31.3, 31.5, 31.9, 31.7, 32
    ];
    return [
      [46, 47, 48, 49, 50, 52, 53, 54, 55, 56, 58, 59, 60, 62, 63, 64, 65, 66, 68],
      volts,
      amps,
      volts.map((v, i) => round((v * amps[i]) / 1000))
    ];
  }
  return class LiVehicle {
    static async discover(app) {
      const current = app.entities,
        user = app.h.user?.id;
      const filtered = Object.entries(current).filter(
        ([, e]) => e?.platform === "lixiang_auto" && e.device_id
      );
      const ids = filtered.map(([id]) => id);
      let entries = filtered.map(([entity_id, e]) => ({ ...e, entity_id }));
      if (entries.some((e) => !e.unique_id)) {
        try {
          const result = await app.h.callWS({ type: "config/entity_registry/get_entries", entity_ids: ids });
          entries = ids.map((id) => result[id]).filter(Boolean);
        } catch {
          try {
            const all = await app.h.callWS({ type: "config/entity_registry/list" });
            const selected = new Set(ids);
            entries = all.filter((e) => selected.has(e.entity_id));
          } catch {
            entries = [];
          }
        }
      }
      if (user !== app.h.user?.id || current !== app.entities) return;
      app.liDevices = bindings(entries);
      app.defaults = null;
      for (const car of app.liCars?.values() || []) car.history = null;
      if (ids.length) {
        // The dashboard will watch every sibling of this vehicle.
        if (filtered.some(([, e]) => !e.unique_id)) app.refresh();
        if (app.modal === "add" && !app.cardCategory)
          app.sheet.querySelector(".li-options")?.replaceWith(LiVehicle.catalogNode(app));
      }
    }
    static catalogNode(app) {
      const list = document.createElement("div");
      list.className = "li-options";
      const choice = (
        device,
        caption
      ) => `<button class="catalog-tile" data-ui="choose" data-car="${esc(device)}" style="--tile:#67b4a1">
        <i><svg aria-hidden="true" viewBox="0 0 807 538">
          <image href="${li9Image("li9-look-0.webp")}" width="807" height="538"/>
        </svg></i>
        <strong>Li 9</strong><small>${esc(caption)}</small></button>`;
      list.innerHTML =
        Array.from(app.liDevices || [], ([id]) =>
          choice(id, app.devices[id]?.name_by_user || app.devices[id]?.name || "Li Auto")
        ).join("") + choice("demo", "Демо · без машины");
      return list;
    }
    static get(app, id) {
      app.liCars ??= new Map();
      if (!app.liCars.has(id)) app.liCars.set(id, new LiVehicle(app, id));
      return app.liCars.get(id);
    }
    constructor(app, id) {
      this.app = app;
      this.id = id;
      this.user = app.h.user?.id;
      this.demo = id === "demo";
      this.storeKey = "moydom.li9.v8." + this.user + "." + id;
      this.pending = new Set();
      this.views = new Set();
      if (this.demo)
        this.sim = {
          soc: 68,
          fuel: 64,
          limit: 80,
          temp: 22,
          inside: 19,
          ac: true,
          locked: true,
          plug: true,
          lights: false,
          levels: Array(6).fill(0),
          wheel: false,
          tires: [2.5, 2.6, 2.5, 2.6],
          series: demoHistory(),
          canLock: true,
          canClimate: true,
          canTemp: true,
          canWheel: true,
          targets: [80, 90, 100],
          heat: seats.map(() => true),
          vent: seats.map((_, i) => i < 4),
          min: 16,
          max: 30
        };
    }
    get ids() {
      return this.app.liDevices?.get(this.id) || {};
    }
    entity(key) {
      const id = this.ids[key],
        entry = this.app.entities[id];
      if (
        this.demo ||
        !id ||
        this.app.offline ||
        this.user !== this.app.h.user?.id ||
        entry?.platform !== "lixiang_auto" ||
        entry.device_id !== this.id
      )
        return null;
      const entity = this.app.h.states[id];
      return !entity || ["unknown", "unavailable", ""].includes(entity.state) ? null : entity;
    }
    read() {
      if (this.demo) {
        const { plug, limit } = this.sim;
        return {
          ...this.sim,
          levels: [...this.sim.levels],
          status: plug ? "Заряжается" : "Кабель отключён",
          eta: plug ? minutes({ 80: 48, 90: 88, 100: 132 }[limit]) : "",
          time: (i) => new Date((18 * 60 + i * 5) * 60000).toISOString().slice(11, 16)
        };
      }
      const state = (k) => this.entity(k)?.state;
      const unit = (k) => this.entity(k)?.attributes?.unit_of_measurement;
      const val = (k) => number(state(k));
      const on = (k) => state(k) === "on";
      const ready = (k) => ["on", "off"].includes(state(k));
      const temperature = (k) =>
        val(k) == null ? null : unit(k) === "°F" ? round(((val(k) - 32) * 5) / 9) : val(k);
      const tire = (k) => {
        const multiplier = { bar: 1, psi: 0.0689476, kPa: 0.01, Pa: 0.00001, MPa: 10 }[unit(k) || "kPa"];
        return val(k) == null || !multiplier ? null : round(val(k) * multiplier);
      };
      const dc = on("charge_gun_dc"),
        connected = dc || on("charge_gun_ac");
      const status = labels.get(state("charge_status"));
      const plug =
        connected ||
        (!ready("charge_gun_ac") &&
          !ready("charge_gun_dc") &&
          ["Заряжается", "Подогрев батареи", "Кабель подключён", "По расписанию"].includes(status));
      const climate = this.entity("climate_front"),
        ca = climate?.attributes || {};
      const min = number(ca.min_temp) ?? 16,
        max = number(ca.max_temp) ?? 30;
      const fahrenheit = min > 40;
      const celsius = (v) => (number(v) == null ? null : fahrenheit ? Math.round(((v - 32) * 5) / 9) : +v);
      const set = this.entity("num_charge_limit"),
        a = set?.attributes || {};
      // L9 exposes a number even when the JOB channel is read-only.
      // JOB_CHANNEL_REASON_ATTR comes from lixiang_auto/li_api.py.
      const readOnlyLimit = Boolean(a["只读原因"]);
      const targets = [80, 90, 100].filter(
        (n) => set && !readOnlyLimit && n >= (a.min ?? 80) && n <= (a.max ?? 100) && (n - (a.min ?? 80)) % (a.step || 1) === 0
      );
      const heat = seats.map((_, i) => ready(seatKey(i, 1))),
        vent = seats.map((_, i) => i < 4 && ready(seatKey(i, -1)));
      const levels = seats.map((_, i) => {
        for (const sign of [1, -1]) {
          const key = seatKey(i, sign);
          if (on(key))
            return (
              sign *
              Math.max(
                1,
                Math.min(3, Math.round((number(this.entity(key).attributes.percentage) || 0) * 0.03))
              )
            );
        }
        return 0;
      });
      const remaining = val("charge_remain_time");
      const keys = [
        "battery_level",
        "charge_voltage_ac",
        "charge_current_ac",
        "charge_power",
        "ogc_charge_voltage",
        "ogc_charge_current"
      ];
      const powers = unit("charge_power") === "W" ? 0.001 : 1;
      const now = Date.now();
      const data = this.history?.data || {};
      const times = Array.from({ length: 19 }, (_, i) => now - (18 - i) * 5 * 60000);
      // HA returns changes, not periodic readings. Hold a known value until
      // the next change, preserving missing and unavailable intervals.
      const columns = keys.map((k) => {
        const changes = data[this.ids[k]] || [];
        let p = 0,
          value = null;
        return times.map((time, i) => {
          while (p < changes.length && (changes[p].lu ?? changes[p].lc) * 1000 <= time)
            value = number(changes[p++].s);
          return i === 18 ? val(k) : value;
        });
      });
      const series = columns.slice(0, 4);
      times.forEach((_, i) => {
        if ((!series[1][i] || !series[2][i]) && columns[4][i] > 0 && columns[5][i] != null) {
          series[1][i] = columns[4][i];
          series[2][i] = columns[5][i];
        }
        if (series[3][i] != null) series[3][i] = round(series[3][i] * powers);
        else if (series[1][i] != null && series[2][i] != null)
          series[3][i] = round((series[1][i] * series[2][i]) / 1000);
        series[0][i] = pct(series[0][i]);
      });
      const lock = state("lock_central");
      return {
        soc: series[0][18],
        fuel: pct(val("fuel_level")),
        plug,
        lights: false,
        status:
          status && !(connected && status === "Не заряжается")
            ? status
            : connected
              ? "Кабель подключён"
              : ready("charge_gun_ac") && ready("charge_gun_dc")
                ? "Кабель отключён"
                : "Нет данных",
        eta: plug ? minutes(remaining * ({ h: 60, s: 1 / 60 }[unit("charge_remain_time")] || 1)) : "",
        limit: pct(val("num_charge_limit") ?? val("charge_limit")),
        readOnlyLimit,
        needsMesh: /LiMesh|LiNdn|\bJOB\b/i.test(a["只读原因"] || ""),
        targets,
        locked: lock !== "unlocked",
        canLock: ["locked", "unlocked"].includes(lock),
        ac: !!climate && climate.state !== "off",
        canClimate: !!climate,
        canTemp: number(ca.temperature) != null,
        min: celsius(min),
        max: celsius(max),
        temp: celsius(ca.temperature),
        fahrenheit,
        inside: temperature("inside_temp") ?? celsius(ca.current_temperature),
        levels,
        heat,
        vent,
        wheel: on("sw_wheel_heat") || on("fan_wheel_heat"),
        canWheel: ready("sw_wheel_heat") || ready("fan_wheel_heat"),
        tires: ["fr", "rr", "fl", "rl"].map((k) => tire("tire_" + k)),
        series,
        keys,
        time: (i) => new Date(times[i]).toTimeString().slice(0, 5)
      };
    }
    async loadHistory() {
      if (this.demo || this.app.offline || Date.now() - (this.history?.time || 0) < 60000) return;
      const ids = this.read()
        .keys.map((key) => this.ids[key])
        .filter(Boolean);
      if (!ids.length) return;
      const request = (this.history = { time: Date.now(), data: this.history?.data });
      try {
        request.data = await this.app.h.callWS({
          type: "history/history_during_period",
          start_time: new Date(request.time - 1.5 * hour).toISOString(),
          entity_ids: ids,
          minimal_response: true,
          no_attributes: true,
          significant_changes_only: false
        });
      } catch {
        request.error = true;
      }
      if (request === this.history) this.refresh();
    }
    refresh() {
      for (const view of this.views) view.sync();
    }
    // Both entities share one ha-lixiang coordinator. update_entity requests
    // a read for this vehicle only, even when the device name has changed.
    async requestStatus(key) {
      const { app } = this;
      if (this.demo || app.draft || app.liCars?.get(this.id) !== this || this.readingStatus) return;
      if (!key) {
        // Android may dispatch both foreground events for a single return.
        if (document.hidden || this.pending.size || Date.now() - (this.lastRead || 0) < 15000) return;
        key = this.entity("lock_central") ? "lock_central" : "climate_front";
      }
      if (!this.entity(key)) return;
      this.lastRead = Date.now();
      this.readingStatus = true;
      try {
        await app.h.callService("homeassistant", "update_entity", { entity_id: this.ids[key] });
      } catch {
        // HA may deny manual reads. Keep listening for the regular poll.
      } finally {
        this.readingStatus = false;
      }
    }
    async change(key, value) {
      const app = this.app;
      if (app.draft || this.pending.has(key) || this.user !== app.h.user?.id) return;
      if (this.demo) {
        if (key.startsWith("seat")) this.sim.levels[+key.slice(4)] = value;
        else this.sim[key] = value;
        this.refresh();
        return;
      }
      const before = this.read();
      const original = this.ids;
      if (!Object.keys(original).length) return;
      const send = async (k, service, args = {}) => {
        const id = this.ids[k];
        if (original[k] !== id || !this.entity(k) || !id || app.draft) throw Error();
        await app.h.callService(domainOf(id), service, { entity_id: id, ...args });
      };
      const fan = (k, n) =>
        n ? send(k, "set_percentage", { percentage: [0, 33, 66, 100][Math.abs(n)] }) : send(k, "turn_off");
      this.pending.add(key);
      this.refresh();
      try {
        if (key === "locked" && before.canLock && before.locked !== value)
          await send("lock_central", value ? "lock" : "unlock");
        else if (key === "temp" && before.canTemp && value >= before.min && value <= before.max)
          await send("climate_front", "set_temperature", {
            temperature: before.fahrenheit ? round(value * 1.8 + 32) : value
          });
        else if (key === "ac" && before.canClimate)
          await send("climate_front", "set_hvac_mode", { hvac_mode: value ? "auto" : "off" });
        else if (key === "limit" && before.targets.includes(value))
          await send("num_charge_limit", "set_value", { value });
        else if (key === "wheel" && before.canWheel) {
          if (["on", "off"].includes(this.entity("sw_wheel_heat")?.state))
            await send("sw_wheel_heat", value ? "turn_on" : "turn_off");
          else await fan("fan_wheel_heat", value ? 1 : 0);
        } else if (/^seat[0-5]$/.test(key) && Number.isInteger(value) && Math.abs(value) <= 3) {
          const i = +key.slice(4),
            prev = before.levels[i];
          if (prev === value) return;
          if (value && !(value > 0 ? before.heat : before.vent)[i]) return;
          if (prev * value < 0) await fan(seatKey(i, prev), 0);
          await fan(seatKey(i, value || prev), value);
        } else return;
        // ha-lixiang can read old telemetry immediately after a successful
        // command. Allow one normal poll (~60s) and request one extra read.
        const status = { locked: "lock_central", ac: "climate_front" }[key];
        const start = Date.now();
        let requested = false;
        while (this.user === app.h.user?.id && !app.offline && app.liCars?.get(this.id) === this) {
          if (status && this.ids[status] !== original[status]) return;
          const live = this.read();
          const actual = key.startsWith("seat") ? live.levels[+key.slice(4)] : live[key];
          const valid = key.startsWith("seat")
            ? !!this.entity(seatKey(+key.slice(4), value || before.levels[+key.slice(4)]))
            : {
                locked: live.canLock,
                ac: live.canClimate,
                wheel: live.canWheel,
                limit: live.targets.includes(value),
                temp: live.canTemp
              }[key];
          if (valid && actual === value) return;
          const elapsed = Date.now() - start;
          if (elapsed >= (status ? 75000 : 12000)) throw Error();
          if (status && !requested && elapsed >= 5000) {
            requested = true;
            void this.requestStatus(status);
          }
          await new Promise((resolve) => setTimeout(resolve, elapsed < 5000 ? 200 : 1000));
        }
      } catch {
        if (this.user === app.h.user?.id) {
          this.error = "Home Assistant не подтвердил команду";
          clearTimeout(this.errorTimer);
          this.errorTimer = setTimeout(() => {
            this.error = "";
            this.refresh();
          }, 4500);
          if (app.modal !== "li9") app.note(this.error);
        }
      } finally {
        this.pending.delete(key);
        this.refresh();
      }
    }
  };
})();
