# Карта регистров Modbus — полный список

_Сгенерировано `tools/gen_docs.py` из `#define REG_*` прошивки RP2040._

Направление: **SET/CSET/CMD** — пишет HA (через ESP), читает RP2040; **STAT/CLIM/статусы** — пишет RP2040, читает ESP.

### fw_update.h: регистры

| Регистр | Адрес | Комментарий | Строка |
|---|---|---|---|
| `REG_FWCTL_BASE` | `0x0580` | 0 cmd (1=обновить, 2=отмена), 1 session, 2-3 размер, 4-11 MD5 (16 байт) | [fw_update.h:14](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\fw_update.h#L14) |
| `REG_FWCTL_COUNT` | `12` |  | [fw_update.h:15](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\fw_update.h#L15) |
| `REG_FWCHUNK_BASE` | `0x0500` | 0 session, 1-2 смещение, 3 длина (байт), 4.. данные | [fw_update.h:17](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\fw_update.h#L17) |
| `REG_FWCHUNK_COUNT` | `(4` |  | [fw_update.h:19](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\fw_update.h#L19) |
| `REG_FWSTAT_BASE` | `0x0590` | 0-1 нужное смещение, 2 состояние, 3 ошибка, 4 прогресс ‰, 5 session, 6 версия | [fw_update.h:21](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\fw_update.h#L21) |
| `REG_FWSTAT_COUNT` | `7` |  | [fw_update.h:22](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\fw_update.h#L22) |

### ha_link.h: уставки: пишет HA (через локальные сущности ESP), читает RP2040

| Регистр | Адрес | Комментарий | Строка |
|---|---|---|---|
| `REG_SET_ZONE_BASE` | `0x0000` | 7 регистров, S_WORD*10 | [ha_link.h:29](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L29) |
| `REG_SET_BOILER` | `0x0007` |  | [ha_link.h:30](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L30) |
| `REG_SET_BOILER_HYSTERESIS` | `0x0008` |  | [ha_link.h:31](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L31) |
| `REG_SET_RECIRC_MODE` | `0x0009` |  | [ha_link.h:32](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L32) |
| `REG_SET_RECIRC_ON_SEC` | `0x000A` |  | [ha_link.h:33](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L33) |
| `REG_SET_RECIRC_PERIOD_MIN` | `0x000B` |  | [ha_link.h:34](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L34) |
| `REG_SET_RECIRC_SCHED_START` | `0x000C` |  | [ha_link.h:35](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L35) |
| `REG_SET_RECIRC_SCHED_STOP` | `0x000D` |  | [ha_link.h:36](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L36) |
| `REG_SET_HEATING_ENABLE` | `0x000E` |  | [ha_link.h:37](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L37) |
| `REG_SET_SYSTEM_MODE` | `0x000F` |  | [ha_link.h:38](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L38) |
| `REG_SET_DIAGNOSTICS_EN` | `0x0010` |  | [ha_link.h:39](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L39) |
| `REG_SET_BOILER_MODE` | `0x0011` |  | [ha_link.h:40](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L40) |
| `REG_SET_ZONE_MODE_BASE` | `0x0012` | 7 регистров | [ha_link.h:41](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L41) |
| `REG_SET_CURRENT_MINUTE` | `0x0019` |  | [ha_link.h:42](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L42) |
| `REG_SET_ESP_SYNCED` | `0x001A` | 0/1, см. пояснение выше | [ha_link.h:44](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L44) |
| `REG_SET_PID_KP` | `0x001B` | Kp*100 | [ha_link.h:45](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L45) |
| `REG_SET_PID_KI` | `0x001C` | Ki*1000 | [ha_link.h:46](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L46) |
| `REG_SET_PID_KD` | `0x001D` | Kd*100 | [ha_link.h:47](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L47) |
| `REG_SET_PID_MIN_DUTY` | `0x001E` | минимальная скважность, %*10 | [ha_link.h:48](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L48) |
| `REG_SET_BOILER_POWER_LEVEL` | `0x001F` | 0=3кВт,1=6кВт,2=9кВт | [ha_link.h:50](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L50) |
| `REG_SET_ENERGY_PRICE` | `0x0020` | цена за кВт·ч * 100 | [ha_link.h:51](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L51) |
| `REG_SET_ENERGY_RESET_CTR` | `0x0021` | счётчик нажатий кнопки "сбросить" на ESP | [ha_link.h:52](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L52) |
| `REG_SET_SENS_CMD_SEQ` | `0x0022` | счётчик нажатий кнопок "назначить"/"освободить" | [ha_link.h:56](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L56) |
| `REG_SET_SENS_CMD_ACTION` | `0x0023` | 1 = назначить, 2 = освободить слот | [ha_link.h:57](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L57) |
| `REG_SET_SENS_CMD_SLOT` | `0x0024` | номер слота 0..SENSOR_COUNT-1 | [ha_link.h:58](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L58) |
| `REG_SET_SENS_CMD_ADDR` | `0x0025` | 4 регистра = 8 байт адреса (старший байт первым) | [ha_link.h:59](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L59) |
| `REG_SET_COUNT` | `0x29` | 41 регистр | [ha_link.h:60](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L60) |

### ha_link.h: статус: пишет RP2040, читает HA

| Регистр | Адрес | Комментарий | Строка |
|---|---|---|---|
| `REG_STAT_ZONE_AIR_BASE` | `0x0100` |  | [ha_link.h:63](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L63) |
| `REG_STAT_ZONE_FLOOR_BASE` | `0x0107` |  | [ha_link.h:64](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L64) |
| `REG_STAT_BOILER_TEMP` | `0x010E` |  | [ha_link.h:65](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L65) |
| `REG_STAT_ZONE_VALVE_MASK` | `0x010F` |  | [ha_link.h:66](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L66) |
| `REG_STAT_PUMP_MASK` | `0x0110` |  | [ha_link.h:67](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L67) |
| `REG_STAT_VALVE3W_POS` | `0x0111` |  | [ha_link.h:68](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L68) |
| `REG_STAT_BOILER_FLAGS` | `0x0112` |  | [ha_link.h:69](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L69) |
| `REG_STAT_FAULT_LOW` | `0x0113` |  | [ha_link.h:70](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L70) |
| `REG_STAT_FAULT_HIGH` | `0x0114` |  | [ha_link.h:71](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L71) |
| `REG_STAT_UPTIME_LOW` | `0x0115` |  | [ha_link.h:72](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L72) |
| `REG_STAT_UPTIME_HIGH` | `0x0116` |  | [ha_link.h:73](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L73) |
| `REG_STAT_SUPPLY_TEMP` | `0x0117` |  | [ha_link.h:74](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L74) |
| `REG_STAT_RETURN_TEMP` | `0x0118` |  | [ha_link.h:75](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L75) |
| `REG_STAT_ZONE_CTRL_BASE` | `0x0119` | 7 регистров | [ha_link.h:76](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L76) |
| `REG_STAT_ZONE_MODE_PACKED` | `0x0120` |  | [ha_link.h:77](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L77) |
| `REG_STAT_ZONE_SENSOR_MASK` | `0x0121` |  | [ha_link.h:78](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L78) |
| `REG_STAT_ZONE_DUTY_BASE` | `0x0122` | 7 регистров | [ha_link.h:81](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L81) |
| `REG_STAT_SET_ZONE_BASE` | `0x0129` | 7 регистров, S_WORD*10 | [ha_link.h:86](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L86) |
| `REG_STAT_SET_BOILER` | `0x0130` |  | [ha_link.h:87](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L87) |
| `REG_STAT_SET_BOILER_HYST` | `0x0131` |  | [ha_link.h:88](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L88) |
| `REG_STAT_SET_RECIRC_MODE` | `0x0132` |  | [ha_link.h:89](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L89) |
| `REG_STAT_SET_RECIRC_ON_SEC` | `0x0133` |  | [ha_link.h:90](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L90) |
| `REG_STAT_SET_RECIRC_PERIOD_MIN` | `0x0134` |  | [ha_link.h:91](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L91) |
| `REG_STAT_SET_RECIRC_SCHED_START` | `0x0135` |  | [ha_link.h:92](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L92) |
| `REG_STAT_SET_RECIRC_SCHED_STOP` | `0x0136` |  | [ha_link.h:93](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L93) |
| `REG_STAT_SET_HEATING_ENABLE` | `0x0137` |  | [ha_link.h:94](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L94) |
| `REG_STAT_SET_SYSTEM_MODE` | `0x0138` |  | [ha_link.h:95](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L95) |
| `REG_STAT_SET_DIAGNOSTICS_EN` | `0x0139` |  | [ha_link.h:96](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L96) |
| `REG_STAT_SET_BOILER_MODE` | `0x013A` |  | [ha_link.h:97](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L97) |
| `REG_STAT_SET_ZONE_MODE_BASE` | `0x013B` | 7 регистров | [ha_link.h:98](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L98) |
| `REG_STAT_SET_PID_KP` | `0x0142` |  | [ha_link.h:99](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L99) |
| `REG_STAT_SET_PID_KI` | `0x0143` |  | [ha_link.h:100](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L100) |
| `REG_STAT_SET_PID_KD` | `0x0144` |  | [ha_link.h:101](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L101) |
| `REG_STAT_SET_PID_MIN_DUTY` | `0x0145` |  | [ha_link.h:102](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L102) |
| `REG_STAT_SET_BOILER_POWER_LEVEL` | `0x0146` |  | [ha_link.h:104](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L104) |
| `REG_STAT_SET_ENERGY_PRICE` | `0x0147` |  | [ha_link.h:105](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L105) |
| `REG_STAT_ENERGY_HEATING_KWH_LOW` | `0x0148` |  | [ha_link.h:108](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L108) |
| `REG_STAT_ENERGY_HEATING_KWH_HIGH` | `0x0149` |  | [ha_link.h:109](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L109) |
| `REG_STAT_ENERGY_DHW_KWH_LOW` | `0x014A` |  | [ha_link.h:110](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L110) |
| `REG_STAT_ENERGY_DHW_KWH_HIGH` | `0x014B` |  | [ha_link.h:111](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L111) |
| `REG_STAT_COUNT` | `0x4C` | 76 регистров | [ha_link.h:112](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L112) |

### ha_link.h: НОВОЕ: отдельный (редкий) блок про датчики: пишет RP2040, читает HA.

| Регистр | Адрес | Комментарий | Строка |
|---|---|---|---|
| `REG_STAT_SENS_BASE` | `0x0200` |  | [ha_link.h:117](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L117) |
| `REG_STAT_SENS_NEW_COUNT` | `0x0200` | сколько неназначенных датчиков найдено (0..SENSOR_MAX_NEW) | [ha_link.h:118](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L118) |
| `REG_STAT_SENS_CMD_SEQ` | `0x0201` | seq последней исполненной команды | [ha_link.h:119](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L119) |
| `REG_STAT_SENS_CMD_RESULT` | `0x0202` | SensorCmdResult (см. sensors.h) | [ha_link.h:120](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L120) |
| `REG_STAT_SENS_FOUND_TOTAL` | `0x0203` | всего устройств на шине в последнем проходе | [ha_link.h:121](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L121) |
| `REG_STAT_SENS_NEW_LIST` | `0x0204` | SENSOR_MAX_NEW * 5 регистров: 4 адрес + 1 температура*10 | [ha_link.h:122](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L122) |
| `REG_STAT_SENS_SLOT_LIST` | `0x0222` | SENSOR_COUNT * 4 регистра: адрес слота (нули = пуст) | [ha_link.h:123](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L123) |
| `REG_STAT_SENS_COUNT` | `(4` | 82 | [ha_link.h:125](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L125) |
| `REG_STAT_SENS_SLOT_EXT` | `0x0270` | v7.3/7.6 (ESP 3.18+): слоты 13.. по 4 регистра | [ha_link.h:126](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L126) |

### ha_link.h: v6: КЛИМАТ. Отдельные блоки (старый обмен не затронут; если ESP на

| Регистр | Адрес | Комментарий | Строка |
|---|---|---|---|
| `REG_CSET_BASE` | `0x0040` |  | [ha_link.h:132](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L132) |
| `REG_CSET_MODE` | `0x0040` | 0=выкл (как v5), 1=упреждение, 2=упреждение+обучение | [ha_link.h:133](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L133) |
| `REG_CSET_LOOKAHEAD_MIN` | `0x0041` | горизонт прогноза, минуты 0..180 | [ha_link.h:134](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L134) |
| `REG_CSET_SOLAR_SRC` | `0x0042` | 0=из HA, 1=локальный I2C, 2=аналоговый вход, 3=выкл | [ha_link.h:135](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L135) |
| `REG_CSET_HEADS` | `0x0043` | 0/1 термоголовки установлены | [ha_link.h:136](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L136) |
| `REG_CSET_FF_WEIGHT` | `0x0044` | вес базовой скважности по погоде, % | [ha_link.h:137](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L137) |
| `REG_CSET_RESET_CTR` | `0x0045` | счётчик нажатий "сбросить обучение" | [ha_link.h:138](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L138) |
| `REG_CSET_HA_OUTDOOR` | `0x0046` | погода из HA, °C*10 (TEMP_NAN_CODE = нет) | [ha_link.h:139](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L139) |
| `REG_CSET_HA_SOLAR` | `0x0047` | индекс солнца из HA, %*10 (0xFFFF = нет) | [ha_link.h:140](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L140) |
| `REG_CSET_VALID` | `0x0048` | 0 до эха, 1 старый обмен, 0xF101 пакет погоды F1 | [ha_link.h:141](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L141) |
| `REG_CSET_SOLAR_AHEAD` | `0x0049` | прогноз индекса солнца через ~час из HA, %*10 (0xFFFF = нет) | [ha_link.h:142](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L142) |
| `REG_CSET_COUNT` | `10` |  | [ha_link.h:143](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L143) |
| `REG_CSET2_BASE` | `0x004A` |  | [ha_link.h:145](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L145) |
| `REG_CSET2_DHW_LIMIT` | `0x004A` | 1 = ограничение ГВС включено, 0 = выключено | [ha_link.h:146](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L146) |
| `REG_CSET2_HA_FORECAST` | `0x004B` | v6.5: ожидаемое изменение уличной температуры через ~2-5 ч, °C*10 (0x7FFF = нет) | [ha_link.h:147](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L147) |
| `REG_CSET2_COUNT` | `1` | (0x004B читается отдельной транзакцией) | [ha_link.h:148](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L148) |
| `REG_CSET4_BASE` | `0x004C` | 0: вес прогноза, %  1: предел изменения, °C*10  2: бойлер холоднее, °C*10 | [ha_link.h:151](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L151) |
| `REG_CSET4_COUNT` | `6` |  | [ha_link.h:153](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L153) |
| `REG_CSET5_BASE` | `0x0052` |  | [ha_link.h:155](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L155) |
| `REG_CSET5_COUNT` | `3` |  | [ha_link.h:156](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L156) |
| `REG_CSET3_BASE` | `0x0060` |  | [ha_link.h:157](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L157) |
| `REG_CSET3_DAYNUM` | `0x0060` | дней с 1970-01-01 по местному времени (0xFFFF = нет времени) | [ha_link.h:158](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L158) |
| `REG_CSET3_STER_ENABLE` | `0x0061` | 0/1; 0xFFFF = ESP ещё не подтянул эхо (RP игнорирует) | [ha_link.h:159](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L159) |
| `REG_CSET3_STER_DOW` | `0x0062` | 0=Пн ... 6=Вс | [ha_link.h:160](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L160) |
| `REG_CSET3_STER_MINUTE` | `0x0063` | минуты от полуночи | [ha_link.h:161](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L161) |
| `REG_CSET3_STER_FORCE_CTR` | `0x0064` | счётчик "запустить сейчас" | [ha_link.h:162](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L162) |
| `REG_CSET3_STER_CANCEL_CTR` | `0x0065` | счётчик "отменить" | [ha_link.h:163](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L163) |
| `REG_CSET3_COUNT` | `6` |  | [ha_link.h:164](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L164) |
| `REG_CLIM_BASE` | `0x0300` |  | [ha_link.h:167](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L167) |
| `REG_CLIM_MAGIC` | `0x0300` | 0xC11A | [ha_link.h:168](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L168) |
| `REG_CLIM_ECHO_MODE` | `0x0301` |  | [ha_link.h:169](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L169) |
| `REG_CLIM_ECHO_LOOKAHEAD` | `0x0302` |  | [ha_link.h:170](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L170) |
| `REG_CLIM_ECHO_SOLAR_SRC` | `0x0303` |  | [ha_link.h:171](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L171) |
| `REG_CLIM_ECHO_HEADS` | `0x0304` |  | [ha_link.h:172](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L172) |
| `REG_CLIM_ECHO_FF_WEIGHT` | `0x0305` |  | [ha_link.h:173](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L173) |
| `REG_CLIM_OUTDOOR` | `0x0306` | °C*10 | [ha_link.h:174](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L174) |
| `REG_CLIM_OUTDOOR_SRC` | `0x0307` | 0=нет, 1=датчик RP, 2=погода из HA | [ha_link.h:175](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L175) |
| `REG_CLIM_SOLAR_IDX` | `0x0308` | %*10 (0xFFFF = нет) | [ha_link.h:176](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L176) |
| `REG_CLIM_SOLAR_SRC_ACTUAL` | `0x0309` | 0=нет, 1=HA, 2=BH1750, 3=VEML7700, 4=аналоговый | [ha_link.h:177](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L177) |
| `REG_CLIM_LUX` | `0x030A` | люксы (до 65535) | [ha_link.h:178](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L178) |
| `REG_CLIM_LOSS_NOW` | `0x030B` | кВт*100 (0xFFFF = нет) | [ha_link.h:179](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L179) |
| `REG_CLIM_UA` | `0x030C` | Вт/К (0xFFFF = нет) | [ha_link.h:180](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L180) |
| `REG_CLIM_LOSS_24H` | `0x030D` | кВт*100, среднее за 24 ч | [ha_link.h:181](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L181) |
| `REG_CLIM_HEAT_24H` | `0x030E` | кВт·ч*10 на отопление за 24 ч | [ha_link.h:182](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L182) |
| `REG_CLIM_INDOOR_AVG` | `0x030F` | °C*10 | [ha_link.h:183](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L183) |
| `REG_CLIM_LOSS_STATUS` | `0x0310` | 0=нет данных, 1=копим, 2=готово, 3=из памяти | [ha_link.h:184](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L184) |
| `REG_CLIM_LEARN_PROGRESS` | `0x0311` | %*10 | [ha_link.h:185](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L185) |
| `REG_CLIM_ZONE_SLOPE` | `0x0312` | 7 шт, °C/ч*100 (int16) | [ha_link.h:186](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L186) |
| `REG_CLIM_ZONE_PRED` | `0x0319` | 7 шт, °C*10 | [ha_link.h:187](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L187) |
| `REG_CLIM_ZONE_FF` | `0x0320` | 7 шт, %*10 | [ha_link.h:188](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L188) |
| `REG_CLIM_ZONE_SUN` | `0x0327` | 7 шт, °C/ч*100 (int16) | [ha_link.h:189](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L189) |
| `REG_CLIM_ZONE_LEARN` | `0x032E` | 7 шт, % обучения (0..100) | [ha_link.h:190](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L190) |
| `REG_CLIM_COUNT` | `0x35` | 53 регистра | [ha_link.h:191](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L191) |
| `REG_CLIM2_BASE` | `0x0340` |  | [ha_link.h:193](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L193) |
| `REG_CLIM2_MAGIC` | `0x0340` | 0xC11B | [ha_link.h:194](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L194) |
| `REG_CLIM2_ECHO_DHW_LIMIT` | `0x0341` | эхо настройки 0/1 | [ha_link.h:195](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L195) |
| `REG_CLIM2_DHW_STATE` | `0x0342` | 0=выкл, 1=норма, 2=дому не хватает тепла, 3=уступаем отоплению | [ha_link.h:196](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L196) |
| `REG_CLIM2_DHW_SHARE` | `0x0343` | доля времени ГВС за ~час, %*10 | [ha_link.h:197](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L197) |
| `REG_CLIM2_DHW_YIELDS` | `0x0344` | сколько раз уступали с момента старта | [ha_link.h:198](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L198) |
| `REG_CLIM2_ALERTS` | `0x0345` | v6.5 (отдельная транзакция, 5 регистров): 0x0345 биты тревог, 0x0346 доверие к прогнозу %, | [ha_link.h:199](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L199) |
| `REG_CLIM2_EXT_COUNT` | `5` |  | [ha_link.h:201](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L201) |
| `REG_CLIM2_COUNT` | `5` |  | [ha_link.h:202](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L202) |
| `REG_CLIM3_BASE` | `0x0360` |  | [ha_link.h:204](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L204) |
| `REG_CLIM3_MAGIC` | `0x0360` | 0xC11C | [ha_link.h:205](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L205) |
| `REG_CLIM3_ECHO_ENABLE` | `0x0361` |  | [ha_link.h:206](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L206) |
| `REG_CLIM3_ECHO_DOW` | `0x0362` |  | [ha_link.h:207](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L207) |
| `REG_CLIM3_ECHO_MINUTE` | `0x0363` |  | [ha_link.h:208](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L208) |
| `REG_CLIM3_PHASE` | `0x0364` | 0=нет, 1=нагрев до 65, 2=выдержка | [ha_link.h:209](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L209) |
| `REG_CLIM3_LAST_RESULT` | `0x0365` | 0=не было, 1=ок, 2=не удалась, 3=отменена | [ha_link.h:210](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L210) |
| `REG_CLIM3_DAYS_SINCE` | `0x0366` | дней с последней успешной (0xFFFF = не было) | [ha_link.h:211](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L211) |
| `REG_CLIM3_HOLD_MIN` | `0x0367` | сколько минут выдержки уже набрано | [ha_link.h:212](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L212) |
| `REG_CLIM3_COUNT` | `8` |  | [ha_link.h:213](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L213) |
| `REG_SENSOR_HEALTH_CAP` | `0x0750` |  | [ha_link.h:221](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L221) |
| `REG_SENSOR_HEALTH_BASE` | `0x0760` |  | [ha_link.h:223](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\ha_link.h#L223) |

### hw_config.h: регистры

| Регистр | Адрес | Комментарий | Строка |
|---|---|---|---|
| `REG_HWCMD_BASE` | `0x05A0` | ESP -> RP: 0 счётчик команды, 1 адрес реле, 2 TX, 3 RX, 4 вывод 1-Wire | [hw_config.h:26](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\hw_config.h#L26) |
| `REG_HWCMD_COUNT` | `5` |  | [hw_config.h:27](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\hw_config.h#L27) |
| `REG_HWSTAT_BASE` | `0x05B0` | RP -> ESP: 0 магия 0xC1D0, 1 адрес реле, 2 адрес ESP, 3 TX, 4 RX, | [hw_config.h:28](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\hw_config.h#L28) |
| `REG_HWSTAT_COUNT` | `8` |  | [hw_config.h:30](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\hw_config.h#L30) |

### out_map.h: регистры

| Регистр | Адрес | Комментарий | Строка |
|---|---|---|---|
| `REG_OUTCMD_BASE` | `0x05C0` |  | [out_map.h:32](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\out_map.h#L32) |
| `REG_OUTCMD_COUNT` | `16` |  | [out_map.h:33](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\out_map.h#L33) |
| `REG_OUTSTAT_BASE` | `0x05D0` |  | [out_map.h:34](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\out_map.h#L34) |
| `REG_OUTSTAT_COUNT` | `24` |  | [out_map.h:35](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\out_map.h#L35) |
| `REG_ZONEIN_BASE` | `0x05F0` |  | [out_map.h:36](https://github.com/nekrasovtn/heating_rp2040/blob/main/firmware/heating_rp2040\out_map.h#L36) |
