// =======================================================================
//  v1.1: три вида экрана - «Пример» (интерфейс прошивки-примера), «Новый», «Продвинутый».
//  Вид меняется: на «Примере» - долгое нажатие на часы; на новых видах - в настройках.
//  Выбранный вид и яркость хранятся в памяти экрана (Preferences «bn_screen»).
//
//  Данные для новых видов: расширенный блок от модуля логики 7.7 (doMbSlave.h, HR 100..233).
//  Пока его нет (модуль логики старше) - берутся прежние данные примера (целые градусы,
//  шесть комнат примера, уставка - только комнаты Саши).
//  Изменения с новых видов: с логикой 7.7 - «почтовый ящик» IR 100..102 (уставки всех зон,
//  бойлер, рециркуляция, зима/лето); без неё - через элементы интерфейса примера, как раньше.
// =======================================================================
#pragma once
#include <Preferences.h>
#include "src/bnui/scr_ui.h"
#include "src/bnui/bn_netedit.h"

static int g_bright = 150;

static float e10(uint16_t v) { return (v == 0x8000) ? NAN : (int16_t)v / 10.0f; }
static bool extFresh() { return extLastMs && millis() - extLastMs < 15000; }

// прежние данные примера: целые градусы, улица < 0 - как 100+|t|, 0 - «нет данных»
static float legT(int idx) { int16_t v = ReadData(idx); if (v == 0) return NAN; if (idx == 3 && v > 99) return -(v - 100); return v; }

static void fillModel(scr_model_t& m) {
  memset(&m, 0, sizeof m);
  m.link = modbus.lastRequestMs() && millis() - modbus.lastRequestMs() < 10000;
  m.wifi = WiFi.status() == WL_CONNECTED;
  m.brightness = g_bright;
  strncpy(m.ssid, g_net.ssid.c_str(), sizeof m.ssid - 1);
  strncpy(m.host, g_net.host.c_str(), sizeof m.host - 1);
  for (int i = 0; i < 3; i++) { m.ph_v[i] = NAN; m.ph_a[i] = NAN; }
  m.vent_have = false; m.vent_in = m.vent_out = NAN;
  m.ext = extFresh();
  if (m.ext) {
    uint16_t f = extHr[1];
    m.summer = f & 1; m.dhw_heat = f & 2; m.pump_floor = f & 4; m.pump_dhw = f & 8; m.pump_rec = f & 16;
    m.demand = f & 32; m.flame = f & 64; m.ot = f & 128; m.dhw_prio = f & 256; m.steril = f & 512; m.floor_block = f & 1024;
    m.dhw = e10(extHr[2]); m.dhw_sp = e10(extHr[3]); m.supply = e10(extHr[4]); m.ret = e10(extHr[5]);
    m.kotel = e10(extHr[6]); m.kotel_sp = e10(extHr[7]); m.outdoor = e10(extHr[8]); m.fc_delta = e10(extHr[9]);
    m.total_duty = extHr[10] <= 100 ? extHr[10] : -1;
    m.minute = extHr[11] == 0xFFFF ? (NTP.online() ? NTP.hour() * 60 + NTP.minute() : -1) : extHr[11];
    m.recirc_min = extHr[14];
    for (int i = 0; i < 3; i++) {
      m.ph_v[i] = extHr[15 + i] == 0x7FFF ? NAN : (float)extHr[15 + i];
      m.ph_a[i] = extHr[18 + i] == 0x7FFF ? NAN : extHr[18 + i] / 10.0f;
    }
    m.nz = SCR_ZONES;
    for (int i = 0; i < SCR_ZONES; i++) {
      scr_zone_t& z = m.z[i];
      for (int k = 0; k < 12; k++) { uint16_t w = extHr[50 + i * 12 + k]; z.name[k * 2] = w >> 8; z.name[k * 2 + 1] = w & 0xFF; }
      z.name[24] = 0;
      if (!z.name[0]) snprintf(z.name, sizeof z.name, "Зона %d", i + 1);
      z.air = e10(extHr[21 + i]); z.floor_t = e10(extHr[28 + i]); z.sp = e10(extHr[35 + i]);
      z.duty = extHr[42 + i]; z.valve = (extHr[13] >> i) & 1; z.active = (extHr[12] >> i) & 1; z.sp_edit = true;
    }
  } else {
    // прежний обмен (логика без расширенного блока)
    m.summer = ReadSetting(0) != 0;
    m.dhw = legT(1); m.kotel = legT(2); m.outdoor = legT(3); m.supply = legT(8);
    m.dhw_sp = ReadSetting(1) ? ReadSetting(1) : NAN; m.kotel_sp = NAN; m.ret = NAN; m.fc_delta = NAN;
    m.pump_floor = ReadStatus(1); m.pump_rec = ReadStatus(2); m.flame = ReadStatus(3); m.dhw_heat = ReadStatus(7);
    m.total_duty = -1; m.recirc_min = ReadSetting(3);
    m.minute = NTP.online() ? NTP.hour() * 60 + NTP.minute() : -1;   // прежний обмен - времени от логики нет
    static const struct { const char* n; int air, flr, st; } R[6] = {
      {"Саша", 4, 10, 4}, {"Зал", 5, 11, 5}, {"Тихон", 6, 14, 6}, {"Кухня", 9, 15, 0}, {"Гостевая", 13, 16, 0}, {"Коридор", 12, 17, 0}};
    m.nz = 6;
    for (int i = 0; i < 6; i++) {
      scr_zone_t& z = m.z[i];
      strncpy(z.name, R[i].n, sizeof z.name - 1);
      z.air = legT(R[i].air); z.floor_t = legT(R[i].flr);
      z.sp = i == 0 ? ReadSetting(4) : NAN; z.sp_edit = (i == 0);
      z.valve = R[i].st ? ReadStatus(R[i].st) : false; z.duty = -1; z.active = true;
    }
  }
}

