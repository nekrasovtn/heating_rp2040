// Нужен ТОЛЬКО при сборке в Arduino IDE. Проще: прошить из приложения «Бойлерная» - оно само передаст
// WiFi и адрес HA по USB, или ввести сеть на экране (настройки -> WiFi).
// Скопируйте этот файл в secrets.h (secrets.h в репозиторий не попадает) и впишите данные.
#define BN_WIFI_SSID      ""
#define BN_WIFI_PASSWORD  ""
#define BN_HA_HOST        ""          // адрес Home Assistant, например 192.168.1.10
