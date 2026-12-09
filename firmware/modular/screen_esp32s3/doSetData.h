
////////////////////////////////////////////////////////////////////////////////////
void SetObgktData(const char*objDataTipe,const char*ObjToSet, const char*ObjData)
{
                int LvId = 0;
                //////////////////////////////////////////////////////////////////////////////////////////////////
                lv_obj_t*LwObjtMass[74] = {ui_SK1,ui_BarBKN,ui_SwSetTempBKN,ui_LbCurrTempBKN,ui_BarKotE,\
                          ui_SwSetTempKotE,ui_LbCurTempKotE,ui_PnDom,ui_ImgNasosKotE,ui_PnNasosSmes,\
                          ui_ImgNasosSmes,ui_SPinNasosSmes,ui_SPinNASOSkotE,ui_LbCurrKomSTemp,\
                          ui_LbCurrKuhnTemp,ui_LbCurrKomGTemp,ui_LbCurrNasosSuTempP,ui_LbCurrNasosSuSpeed,\
                          ui_SwSetZimSw,ui_BtnLineBKN2,ui_BtnRs232,ui_LbRs232St,ui_BtnWifi,\
                          ui_LbWifiSt,ui_LbTime,ui_LbCurTempKotG,ui_BarKotG,ui_SwSetTempKotG,\
                          ui_PnRec,ui_SwSetTimeRec,ui_PNtrivent,ui_BtnLineBKN1,ui_BtnLineSmes1,\
                          ui_BtmLineSmes2,ui_BtnLineKotG2,ui_BtnLineKotG1,ui_BtnLineKotE1,ui_BtnLineRec,\
                          ui_ImgNasosREC,ui_ImgNasosKotG,ui_PnVentSt,ui_SwSetVentSpeed,ui_ImgVent,\
                          ui_LbCurrVentIntakeTemp,ui_LbCurrVentOutTemp,ui_ImgTrivent,ui_BtnLineKot,\
                          ui_PnEL,ui_LbElF1V,ui_LbElF2V,ui_LbElF3V,ui_LbElF1A,ui_LbElF2A,ui_LbElF3A,\
                          ui_SpinNasosKotG,ui_LbCurrKomTTemp,ui_LbCurrGostTemp,ui_LbCurrKorrTemp,\
                          ui_LbCurrKomSTempP,ui_LbCurrGostTempP,ui_LbCurrKomGTempP,ui_LbCurrKuhnTempP,\
                          ui_LbCurrKomTTempP,ui_LbCurrKorrTempP,ui_LbCurrOutTemp,ui_BtCurrKomSSt,ui_BtCurrKomTSt,\
                          ui_BtCurrGostSt,ui_BtCurrKomGSt,ui_BtCurrKuhnSt,ui_BtCurrKorrSt,ui_SPinNasosRec,ui_btMBst1,ui_RlKomSSetTemp};    
                //////////////////////////////////////////////////////////////////////////////////////////////////
                const char*ChObjtMass[74] = {"ui_SK1","ui_BarBKN","ui_SwSetTempBKN","ui_LbCurrTempBKN",\
                          "ui_BarKotE","ui_SwSetTempKotE","ui_LbCurTempKotE","ui_PnDom","ui_ImgNasosKotE",\
                          "ui_PnNasosSmes","ui_ImgNasosSmes","ui_SPinNasosSmes","ui_SPinNASOSkotE","ui_LbCurrKomSTemp",\
                          "ui_LbCurrKuhnTemp","ui_LbCurrKomGTemp","ui_LbCurrNasosSuTempP","ui_LbCurrNasosSuSpeed",\
                          "ui_SwSetZimSw","ui_BtnLineBKN2","ui_BtnRs232","ui_LbRs232St","ui_BtnWifi",\
                          "ui_LbWifiSt","ui_LbTime","ui_LbCurTempKotG","ui_BarKotG","ui_SwSetTempKotG",\
                          "ui_PnRec","ui_SwSetTimeRec","ui_PNtrivent","ui_BtnLineBKN1","ui_BtnLineSmes1",\
                          "ui_BtmLineSmes2","ui_BtnLineKotG2","ui_BtnLineKotG1","ui_BtnLineKotE1","ui_BtnLineRec",\
                          "ui_ImgNasosREC","ui_ImgNasosKotG","ui_PnVentSt","ui_SwSetVentSpeed","ui_ImgVent",\
                          "ui_LbCurrVentIntakeTemp","ui_LbCurrVentOutTemp","ui_ImgTrivent","ui_BtnLineKot",\
                          "ui_PnEL","ui_LbElF1V","ui_LbElF2V","ui_LbElF3V","ui_LbElF1A","ui_LbElF2A","ui_LbElF3A",\
                          "ui_SpinNasosKotG","ui_LbCurrKomTTemp","ui_LbCurrGostTemp","ui_LbCurrKorrTemp",\
                          "ui_LbCurrKomSTempP","ui_LbCurrGostTempP","ui_LbCurrKomGTempP","ui_LbCurrKuhnTempP",\
                          "ui_LbCurrKomTTempP","ui_LbCurrKorrTempP","ui_LbCurrOutTemp","ui_BtCurrKomSSt","ui_BtCurrKomTSt",\
                          "ui_BtCurrGostSt","ui_BtCurrKomGSt","ui_BtCurrKuhnSt","ui_BtCurrKorrSt","ui_SPinNasosRec","ui_btMBst1","ui_RlKomSSetTemp"};
                //////////////////////////////////////////////////////////////////////////////////////////////////
        
    while (String(ObjToSet) != ChObjtMass[LvId]) { LvId = LvId+1;}
    lv_obj_t* LvObjkt = LwObjtMass[LvId];
////////////////////////////////////////////////////////////////////////////////////
    if ( String(objDataTipe)  == "TempSw")
    { 
        int GetSwId = lv_dropdown_get_option_index(LvObjkt, ObjData);
        lv_dropdown_set_selected(LvObjkt, GetSwId);
      
    }
////////////////////////////////////////////////////////////////////////////////////
    if ( String(objDataTipe)  == "TempGet")
    { 

      String ObjDataA = String(ObjData)+"°";      // v2.2: шрифт Inter - со знаком градуса
      const char* ObjDatac = ObjDataA.c_str();
       lv_label_set_text(LvObjkt, ObjDatac);
    }
////////////////////////////////////////////////////////////////////////////////////
    if ( String(objDataTipe)  == "ObjStatus")
    { 
     if(String(ObjData) == "0") {lv_obj_set_style_bg_opa(LvObjkt, 0, LV_PART_MAIN | LV_STATE_DEFAULT); }
     else if(String(ObjData) == "1") {lv_obj_set_style_bg_opa(LvObjkt, 255, LV_PART_MAIN | LV_STATE_DEFAULT);}
    }

    if ( String(objDataTipe)  == "SpinOpa")
    { 
     if(String(ObjData) == "0") {lv_obj_set_style_arc_opa(LvObjkt, 0, LV_PART_INDICATOR | LV_STATE_DEFAULT); }
     else if(String(ObjData) == "1") {lv_obj_set_style_arc_opa(LvObjkt, 170, LV_PART_INDICATOR | LV_STATE_DEFAULT);}
    }

    if ( String(objDataTipe)  == "SetBarVal")
    { 
     int Val = atoi(ObjData);
     lv_bar_set_value(LvObjkt, Val, LV_ANIM_OFF);
     
    }
   


////////////////////////////////////////////////////////////////////////////////////
    if ( String(objDataTipe)  == "TempSwByIndex")
    { 
        int obkt =  atol(ObjData);
        //Serial.printf("Winter/Summer in get setting changed to: %d\n", obkt);
        //int GetSwId = lv_dropdown_get_option_index(LvObjkt, ObjData);
        lv_dropdown_set_selected(LvObjkt, obkt);
      
    }




if (String(objDataTipe) == "TempRlGet") {

    
    const char* options = lv_roller_get_options(LvObjkt);
    

    uint16_t index = 0;
    bool found = false;
    const char* start = options;
    const char* ptr = options;

    // Проходим по всей строке опций
    while (*ptr) {
        // Конец опции наступает при символе новой строки или конце строки
        if (*ptr == '\n' || *(ptr + 1) == '\0') {
            // Определяем конец текущей опции
            const char* end = (*ptr == '\n') ? ptr : ptr + 1;
            size_t length = end - start;
            
            // Для последней опции, когда нет \n
            if (*ptr != '\n' && *(ptr + 1) == '\0') {
                length++;
            }
            
            // Сравниваем с целевым значением
            size_t target_len = strlen(ObjData);
            if (target_len == length) {
                if (strncmp(start, ObjData, length) == 0) {
                    found = true;
                    break;
                }
            }
            
            // Переходим к следующей опции
            start = ptr + 1;
            index++;
        }
        ptr++;
    }

    if (found) {
        lv_roller_set_selected(LvObjkt, index, LV_ANIM_OFF);
        //Serial.println(index);
    }
}

       
    





}   
