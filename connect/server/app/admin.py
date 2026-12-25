from __future__ import annotations

import hmac
import uuid
from datetime import timedelta
from urllib.parse import quote

import pyotp
import qrcode
import qrcode.image.svg
from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from starlette.concurrency import run_in_threadpool

from .db import audit
from .plans import INVITATIONS, LIFETIME_END, TERMS, home_domain
from .security import digest, new_token, utcnow, verify_password
from .services import create_activation
from .web import templates

router = APIRouter(prefix="/connect/admin")


def alias(value: str) -> str:
    value = value.strip()
    if "@" in value or "://" in value or sum(c.isdigit() for c in value) >= 10 or not value.isprintable():
        raise HTTPException(400, "Используйте условное название без контактов и ссылок.")
    return value


def redirect_admin(path: str = "") -> RedirectResponse:
    return RedirectResponse(f"/connect/admin{path}", status_code=303)


async def current_admin(request: Request):
    token = request.cookies.get("connect_admin", "")
    if len(token) < 40:
        return None
    async with request.app.state.pool.acquire() as connection:
        return await connection.fetchrow(
            "SELECT s.token_hash, s.csrf_hash, s.expires_at, u.id, u.username "
            "FROM admin_sessions s JOIN admin_users u ON u.id=s.admin_id "
            "WHERE s.token_hash=$1 AND s.expires_at>now() AND NOT u.disabled",
            digest(token),
        )


def valid_csrf(request: Request, admin, csrf: str) -> bool:
    cookie = request.cookies.get("connect_csrf", "")
    return bool(
        cookie
        and csrf
        and hmac.compare_digest(cookie, csrf)
        and hmac.compare_digest(admin["csrf_hash"], digest(csrf))
    )


async def require_post_admin(request: Request, csrf: str):
    admin = await current_admin(request)
    if not admin:
        raise HTTPException(status_code=401)
    if not valid_csrf(request, admin, csrf):
        raise HTTPException(status_code=403, detail="invalid_csrf")
    return admin


def page(request: Request, name: str, admin=None, **context):
    settings = request.app.state.settings
    return templates.TemplateResponse(
        request=request,
        name=name,
        context={
            "admin": admin,
            "terms": TERMS,
            "invitations": INVITATIONS,
            "provisioned": settings.homes_domain,
            "domain": settings.domain,
            "node": settings.node,
            "csrf": request.cookies.get("connect_csrf", ""),
            **context,
        },
    )


@router.get("/login", response_class=HTMLResponse)
async def login_page(request: Request):
    if await current_admin(request):
        return redirect_admin()
    return page(request, "login.html", error="")


@router.post("/login", response_class=HTMLResponse)
async def login(
    request: Request,
    username: str = Form(default="", max_length=32),
    password: str = Form(default="", max_length=256),
    totp: str = Form(default="", max_length=6),
):
    username = username.strip().lower()
    async with request.app.state.pool.acquire() as connection:
        user = await connection.fetchrow("SELECT * FROM admin_users WHERE username=$1", username)
        password_ok = False
        if user and not user["disabled"]:
            password_ok = await run_in_threadpool(verify_password, user["password_hash"], password)
        totp_ok = bool(
            user and len(totp) == 6 and pyotp.TOTP(user["totp_secret"]).verify(totp, valid_window=1)
        )
        if not user or user["disabled"] or not password_ok or not totp_ok:
            return page(request, "login.html", error="Неверный логин, пароль или код приложения")
        token = new_token(32)
        csrf = new_token(32)
        expires = utcnow() + timedelta(seconds=request.app.state.settings.session_seconds)
        async with connection.transaction():
            await connection.execute("DELETE FROM admin_sessions WHERE expires_at<=now()")
            await connection.execute(
                "INSERT INTO admin_sessions(token_hash, admin_id, csrf_hash, expires_at) VALUES($1,$2,$3,$4)",
                digest(token),
                user["id"],
                digest(csrf),
                expires,
            )
            await audit(connection, "admin_login", admin_id=user["id"])
    response = redirect_admin()
    response.set_cookie(
        "connect_admin",
        token,
        max_age=request.app.state.settings.session_seconds,
        secure=True,
        httponly=True,
        samesite="strict",
        path="/connect/admin",
    )
    response.set_cookie(
        "connect_csrf",
        csrf,
        max_age=request.app.state.settings.session_seconds,
        secure=True,
        httponly=False,
        samesite="strict",
        path="/connect/admin",
    )
    return response


