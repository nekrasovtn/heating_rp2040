from __future__ import annotations

from urllib.parse import urlencode
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, field_validator

from .config import Settings
from .security import LeaseSigner
from .services import ActivationError, LeaseError, activate_home, disconnect_home, issue_lease
from .web import templates
from .plans import home_domain

router = APIRouter()
bearer = HTTPBearer(auto_error=False)


def pool(request: Request):
    return request.app.state.pool


def settings(request: Request) -> Settings:
    return request.app.state.settings


class ActivationRequest(BaseModel):
    code: str = Field(min_length=40, max_length=128)
    client_secret: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{43}$", repr=False)
    label: str | None = Field(default=None, max_length=80)

    @field_validator("label")
    @classmethod
    def clean_label(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if any(ord(character) < 32 for character in value):
            raise ValueError("control characters are not allowed")
        return value or None


@router.get("/connect/api/v1/health")
async def health(request: Request):
    async with request.app.state.pool.acquire() as connection:
        await connection.fetchval("SELECT 1")
    return {"status": "ok"}


@router.get("/connect/api/v1/public-key")
async def public_key(config: Settings = Depends(settings)):
    return {"algorithm": "Ed25519", "key": LeaseSigner(config.lease_key).public_key}


@router.get("/connect/activate", response_class=HTMLResponse)
async def activation_landing(request: Request, code: str = ""):
    if not 40 <= len(code) <= 128:
        raise HTTPException(status_code=404)
    query = urlencode({"server": request.app.state.settings.public_url, "activation": code})
    return templates.TemplateResponse(
        request=request,
        name="activate.html",
        context={"code": code, "deep_link": f"boilernaya://connect?{query}"},
    )


@router.post("/connect/api/v1/homes/activate", status_code=201)
async def activate(payload: ActivationRequest, request: Request):
    try:
        return await activate_home(
            request.app.state.pool, request.app.state.settings, payload.code, payload.label, payload.client_secret
        )
    except ActivationError as exc:
        status = 503 if str(exc) == "no_available_tunnel_ports" else 400
        raise HTTPException(status_code=status, detail=str(exc)) from exc


@router.post("/connect/api/v1/homes/lease")
async def lease(request: Request, credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="home_bearer_token_required")
    try:
        return await issue_lease(request.app.state.pool, request.app.state.settings, credentials.credentials)
    except LeaseError as exc:
        status = {"subscription_inactive": 403, "wrong_tunnel_node": 503}.get(str(exc), 401)
        raise HTTPException(status_code=status, detail=str(exc)) from exc


@router.post("/connect/api/v1/homes/disconnect")
async def disconnect(request: Request, credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="home_bearer_token_required")
    try:
        return await disconnect_home(request.app.state.pool, credentials.credentials)
    except LeaseError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc


@router.get("/connect/home/{home_id}")
async def enter_home(home_id: str, request: Request):
    try:
        parsed_home_id = uuid.UUID(home_id)
    except ValueError as exc:
        raise HTTPException(status_code=404) from exc
    async with request.app.state.pool.acquire() as connection:
        exists = await connection.fetchval(
            "SELECT 1 FROM homes WHERE id=$1 AND status='active' AND subscription_until>now() "
            "AND tunnel_node=$2", parsed_home_id, request.app.state.settings.node
        )
        domain = await connection.fetchval("SELECT value FROM server_settings WHERE key=$1",
                                           "applied:" + request.app.state.settings.node)
    if not exists:
        raise HTTPException(status_code=404)
    if domain:
        if domain != request.app.state.settings.homes_domain:
            raise HTTPException(503)
        return RedirectResponse(url=f"https://{parsed_home_id}.{home_domain(domain)}/", status_code=302)
    response = RedirectResponse(url="/", status_code=302)
    response.set_cookie(
        "connect_home",
        home_id,
        max_age=30 * 24 * 60 * 60,
        secure=True,
        httponly=True,
        samesite="lax",
        path="/",
    )
    return response
