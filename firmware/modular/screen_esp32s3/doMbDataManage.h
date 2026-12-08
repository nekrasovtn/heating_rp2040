// Константы для системных флагов
const uint8_t ERROR_FLAG = 0;

// Константы для температур 
const uint8_t BOILER_TEMP = 1;
const uint8_t KOTEL_TEMP = 2;
const uint8_t STREET_TEMP = 3;
const uint8_t SASHA_ROOM_TEMP = 4;
const uint8_t HALL_ROOM_TEMP = 5;
const uint8_t TIHON_ROOM_TEMP = 6;
const uint8_t ELECTRO_KOTEL_TEMP = 7;
const uint8_t MIXER_TEMP = 8;
const uint8_t KITCHEN_TEMP = 9;
const uint8_t SASHA_ROOM_TEMP_P = 10;    
const uint8_t HALL_ROOM_TEMP_P = 11;
const uint8_t KORR_TEMP = 12;
const uint8_t GOST_ROOM_TEMP = 13;
const uint8_t TIHON_ROOM_TEMP_P = 14;
const uint8_t KITCHEN_TEMP_P = 15;     
const uint8_t GOST_ROOM_TEMP_P = 16;
const uint8_t KORR_TEMP_P = 17;

// Константы для статусов оборудования
const uint8_t MIX_PUMP_STATUS = 1;
const uint8_t RECIRC_PUMP_STATUS = 2;
const uint8_t KOTEL_STATUS = 3;
const uint8_t SASHA_ROOM_STATUS = 4;
const uint8_t HALL_ROOM_STATUS = 5;
const uint8_t TIHON_ROOM_STATUS = 6;
const uint8_t BOILER_STATUS = 7;
const uint8_t ELECTRO_KOTEL_STATUS = 8;

// Индексы настроек
const uint8_t WINTER_SUMMER_SETTING = 0;    // Основной режим
const uint8_t BOILER_TEMP_SETTING = 1;      // Настройки отопления
const uint8_t KOTEL_TEMP_SETTING = 2;
const uint8_t REC_TIME_SETTING = 3;
const uint8_t SASHA_ROOM_TEMP_SETTING = 4;  // Настройки комнат
const uint8_t ELECTRO_KOTEL_TEMP_SETTING = 7;



// Структура для управления элементами дисплея
struct DisplayItem {
    const char* objectName;
    const char* objectType;
    uint8_t dataIndex;
    bool isStatus;
    int16_t multiplier;
    const char* format;
};

// Элементы для обновления температур
DisplayItem tempUpdateItems[] = {
    // Системные температуры
    {"ui_LbCurrOutTemp", "TempGet", STREET_TEMP, false, 1, "%d"},
    
    // Температуры отопительной системы
    {"ui_LbCurrTempBKN", "TempGet", BOILER_TEMP, false, 1, "%d"},
    {"ui_LbCurTempKotG", "TempGet", KOTEL_TEMP, false, 1, "%d"},
    {"ui_LbCurTempKotE", "TempGet", ELECTRO_KOTEL_TEMP, false, 1, "%d"},
    {"ui_LbCurrNasosSuTempP", "TempGet", MIXER_TEMP, false, 1, "%d"},
    
    // Температуры воздуха в помещениях
    {"ui_LbCurrKomSTemp", "TempGet", SASHA_ROOM_TEMP, false, 1, "%d"},
    {"ui_LbCurrKomGTemp", "TempGet", HALL_ROOM_TEMP, false, 1, "%d"},
    {"ui_LbCurrKomTTemp", "TempGet", TIHON_ROOM_TEMP, false, 1, "%d"},
    {"ui_LbCurrKuhnTemp", "TempGet", KITCHEN_TEMP, false, 1, "%d"},
    {"ui_LbCurrGostTemp", "TempGet", GOST_ROOM_TEMP, false, 1, "%d"},
    {"ui_LbCurrKorrTemp", "TempGet", KORR_TEMP, false, 1, "%d"},
    
    // Температуры тёплых полов
    {"ui_LbCurrKomSTempP", "TempGet", SASHA_ROOM_TEMP_P, false, 1, "%d"},
    {"ui_LbCurrKomGTempP", "TempGet", HALL_ROOM_TEMP_P, false, 1, "%d"},
    {"ui_LbCurrKomTTempP", "TempGet", TIHON_ROOM_TEMP_P, false, 1, "%d"},
    {"ui_LbCurrKuhnTempP", "TempGet", KITCHEN_TEMP_P, false, 1, "%d"},
    {"ui_LbCurrGostTempP", "TempGet", GOST_ROOM_TEMP_P, false, 1, "%d"},
    {"ui_LbCurrKorrTempP", "TempGet", KORR_TEMP_P, false, 1, "%d"},
    
    {nullptr, nullptr, 0, false, 0, nullptr}
};

