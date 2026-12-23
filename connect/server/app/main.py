from __future__ import annotations

import ipaddress
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .admin import router as admin_router
from .api import router as api_router
from .config import Settings
from .db import create_pool, migrate
from .web import BASE_DIR

MIGRATIONS = Path(__file__).resolve().parent.parent / "migrations"


class SlidingWindowLimiter:
    def __init__(self) -> None:
        self._requests: dict[tuple[str, str], deque[float]] = defaultdict(deque)

    def allow(self, bucket: str, identity: str, limit: int, window: int = 60) -> bool:
        now = time.monotonic()
        key = (bucket, identity)
        entries = self._requests[key]
        while entries and entries[0] <= now - window:
            entries.popleft()
        if len(entries) >= limit:
            return False
        entries.append(now)
        if len(self._requests) > 10000:
            self._requests = {k: v for k, v in self._requests.items() if v and v[-1] > now - window}
        return True


limiter = SlidingWindowLimiter()


def request_ip(request: Request) -> str:
    direct = request.client.host if request.client else "unknown"
    if direct in {"127.0.0.1", "::1"}:
        forwarded = request.headers.get("x-forwarded-for", "").split(",", 1)[0].strip()
        try:
            return str(ipaddress.ip_address(forwarded))
        except ValueError:
            pass
    return direct


@asynccontextmanager
async def lifespan(app: FastAPI):
    pool = await create_pool(app.state.settings.database_url)
    app.state.pool = pool
    await migrate(pool, MIGRATIONS)
    try:
        yield
    finally:
        await pool.close()


def create_app(settings: Settings | None = None) -> FastAPI:
    config = settings or Settings.from_env()
    app = FastAPI(
        title="Бойлерная Connect",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )
    app.state.settings = config
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=[config.domain, "127.0.0.1", "localhost"])

    @app.middleware("http")
    async def security_controls(request: Request, call_next):
        path = request.url.path
        if request.method == "POST" and path.startswith("/connect/admin/"):
            origin = request.headers.get("origin", "")
            fetch_site = request.headers.get("sec-fetch-site", "").lower()
            # Некоторые мобильные браузеры не отправляют Origin даже для same-origin форм.
            # Неверный Origin всегда запрещён; остальные действия дополнительно требуют
            # SameSite admin session и действительный CSRF token, login — пароль и TOTP.
            if origin and origin != config.public_url:
                return JSONResponse(status_code=403, content={"detail": "invalid_origin"})
            if not origin and fetch_site not in {"", "same-origin", "none"}:
                return JSONResponse(status_code=403, content={"detail": "invalid_origin"})
        if request.method == "POST" and path == "/connect/api/v1/homes/activate":
            if not limiter.allow("activation", request_ip(request), 10):
                return JSONResponse(status_code=429, content={"detail": "rate_limited"})
        if request.method == "POST" and path == "/connect/admin/login":
            if not limiter.allow("admin-login", request_ip(request), 5):
                return JSONResponse(status_code=429, content={"detail": "rate_limited"})
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; "
            "frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
        )
        if path.startswith("/connect/admin") or path == "/connect/activate":
            response.headers["Cache-Control"] = "no-store"
        return response

    app.include_router(api_router)
    app.include_router(admin_router)
    app.mount("/connect/static", StaticFiles(directory=str(BASE_DIR / "static")), name="connect-static")
    return app


app = create_app()
