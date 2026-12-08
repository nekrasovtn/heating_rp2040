

#ifndef DO_MQTT_H
#define DO_MQTT_H

#include <WiFi.h>
#include <PubSubClient.h>


// Конфигурация MQTT
#include "net_config.h"   // адрес и вход MQTT - из памяти модуля
const int mqtt_port = 1883;
const unsigned long MQTT_RECONNECT_INTERVAL = 10000;
const unsigned long PUBLISH_INTERVAL = 2000;         // Интервал проверки изменений
const unsigned long FORCE_PUBLISH_INTERVAL = 5000;   // Интервал принудительной отправки

// Глобальные переменные
WiFiClient espClient;
PubSubClient client(espClient);
unsigned long lastMqttReconnect = 0;
unsigned long lastPublishCheck = 0;
unsigned long lastForcePublish = 0;  // Время последней принудительной отправки

// Кеши предыдущих значений
int16_t prevData[18] = {0};
int16_t prevSettings[8] = {0};
bool prevStatuses[9] = {false};

// Функция инициализации MQTT
void mqttSetup() {
    if (g_net.mqtt.length()) client.setServer(g_net.mqtt.c_str(), mqtt_port);
    
    // Инициализация предыдущих значений
    for (int i = 0; i < 18; i++) prevData[i] = 0;
    for (int i = 0; i < 8; i++) prevSettings[i] = 0;
    for (int i = 0; i < 9; i++) prevStatuses[i] = false;
}

// Вспомогательная функция для публикации данных
void publishData(const char* topic, const char* value) {
    if (client.connected()) {
        client.publish(topic, value);
        Serial.printf("[MQTT] Published: %s = %s\n", topic, value);
    }
}

// Принудительная публикация всех данных
void forcePublishAll() {
    // Данные
    for (int i = 1; i < 18; i++) {
        char topic[50];
        snprintf(topic, sizeof(topic), "kotelnaya/data/%d", i);
        char value[10];
        snprintf(value, sizeof(value), "%d", ReadData(i));
        publishData(topic, value);
        prevData[i] = ReadData(i);  // Обновляем кеш
    }
    
    // Настройки
    for (int i = 0; i < 8; i++) {
        char topic[50];
        snprintf(topic, sizeof(topic), "kotelnaya/settings/%d", i);
        char value[10];
        snprintf(value, sizeof(value), "%d", ReadSetting(i));
        publishData(topic, value);
        prevSettings[i] = ReadSetting(i);  // Обновляем кеш
    }
    
    // Статусы
    for (int i = 1; i < 9; i++) {
        char topic[50];
        snprintf(topic, sizeof(topic), "kotelnaya/status/%d", i);
        char value[2];
        value[0] = ReadStatus(i) ? '1' : '0';
        value[1] = '\0';
        publishData(topic, value);
        prevStatuses[i] = ReadStatus(i);  // Обновляем кеш
    }
}

// Проверка изменений и публикация
void checkAndPublishChanges() {
    // Проверка данных (температуры и другие значения)
    for (int i = 1; i < 18; i++) {
        int16_t current = ReadData(i);
        if (current != prevData[i]) {
            char topic[50];
            snprintf(topic, sizeof(topic), "kotelnaya/data/%d", i);
            
            char value[10];
            snprintf(value, sizeof(value), "%d", current);
            
            publishData(topic, value);
            prevData[i] = current;
        }
    }
    
    // Проверка настроек
    for (int i = 0; i < 8; i++) {
        int16_t current = ReadSetting(i);
        if (current != prevSettings[i]) {
            char topic[50];
            snprintf(topic, sizeof(topic), "kotelnaya/settings/%d", i);
            
            char value[10];
            snprintf(value, sizeof(value), "%d", current);
            
            publishData(topic, value);
            prevSettings[i] = current;
        }
    }
    
    // Проверка статусов оборудования
    for (int i = 1; i < 9; i++) {
        bool current = ReadStatus(i);
        if (current != prevStatuses[i]) {
            char topic[50];
            snprintf(topic, sizeof(topic), "kotelnaya/status/%d", i);
            
            char value[2];
            value[0] = current ? '1' : '0';
            value[1] = '\0';
            
            publishData(topic, value);
            prevStatuses[i] = current;
        }
    }
}

// Основной цикл обработки MQTT
void mqttLoop() {
    // Подключение/переподключение
    if (!client.connected()) {
        unsigned long now = millis();
        if (now - lastMqttReconnect > MQTT_RECONNECT_INTERVAL) {
            lastMqttReconnect = now;
            Serial.print("Attempting MQTT connection...");
            if (g_net.mqtt.length() && client.connect("kotelnaya", g_net.mqttUser.c_str(), g_net.mqttPass.c_str())) {
                //Serial.println("connected");
                // Принудительная отправка после подключения
                forcePublishAll();
            } else {
                Serial.println("failed");
            }
        }
        return;
    }
    
    // Обслуживание клиента
    client.loop();
    
    unsigned long now = millis();
    
    // Периодическая принудительная отправка
    if (now - lastForcePublish > FORCE_PUBLISH_INTERVAL) {
        lastForcePublish = now;
        forcePublishAll();
    }
    // Проверка изменений с интервалом
    else if (now - lastPublishCheck > PUBLISH_INTERVAL) {
        lastPublishCheck = now;
        checkAndPublishChanges();
    }
}

#endif // DO_MQTT_H
