//////////////////////////////////////////////////
int* objktSwParce(const lv_obj_t* objktToSend)
{
    String get_optStr(lv_dropdown_get_options(objktToSend));
    int lght = 1+ get_optStr.length(); 
    char getSW_Temp[lght];
     
    get_optStr.toCharArray(getSW_Temp, lght); 
  GParser data(getSW_Temp, '\n');
  int am = data.split(); // получаем количество данных
  int outSw[am];
    for (byte i = 0; i < am; i++) {
         outSw[i] = data.getInt(i);
        }
    return outSw;
}
///////////////////////////////////////////////////////
/*int* objktParceTipic(char* topic){

  ///////////////////////////////////////////////////////
/*void mqtt_publ_get_temp(const char* topicToGet, const lv_obj_t* objktToSend)
{
    int* potok = objktSwParce(objktToSend);
    
}
*/