// Прогресс-бары (сгруппированы по системам отопления)
DisplayItem barUpdateItems[] = {
    {"ui_BarBKN", "SetBarVal", BOILER_TEMP, false, 1, "%d"},
    {"ui_BarKotG", "SetBarVal", KOTEL_TEMP, false, 1, "%d"},
    {"ui_BarKotE", "SetBarVal", ELECTRO_KOTEL_TEMP, false, 1, "%d"},
    {nullptr, nullptr, 0, false, 0, nullptr}
};

// Элементы статусов
DisplayItem statusUpdateItems[] = {
    // Системный статус
    {"ui_btMBst1", "ObjStatus", ERROR_FLAG, false, 0, nullptr},
    
    // Статусы отопительного оборудования
    // Бойлер
    {"ui_BtnLineBKN1", "ObjStatus", BOILER_STATUS, true, 0, nullptr},
    {"ui_BtnLineBKN2", "ObjStatus", BOILER_STATUS, true, 0, nullptr},
    
    // Газовый котел
    {"ui_SpinNasosKotG", "SpinOpa", KOTEL_STATUS, true, 0, nullptr},
    {"ui_BtnLineKotG1", "ObjStatus", KOTEL_STATUS, true, 0, nullptr},
    {"ui_BtnLineKotG2", "ObjStatus", KOTEL_STATUS, true, 0, nullptr},
    {"ui_BtnLineKot", "ObjStatus", KOTEL_STATUS, true, 0, nullptr},
    
    // Электрокотел (не используется)
    {"ui_SPinNASOSkotE", "SpinOpa", ELECTRO_KOTEL_STATUS, true, 0, nullptr},
    {"ui_BtnLineKotE1", "ObjStatus", ELECTRO_KOTEL_STATUS, true, 0, nullptr},
    //{"ui_BtnLineKot", "ObjStatus", ELECTRO_KOTEL_STATUS, true, 0, nullptr},
    // Насосы
    {"ui_SPinNasosSmes", "SpinOpa", MIX_PUMP_STATUS, true, 0, nullptr},
    {"ui_BtnLineSmes1", "ObjStatus", MIX_PUMP_STATUS, true, 0, nullptr},
    {"ui_BtmLineSmes2", "ObjStatus", MIX_PUMP_STATUS, true, 0, nullptr},
    {"ui_SPinNasosRec", "SpinOpa", RECIRC_PUMP_STATUS, true, 0, nullptr},
    {"ui_BtnLineRec", "ObjStatus", RECIRC_PUMP_STATUS, true, 0, nullptr},
    
    // Статусы помещений
    {"ui_BtCurrKomSSt", "ObjStatus", SASHA_ROOM_STATUS, true, 0, nullptr},
    {"ui_BtCurrKomGSt", "ObjStatus", 0, false, 0, "0"},
    {"ui_BtCurrKomTSt", "ObjStatus", TIHON_ROOM_STATUS, true, 0, nullptr},
    {"ui_BtCurrGostSt", "ObjStatus", HALL_ROOM_STATUS, true, 0, nullptr},
    {"ui_BtCurrKuhnSt", "ObjStatus", 0, false, 0, "0"},
    {"ui_BtCurrKorrSt", "ObjStatus", 0, false, 0, "0"},
    
    {nullptr, nullptr, 0, false, 0, nullptr}
};