// --- изменения с новых видов ---
static void setLegacyOption(lv_obj_t* obj, bool roller, int value, bool exactOnly = false) {   // ближайший вариант в списке примера
  const char* opts = roller ? lv_roller_get_options(obj) : lv_dropdown_get_options(obj);
  int best = -1, bestD = 1 << 30, idx = 0;
  const char* p = opts;
  while (*p) {
    int v = atoi(p);
    if (abs(v - value) < bestD) { bestD = abs(v - value); best = idx; }
    const char* nl = strchr(p, '\n');
    if (!nl) break;
    p = nl + 1; idx++;
  }
  if (best < 0 || (exactOnly && bestD != 0)) return;
  if (roller) lv_roller_set_selected(obj, best, LV_ANIM_OFF); else lv_dropdown_set_selected(obj, best);
}

extern "C" void scr_ui_on_change(int id, int value) {
  if (extFresh()) {                    // логика 7.7: почтовый ящик
    extId = id; extVal = (uint16_t)(int16_t)value;
    extSeq = extSeq + 1; if (!extSeq) extSeq = 1;
    return;
  }
  // прежний обмен: через элементы примера (ProcessSettingsChanges отправит сам)
  if (id == SCR_SET_MODE) { int s = value == 3 ? 1 : 0; lv_dropdown_set_selected(ui_SwSetZimSw, s); WriteSetting(0, s); }
  else if (id == SCR_SET_BOILER) setLegacyOption(ui_SwSetTempBKN, false, (value + 5) / 10);
  else if (id == SCR_SET_RECIRC) setLegacyOption(ui_SwSetTimeRec, false, value);
  else if (id == SCR_SET_ZONE1) setLegacyOption(ui_RlKomSSetTemp, true, (value + 5) / 10);   // комната Саши
}

// Сеть, введённая на самом экране (настройки -> WiFi). Пароль пустой - оставить прежний.
extern "C" void bn_netedit_on_save(const char* ssid, const char* pass, const char* host) {
  netConfigSave(String(ssid), strlen(pass) ? String(pass) : g_net.pass, String(host));
}

