from __future__ import annotations

import hmac
import uuid
from datetime import timedelta
from urllib.parse import quote

import asyncpg
import pyotp
import qrcode
import qrcode.image.svg
from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from starlette.concurrency import run_in_threadpool

from .db import audit
from .security import digest, new_token, utcnow, verify_password
from .services import create_activation
from .web import templates

router = APIRouter(prefix="/connect/admin")
PAGE_SIZE = 100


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
    return bool(cookie and csrf and hmac.compare_digest(cookie, csrf) and hmac.compare_digest(admin["csrf_hash"], digest(csrf)))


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
            "domain": settings.domain,
            "node": settings.node,
            "csrf": request.cookies.get("connect_csrf", ""),
            **context,
        },
    )


@router.get("", response_class=HTMLResponse)
async def dashboard(request: Request, page_number: int = 1, q: str = ""):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    page_number = max(1, min(page_number, 10000))
    q = q.strip()[:80]
    async with request.app.state.pool.acquire() as connection:
        nodes = await connection.fetch(
            "SELECT node,finished_at,duration_ms,missing,pending, "
            "finished_at < now()-interval '30 seconds' AS stale FROM reconcile_status ORDER BY node"
        )
        stats = await connection.fetchrow(
            "SELECT "
            "count(*) FILTER (WHERE status='active' AND subscription_until>now()) AS active, "
            "count(*) FILTER (WHERE status='active' AND subscription_until>now() AND tunnel_online) AS online, "
            "count(*) FILTER (WHERE status='suspended') AS suspended, "
            "count(*) FILTER (WHERE status='active' AND subscription_until<=now()) AS expired "
            "FROM homes WHERE status!='revoked'"
        )
        total = await connection.fetchval(
            "SELECT count(*) FROM homes WHERE status!='revoked' "
            "AND ($1='' OR label ILIKE '%'||$1||'%' OR id::text=$1)", q
        )
        homes = await connection.fetch(
            "SELECT * FROM homes WHERE status!='revoked' "
            "AND ($1='' OR label ILIKE '%'||$1||'%' OR id::text=$1) "
            "ORDER BY created_at DESC LIMIT $2 OFFSET $3",
            q,
            PAGE_SIZE,
            (page_number - 1) * PAGE_SIZE,
        )
    pages = max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE)
    return page(
        request,
        "dashboard.html",
        admin,
        stats=stats,
        nodes=nodes,
        homes=homes,
        total=total,
        page_number=page_number,
        pages=pages,
        q=q,
        query=quote(q),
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
        totp_ok = bool(user and len(totp) == 6 and pyotp.TOTP(user["totp_secret"]).verify(totp, valid_window=1))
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
        "connect_admin", token, max_age=request.app.state.settings.session_seconds,
        secure=True, httponly=True, samesite="strict", path="/connect/admin",
    )
    response.set_cookie(
        "connect_csrf", csrf, max_age=request.app.state.settings.session_seconds,
        secure=True, httponly=False, samesite="strict", path="/connect/admin",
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
    csrf: str = Form(default=""),
):
    admin = await require_post_admin(request, csrf)
    if plan not in {"trial", "standard"} or not 1 <= duration_days <= 3660:
        raise HTTPException(status_code=400, detail="invalid_activation_parameters")
    activation = await create_activation(request.app.state.pool, admin["id"], plan, duration_days)
    link = f"{request.app.state.settings.public_url}/connect/activate?code={activation['code']}"
    deep_link = f"boilernaya://connect?server={quote(request.app.state.settings.public_url, safe='')}&activation={quote(activation['code'], safe='')}"
    image = qrcode.make(deep_link, image_factory=qrcode.image.svg.SvgPathImage, box_size=16, border=2)
    qr_svg = image.to_string().decode("utf-8")
    return page(request, "activation-created.html", admin, activation=activation, link=link, qr_svg=qr_svg)


async def change_home(request: Request, home_id: uuid.UUID, action: str, admin, days: int = 30):
    async with request.app.state.pool.acquire() as connection:
        async with connection.transaction():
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
            elif action == "extend":
                if not 1 <= days <= 3660:
                    raise HTTPException(status_code=400)
                await connection.execute(
                    "UPDATE homes SET subscription_until=greatest(subscription_until,now())+($2||' days')::interval, "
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
            await audit(connection, f"home_{action}", admin_id=admin["id"], home_id=home_id)


@router.post("/homes/{home_id}/{action}")
async def home_action(
    home_id: uuid.UUID,
    action: str,
    request: Request,
    days: int = Form(default=30),
    csrf: str = Form(default=""),
):
    admin = await require_post_admin(request, csrf)
    await change_home(request, home_id, action, admin, days)
    return redirect_admin()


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
    csrf: str = Form(default=""),
):
    admin = await require_post_admin(request, csrf)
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
            await audit(connection, "settings_updated", admin_id=admin["id"])
    return redirect_admin("/settings")


@router.get("/audit", response_class=HTMLResponse)
async def audit_page(request: Request):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    async with request.app.state.pool.acquire() as connection:
        rows = await connection.fetch(
            "SELECT a.*,u.username,h.label FROM audit_log a "
            "LEFT JOIN admin_users u ON u.id=a.admin_id LEFT JOIN homes h ON h.id=a.home_id "
            "ORDER BY a.created_at DESC LIMIT 200"
        )
    return page(request, "audit.html", admin, rows=rows)