@router.post("/logout")
async def logout(request: Request, csrf: str = Form(default="")):
    admin = await require_post_admin(request, csrf)
    async with request.app.state.pool.acquire() as connection:
        await connection.execute("DELETE FROM admin_sessions WHERE token_hash=$1", admin["token_hash"])
        await audit(connection, "admin_logout", admin_id=admin["id"])
    response = redirect_admin("/login")
    response.delete_cookie("connect_admin", path="/connect/admin")
    response.delete_cookie("connect_csrf", path="/connect/admin")
    return response


@router.get("/activation", response_class=HTMLResponse)
async def activation_page(request: Request):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    async with request.app.state.pool.acquire() as connection:
        settings_rows = await connection.fetch("SELECT key,value FROM server_settings")
    values = {row["key"]: row["value"] for row in settings_rows}
    return page(request, "activation.html", admin, values=values)


@router.post("/activation", response_class=HTMLResponse)
async def activation_create(
    request: Request,
    plan: str = Form(default="trial"),
    duration_days: int = Form(default=30),
    term: str = Form(default="custom"),
    minutes: int = Form(default=1440),
    label: str = Form(default="", max_length=80),
    csrf: str = Form(default=""),
):
    admin = await require_post_admin(request, csrf)
    try:
        activation = await create_activation(
            request.app.state.pool, admin["id"], plan, duration_days, term, minutes, alias(label) or None
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="invalid_activation_parameters") from exc
    link = f"{request.app.state.settings.public_url}/connect/activate?code={activation['code']}"
    deep_link = f"boilernaya://connect?server={quote(request.app.state.settings.public_url, safe='')}&activation={quote(activation['code'], safe='')}"
    image = qrcode.make(deep_link, image_factory=qrcode.image.svg.SvgPathImage, box_size=16, border=2)
    qr_svg = image.to_string().decode("utf-8")
    return page(request, "activation-created.html", admin, activation=activation, link=link, qr_svg=qr_svg)


@router.post("/invitations/{invitation_id}/cancel")
async def cancel_invitation(request: Request, invitation_id: uuid.UUID, csrf: str = Form(default="")):
    admin = await require_post_admin(request, csrf)
    async with request.app.state.pool.acquire() as connection, connection.transaction():
        result = await connection.execute(
            "UPDATE activation_codes SET expires_at=now(), label=NULL WHERE id=$1 AND used_at IS NULL AND expires_at>now()",
            invitation_id,
        )
        if result != "UPDATE 1":
            raise HTTPException(409, "Приглашение уже использовано или истекло")
        await audit(
            connection,
            "invitation_cancelled",
            admin_id=admin["id"],
            details=f'{{"invitation":"{invitation_id}"}}',
        )
    return redirect_admin("/invitations")


async def change_home(request: Request, home_id: uuid.UUID, action: str, admin, days: int = 30, label=""):
    async with request.app.state.pool.acquire() as connection:
        async with connection.transaction():
            if action == "clear_alias":
                # Acquire invitation before home, as in activate_home.
                await connection.execute("UPDATE activation_codes SET label=NULL WHERE used_home=$1", home_id)
                result = await connection.execute(
                    "UPDATE homes SET label=$2 WHERE id=$1", home_id, f"Дом {home_id.hex[:8]}"
                )
                if result != "UPDATE 1":
                    raise HTTPException(404)
                await audit(connection, "home_clear_alias", admin_id=admin["id"], home_id=home_id)
                return
            home = await connection.fetchrow("SELECT * FROM homes WHERE id=$1 FOR UPDATE", home_id)
            if not home or home["status"] == "revoked":
                raise HTTPException(status_code=404)
            if action == "suspend":
                await connection.execute(
                    "UPDATE homes SET status='suspended', config_version=config_version+1, tunnel_online=false WHERE id=$1",
                    home_id,
                )
            elif action == "resume":
                await connection.execute(
                    "UPDATE homes SET status='active', config_version=config_version+1 WHERE id=$1", home_id
                )
            elif action == "rename":
                if not 1 <= len(label.strip()) <= 80:
                    raise HTTPException(400)
                await connection.execute("UPDATE homes SET label=$2 WHERE id=$1", home_id, alias(label))
            elif action == "lifetime":
                await connection.execute(
                    "UPDATE homes SET subscription_until=$2, lifetime=true, plan='standard', "
                    "config_version=config_version+1 WHERE id=$1",
                    home_id,
                    LIFETIME_END,
                )
            elif action == "extend":
                if home["lifetime"]:
                    raise HTTPException(409, "Подписка уже бессрочна")
                if not 1 <= days <= 3660:
                    raise HTTPException(status_code=400)
                await connection.execute(
                    "UPDATE homes SET plan='standard', subscription_until=greatest(subscription_until,now())+($2||' days')::interval, "
                    "config_version=config_version+1 WHERE id=$1",
                    home_id,
                    str(days),
                )
            elif action == "revoke":
                await connection.execute(
                    "UPDATE homes SET status='revoked', revoked_at=now(), config_version=config_version+1, "
                    "tunnel_online=false WHERE id=$1",
                    home_id,
                )
            else:
                raise HTTPException(status_code=400)
            await audit(
                connection,
                f"home_{action}",
                admin_id=admin["id"],
                home_id=home_id,
                details=f'{{"days":{days}}}' if action == "extend" else "{}",
            )


