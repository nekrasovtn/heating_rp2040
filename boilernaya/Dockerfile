ARG BUILD_ARCH=amd64
FROM ghcr.io/home-assistant/${BUILD_ARCH}-base:3.20

RUN apk add --no-cache python3 py3-aiohttp py3-usb libusb

ARG BUILD_VERSION
COPY app /app
RUN echo "${BUILD_VERSION}" > /app/VERSION
WORKDIR /app
ENTRYPOINT []
CMD ["sh", "/app/run.sh"]
