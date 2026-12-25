"""Authenticated admin UI. The API has no sudo, signing key or writable release directory."""

import asyncio
import json
from pathlib import Path

from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import HTMLResponse

from .admin import current_admin, page, redirect_admin, require_post_admin
from .db import audit
from .web import templates

router = APIRouter(prefix="/connect/admin/updates")
SOCKET = Path("/run/boilernaya-updater/control.sock")
STATUS = Path("/var/lib/boilernaya-updater/status.json")
CHANNELS = {"developer": "Developer", "beta": "Бета", "stable": "Стабильный"}


def status():
    try:
        if SOCKET.is_socket():
            return json.loads(STATUS.read_text())
    except (OSError, ValueError):
        pass
    return None


templates.env.globals["release_status"] = status


async def submit(action, target):
    reader, writer = await asyncio.open_unix_connection(str(SOCKET))
    try:
        writer.write(f"{action} {target}\n".encode("ascii"))
        await writer.drain()
        return await reader.read(8) == b"ok"
    finally:
        writer.close()
        await writer.wait_closed()


@router.get("", response_class=HTMLResponse)
async def updates(request: Request):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    return page(request, "updates.html", admin, info=status(), channels=CHANNELS)


@router.get("/status")
async def update_status(request: Request):
    if not await current_admin(request):
        raise HTTPException(401)
    info = status()
    if not info:
        raise HTTPException(503)
    return {"busy": info["busy"], "message": info["message"]}


@router.post("")
async def change_release(request: Request, csrf: str = Form(), action: str = Form(), target: str = Form()):
    admin = await require_post_admin(request, csrf)
    info = status()
    if not info:
        raise HTTPException(503)
    if info["busy"]:
        raise HTTPException(409)
    if action == "check":
        if target not in CHANNELS:
            raise HTTPException(400)
    else:
        key = {"install": "candidate", "rollback": "previous"}.get(action)
        if not key or not info.get(key) or info[key]["id"] != target:
            raise HTTPException(409)
    await audit(
        request.app.state.pool,
        "update_requested",
        admin_id=admin["id"],
        details=json.dumps({"action": action, "target": target}),
    )
    try:
        accepted = await asyncio.wait_for(submit(action, target), timeout=3)
    except (OSError, TimeoutError) as exc:
        raise HTTPException(503) from exc
    if not accepted:
        raise HTTPException(409)
    if request.headers.get("accept") == "application/json":
        return {"accepted": True}
    return redirect_admin("/updates")
