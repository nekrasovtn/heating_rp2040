ARG BUILD_ARCH=amd64
FROM ghcr.io/home-assistant/${BUILD_ARCH}-base:3.20

ARG BUILD_ARCH
RUN apk add --no-cache python3 py3-aiohttp py3-cryptography ca-certificates
# USB для первой прошивки RP2040 из приложения - необязательно: нет пакета в этой сборке - приложение
# работает и без него (кнопка «USB к компьютеру с HA» тогда подскажет другой способ)
RUN (timeout 180 apk add --no-cache libusb py3-usb \
     || echo "py3-usb недоступен - прошивка RP2040 через USB HA отключена") || true

# ADB нужен developer-мастеру установки и восстановления TPP06 по локальной сети.
RUN (timeout 180 apk add --no-cache android-tools \
     || echo "android-tools недоступен - установка и восстановление TPP06 отключены") || true

# esptool + pyserial - прошивка экрана и термостатов по USB компьютера с HA (из любого браузера).
# Тоже необязательно: не поставилось - этот способ подскажет другой (браузер / файлы).
RUN (timeout 300 apk add --no-cache py3-pyserial py3-pip py3-cryptography py3-yaml \
     && timeout 300 pip3 install --no-cache-dir --break-system-packages "esptool>=4.7,<6" \
     || echo "esptool недоступен - прошивка ESP32 через USB HA отключена") || true

ARG BUILD_VERSION
COPY app /app
RUN echo "${BUILD_VERSION}" > /app/VERSION
WORKDIR /app
ENTRYPOINT []
CMD ["sh", "/app/run.sh"]
