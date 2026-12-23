ARG BUILD_ARCH=amd64
FROM ghcr.io/home-assistant/${BUILD_ARCH}-base:3.20

ARG BUILD_ARCH
ARG CHISEL_VERSION=1.13.1
RUN apk add --no-cache python3 py3-aiohttp py3-cryptography ca-certificates curl
RUN set -eu; \
    case "${BUILD_ARCH}" in \
      amd64) chisel_arch=amd64 ;; \
      aarch64) chisel_arch=arm64 ;; \
      armv7) chisel_arch=armv7 ;; \
      *) echo "Unsupported architecture: ${BUILD_ARCH}" >&2; exit 1 ;; \
    esac; \
    archive="chisel_${CHISEL_VERSION}_linux_${chisel_arch}.gz"; \
    base="https://github.com/jpillora/chisel/releases/download/v${CHISEL_VERSION}"; \
    curl -fsSL "$base/$archive" -o /tmp/chisel.gz; \
    curl -fsSL "$base/chisel_${CHISEL_VERSION}_checksums.txt" -o /tmp/chisel-checksums.txt; \
    expected="$(awk -v file="$archive" '$2 == file {print $1}' /tmp/chisel-checksums.txt)"; \
    test -n "$expected"; \
    echo "$expected  /tmp/chisel.gz" | sha256sum -c -; \
    gzip -dc /tmp/chisel.gz > /tmp/chisel; \
    install -m 0755 /tmp/chisel /usr/local/bin/chisel; \
    rm -f /tmp/chisel /tmp/chisel.gz /tmp/chisel-checksums.txt
# USB для первой прошивки RP2040 из приложения - необязательно: нет пакета в этой сборке - приложение
# работает и без него (кнопка «USB к компьютеру с HA» тогда подскажет другой способ)
RUN (timeout 180 apk add --no-cache libusb py3-usb \
     || echo "py3-usb недоступен - прошивка RP2040 через USB HA отключена") || true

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