// Структура для управления настройками
struct SettingItem {
    const char* objectName;
    const char* objectType;
    uint8_t settingIndex;
};


SettingItem settingsUpdateItems[] = {
    {"ui_SwSetTempBKN", "TempSw", BOILER_TEMP_SETTING},
    {"ui_RlKomSSetTemp", "TempRlGet", SASHA_ROOM_TEMP_SETTING},
    {"ui_SwSetTempKotG", "TempSw", KOTEL_TEMP_SETTING},
    {"ui_SwSetTimeRec", "TempSw", REC_TIME_SETTING},
    {"ui_SwSetTempKotE", "TempSw", ELECTRO_KOTEL_TEMP_SETTING}, 
    {nullptr, nullptr, 0}
};

// Обновление элементов дисплея
void UpdateDisplayItems(DisplayItem* items) {
  for (int i = 0; items[i].objectName != nullptr; i++) {
    int16_t value = 0;
    char buffer[16] = {0};
    
    // Специальная обработка для индикатора связи Modbus
    // bool isMBstatus = (strcmp(items[i].objectName, "ui_btMBst1") == 0);
    
    if (items[i].dataIndex >= 0 || items[i].objectType == "ObjStatus") {
      // Выбор источника данных
      if (items[i].isStatus) {
        value = ReadStatus(items[i].dataIndex) ? 1 : 0;
      } else {
        value = ReadData(items[i].dataIndex);
      }
      
      // Инверсия для индикатора связи
      //if (isMBstatus) { value = ModBusReturnError() ? 0 : 1;   }
      
      // Специальная обработка уличной температуры
      if (items[i].dataIndex == STREET_TEMP) {
        if (value > 99) {
          value = -(value - 100);
        } else {
          // Защита от деления на ноль
          if (items[i].multiplier != 0) {
            value /= items[i].multiplier;
          }
        }
      } 
      else {
        // Защита от деления на ноль для остальных значений
        if (items[i].multiplier > 0) {
          value /= items[i].multiplier;
        }
        else if (items[i].multiplier < 0) {
          value /= -items[i].multiplier; // Обработка отрицательных множителей
        }
      }
      
      // Форматирование значения
      if (items[i].format) {
        snprintf(buffer, sizeof(buffer), items[i].format, value);
      } else {
        itoa(value, buffer, 10);
      }
    } 
    else if (items[i].format) {
      strncpy(buffer, items[i].format, sizeof(buffer));
    }
    
    if (strlen(buffer) > 0) {
      SetObgktData(items[i].objectType, items[i].objectName, buffer);
    }
  }
}

// Обновление настроек
void UpdateSettings(SettingItem* items) {
  for (int i = 0; items[i].objectName != nullptr; i++) {
    if (items[i].settingIndex > 0) {
      int16_t value = ReadSetting(items[i].settingIndex);
      char buffer[8];
      itoa(value, buffer, 10);
      SetObgktData(items[i].objectType, items[i].objectName, buffer);
    } else {
      SetObgktData(items[i].objectType, items[i].objectName, "0");
    }
  }
}

// Инициализация дисплея
void DmSetup() {
  // Установка начального значения для зима/лето
  int16_t winterSummer = ReadSetting(WINTER_SUMMER_SETTING);
  
  // Устанавливаем выбранный индекс в выпадающем списке
  lv_dropdown_set_selected(ui_SwSetZimSw, winterSummer);
  Serial.printf("DmSetup: Set winter/summer dropdown index to %d\n", winterSummer);
  
  // Обновление остальных настроек
  UpdateSettings(settingsUpdateItems);
}

