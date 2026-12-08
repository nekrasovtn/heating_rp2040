 
 

///получаем температуру из выпадающих списков
int  GetObgktData(const lv_obj_t* objktToSend)
{

char buf_ui_SwSetTemp[3];    
lv_dropdown_get_selected_str(objktToSend, buf_ui_SwSetTemp,0);
String stprt(buf_ui_SwSetTemp);
const int prt = stprt.toInt();

return prt;
}
/*

char* GetObgktDataCh(const lv_obj_t* objktToSend)
{

char buf_ui_SwSetTemp[16];    
lv_dropdown_get_selected_str(objktToSend, buf_ui_SwSetTemp,10);
//String stprt(buf_ui_SwSetTemp);
//const int prt = stprt.toInt();

return buf_ui_SwSetTemp;
}

*/