@router.post("/homes/{home_id}/{action}")
async def home_action(
    home_id: uuid.UUID,
    action: str,
    request: Request,
    days: int = Form(default=30),
    label: str = Form(default="", max_length=80),
    csrf: str = Form(default=""),
):
    admin = await require_post_admin(request, csrf)
    await change_home(request, home_id, action, admin, days, label)
    return redirect_admin(f"/homes/{home_id}")


@router.get("/settings", response_class=HTMLResponse)
async def settings_page(request: Request):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    async with request.app.state.pool.acquire() as connection:
        rows = await connection.fetch("SELECT key,value FROM server_settings")
    values = {row["key"]: row["value"] for row in rows}
    return page(
        request,
        "settings.html",
        admin,
        values=values,
        lease_hours=request.app.state.settings.lease_seconds // 3600,
        fingerprint=request.app.state.settings.chisel_fingerprint,
    )


@router.post("/settings")
async def settings_update(
    request: Request,
    default_plan: str = Form(default="trial"),
    default_duration_days: int = Form(default=30),
    default_term: str = Form(default="custom"),
    minutes: int = Form(default=1440),
    csrf: str = Form(default=""),
):
    admin = await require_post_admin(request, csrf)
    if default_term == "lifetime":
        default_plan = "standard"
    if default_term not in TERMS or minutes not in INVITATIONS:
        raise HTTPException(400)
    if default_plan not in {"trial", "standard"} or not 1 <= default_duration_days <= 3660:
        raise HTTPException(status_code=400)
    async with request.app.state.pool.acquire() as connection:
        async with connection.transaction():
            await connection.execute(
                "UPDATE server_settings SET value=$1,updated_at=now() WHERE key='default_plan'", default_plan
            )
            await connection.execute(
                "UPDATE server_settings SET value=$1,updated_at=now() WHERE key='default_duration_days'",
                str(default_duration_days),
            )
            await connection.execute(
                "UPDATE server_settings SET value=$1,updated_at=now() WHERE key='default_term'", default_term
            )
            await connection.execute(
                "UPDATE server_settings SET value=$1,updated_at=now() WHERE key='invitation_minutes'",
                str(minutes),
            )
            await audit(connection, "settings_updated", admin_id=admin["id"])
    return redirect_admin("/settings")


@router.get("/audit", response_class=HTMLResponse)
async def audit_page(request: Request):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    async with request.app.state.pool.acquire() as connection:
        rows = await connection.fetch(
            "SELECT a.created_at,a.action,a.home_id,u.username,h.label, a.details->>'serial' AS serial, "
            "a.details->>'days' AS days,a.details->>'batch' AS batch,a.details->>'sku' AS sku FROM audit_log a "
            "LEFT JOIN admin_users u ON u.id=a.admin_id LEFT JOIN homes h ON h.id=a.home_id "
            "ORDER BY a.created_at DESC LIMIT 200"
        )
    return page(request, "audit.html", admin, rows=rows)


@router.post("/routing")
async def routing(
    request: Request,
    csrf: str = Form(default=""),
    mode: str = Form(),
    domain: str = Form(default=""),
    confirmed: bool = Form(default=False),
):
    admin = await require_post_admin(request, csrf)
    config = request.app.state.settings
    if mode not in {"shared", "prepare", "isolated"}:
        raise HTTPException(400)
    try:
        domain = home_domain(domain) if mode != "shared" else ""
    except ValueError as exc:
        raise HTTPException(400, "Введите имя домена без https:// и звёздочки") from exc
    if mode == "isolated" and (
        not confirmed
        or domain != config.homes_domain
        or domain == config.domain
        or config.domain.endswith("." + domain)
    ):
        raise HTTPException(400, "Сначала настройте DNS, TLS и CONNECT_HOMES_DOMAIN на узле")
    async with request.app.state.pool.acquire() as conn, conn.transaction():
        if mode == "prepare":
            changes = {"candidate": domain}
        else:
            changes = {"candidate": domain, "routing": domain}
        for key, value in changes.items():
            await conn.execute(
                "INSERT INTO server_settings(key,value) VALUES($1,$2) "
                "ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()",
                key + ":" + config.node,
                value,
            )
        await audit(conn, "routing_" + mode, admin_id=admin["id"])
    return redirect_admin("/settings")