// Обработчик событий для переключателя зима/лето
void zim_sw_event_handler(lv_event_t * e) {
  lv_obj_t * dropdown = lv_event_get_target(e);
  if(lv_event_get_code(e) == LV_EVENT_VALUE_CHANGED) {
    // Получаем индекс выбранного элемента
    uint16_t selected_index = lv_dropdown_get_selected(dropdown);
    
    // Устанавливаем значение: 0 - лето, 1 - зима
    int16_t value = (selected_index == 0) ? 0 : 1;
    
    WriteSetting(WINTER_SUMMER_SETTING, value);
    Serial.printf("Winter/Summer changed to: %d (index: %d)\n", value, selected_index);
  }
}

void ModBusDispUpdate() {
  UpdateDisplayItems(statusUpdateItems);
}

void MbTempUpdate() {
  UpdateDisplayItems(tempUpdateItems);
  UpdateDisplayItems(barUpdateItems);
}

void ProcessSettingsChanges() {
  static int lastBoilerSetting = -1;
  static int lastSashaRoomSetting = -1;
  static int lastKotelGSetting = -1;
  static int lastRecTimeSetting = -1;
  static int lastElectroKotelSetting = -1;
  // Обработка температуры бойлера
  const int boilerTempSetting = GetObgktData(ui_SwSetTempBKN);
  if (boilerTempSetting != lastBoilerSetting) {
    WriteSetting(BOILER_TEMP_SETTING, boilerTempSetting);
    lastBoilerSetting = boilerTempSetting;
  }
  
  // Обработка температуры комнаты Саши
  char rollerTempS[10];
  lv_roller_get_selected_str(ui_RlKomSSetTemp, rollerTempS, sizeof(rollerTempS));
  const int sashaRoomTempSetting = atoi(rollerTempS);
  
  if (sashaRoomTempSetting != lastSashaRoomSetting) {
    WriteSetting(SASHA_ROOM_TEMP_SETTING, sashaRoomTempSetting);
    lastSashaRoomSetting = sashaRoomTempSetting;
  }
  
  // Обработка температуры газового котла
  const int kotelGTempSetting = GetObgktData(ui_SwSetTempKotG);
  if (kotelGTempSetting != lastKotelGSetting) {
    WriteSetting(KOTEL_TEMP_SETTING, kotelGTempSetting);
    lastKotelGSetting = kotelGTempSetting;
  }
  
const int electroKotelTempSetting = GetObgktData(ui_SwSetTempKotE);
  if (electroKotelTempSetting != lastElectroKotelSetting) {
    WriteSetting(ELECTRO_KOTEL_TEMP_SETTING, electroKotelTempSetting);
    lastElectroKotelSetting = electroKotelTempSetting;
    Serial.printf("Electro kotel setting changed to: %d\n", electroKotelTempSetting);
  }
  // Обработка времени рециркуляции
  const int recTimeSetting = GetObgktData(ui_SwSetTimeRec);
  if (recTimeSetting != lastRecTimeSetting) {
    WriteSetting(REC_TIME_SETTING, recTimeSetting);
    lastRecTimeSetting = recTimeSetting;
  }
}

void DMloop() {
  static bool firstRun = true;
  if (firstRun) {
    DmSetup();
    lv_obj_add_event_cb(ui_SwSetZimSw, zim_sw_event_handler, LV_EVENT_VALUE_CHANGED, NULL);
    firstRun = false;
  }
  
  ProcessSettingsChanges();
  
  static unsigned long lastUpdate = 0;
  const unsigned long UPDATE_INTERVAL = 1000;
  
  if (millis() - lastUpdate > UPDATE_INTERVAL) {
    MbTempUpdate();
    ModBusDispUpdate();
    lastUpdate = millis();
  }
}