// v2.1.3: вид и яркость пишутся во флеш не сразу, а через 30 с после последнего изменения -
// во время записи во флеш экран на мгновение сбивается, так он мигнёт не больше одного раза.
static int g_view_pending = -1, g_bright_pending = -1, g_theme_pending = -1, g_lf_pending = -1, g_df_pending = -1;
static unsigned long g_pref_changed = 0;
static void prefsSaveLater() { g_pref_changed = millis(); if (!g_pref_changed) g_pref_changed = 1; }
static void prefsSaveIfDue() {
  if (!g_pref_changed || millis() - g_pref_changed < 30000) return;
  g_pref_changed = 0;
  Preferences p; p.begin("bn_screen", false);
  if (g_view_pending >= 0 && p.getUChar("view", 255) != g_view_pending) p.putUChar("view", (uint8_t)g_view_pending);
  if (g_bright_pending >= 0 && p.getUChar("bright", 0) != g_bright_pending) p.putUChar("bright", (uint8_t)g_bright_pending);
  if (g_theme_pending >= 0 && p.getUChar("theme", 255) != g_theme_pending) p.putUChar("theme", (uint8_t)g_theme_pending);
  if (g_lf_pending >= 0 && p.getUShort("lf", 9999) != g_lf_pending) p.putUShort("lf", (uint16_t)g_lf_pending);
  if (g_df_pending >= 0 && p.getUShort("df", 9999) != g_df_pending) p.putUShort("df", (uint16_t)g_df_pending);
  p.end();
  g_view_pending = g_bright_pending = g_theme_pending = g_lf_pending = g_df_pending = -1;
}

extern "C" void scr_ui_on_view(int v) {
  g_view_pending = v; prefsSaveLater();
}

// v2.2: тема (0 тёплая, 1 графит, 2 по расписанию) и время смены - тоже с задержкой записи
extern "C" void scr_ui_on_theme(int mode, int light_from, int dark_from) {
  g_theme_pending = mode; g_lf_pending = light_from; g_df_pending = dark_from; prefsSaveLater();
}

extern "C" void scr_ui_on_brightness(int v) {
  if (v < 10) v = 10;
  if (v > 255) v = 255;
  g_bright = v;
  bn_backlight((uint8_t)v);
  g_bright_pending = v; prefsSaveLater();     // во флеш - через 30 с после последнего движения ползунка
}

// С логикой 7.7: держать элементы примера в соответствии с настройками логики
// (иначе при возврате на вид «Пример» там были бы старые значения). Только точные варианты списка -
// иначе экран «предложил» бы логике округлённое значение.
static void legacySyncFromExt(const scr_model_t& m) {
  if (!m.ext) return;
  if (!isnan(m.dhw_sp) && ReadSetting(1) != (int)lroundf(m.dhw_sp)) setLegacyOption(ui_SwSetTempBKN, false, (int)lroundf(m.dhw_sp), true);
  if (m.recirc_min > 0 && ReadSetting(3) != m.recirc_min) setLegacyOption(ui_SwSetTimeRec, false, m.recirc_min, true);
  if ((ReadSetting(0) != 0) != m.summer) { lv_dropdown_set_selected(ui_SwSetZimSw, m.summer ? 1 : 0); WriteSetting(0, m.summer ? 1 : 0); }
}

void viewsSetup() {
  Preferences p; p.begin("bn_screen", true);
  int view = p.getUChar("view", 0); g_bright = p.getUChar("bright", 150);
  int theme = p.getUChar("theme", 1), lf = p.getUShort("lf", 7 * 60), df = p.getUShort("df", 21 * 60);   // по умолчанию «Графит»
  p.end();
  if (view > 3) view = 0;
  if (g_bright < 10) g_bright = 150;
  bn_backlight((uint8_t)g_bright);
  BN_LV_LOCK();
  scr_ui_set_theme(theme, lf, df);              // до оформления «Примера»
  scr_ui_attach_picker(ui_SK1, ui_LbTime);
  scr_ui_set_view(view, ui_SK1);
  BN_LV_UNLOCK();
}

void viewsLoop() {
  prefsSaveIfDue();
  static unsigned long last = 0;
  if (millis() - last < 1000) return;
  last = millis();
  scr_model_t m;
  fillModel(m);
  BN_LV_LOCK();
  legacySyncFromExt(m);
  scr_ui_update(&m);
  BN_LV_UNLOCK();
}
