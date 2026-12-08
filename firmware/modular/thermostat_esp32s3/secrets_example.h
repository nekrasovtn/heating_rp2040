// Скопируйте этот файл в secrets.h (рядом, в той же папке) и впишите данные своей сети (WiFi нужен только для быстрого обновления; MQTT термостату не нужен).
// secrets.h в репозиторий не попадает (.gitignore). Достаточно ОДИН раз прошить экран со своим
// secrets.h: модуль сохранит эти данные в своей памяти (NVS), и прошивки, пришедшие обновлением
// (без secrets.h), будут брать их оттуда.
#define BN_WIFI_SSID      ""
#define BN_WIFI_PASSWORD  ""
#define BN_MQTT_SERVER    ""          // адрес Home Assistant / MQTT-брокера, например 192.168.1.10
#define BN_MQTT_USER      ""
#define BN_MQTT_PASSWORD  ""
