ARG BUILD_ARCH=amd64
FROM ghcr.io/home-assistant/${BUILD_ARCH}-base:3.20

RUN apk add --no-cache python3 py3-aiohttp
# USB для первой прошивки RP2040 из приложения - необязательно: нет пакета в этой сборке - приложение
# работает и без него (кнопка «USB к компьютеру с HA» тогда подскажет другой способ)
RUN (apk add --no-cache libusb py3-usb \
     || apk add --no-cache --repository=https://dl-cdn.alpinelinux.org/alpine/v3.20/community libusb py3-usb \
     || echo "py3-usb недоступен - прошивка RP2040 через USB HA отключена") || true

ARG BUILD_VERSION
COPY app /app
RUN echo "${BUILD_VERSION}" > /app/VERSION
WORKDIR /app
ENTRYPOINT []
CMD ["sh", "/app/run.sh"]
