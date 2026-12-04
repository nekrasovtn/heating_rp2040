ARG BUILD_ARCH=amd64
FROM ghcr.io/home-assistant/${BUILD_ARCH}-base:3.20

RUN apk add --no-cache python3 py3-aiohttp

COPY app /app
WORKDIR /app
ENTRYPOINT []
CMD ["python3", "-u", "/app/server.py"]
