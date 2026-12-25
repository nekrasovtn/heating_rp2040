"""Authenticated operator views. Only aggregate usage and equipment metadata."""

from __future__ import annotations

import asyncio
import shutil
import uuid
from datetime import datetime
from pathlib import Path
from typing import Annotated
from urllib.parse import quote

import qrcode
import qrcode.image.svg
from fastapi import APIRouter, Form, HTTPException, Query, Request
from starlette.concurrency import run_in_threadpool

from . import stock, updates
from .admin import current_admin, page, redirect_admin, require_post_admin
from .web import MOSCOW, templates

router = APIRouter(prefix="/connect/admin")
LIMIT = 30
FILTERS = {
    "all": ("Все дома", "true"),
    "online": ("На связи", "status='active' AND subscription_until>now() AND tunnel_online"),
    "offline": ("Нет связи", "status='active' AND subscription_until>now() AND NOT tunnel_online"),
    "active": ("Действующие", "status='active' AND subscription_until>now()"),
    "expiring": (
        "Истекают за 7 дней",
        "status='active' AND subscription_until>now() AND subscription_until<=now()+interval '7 days'",
    ),
    "expired": ("Истекли", "status='active' AND subscription_until<=now()"),
    "suspended": ("Приостановлены", "status='suspended'"),
    "lifetime": ("Бессрочные", "lifetime"),
    "revoked": ("Отозваны", "status='revoked'"),
}
EVENTS = dict(
    admin_login="Вход в консоль",
    admin_logout="Выход",
    home_activated="Дом подключён",
    home_extend="Продление",
    home_lifetime="Бессрочный доступ",
    home_revoke="Доступ отозван",
    home_suspend="Приостановка",
    home_resume="Возобновление",
    home_rename="Переименование",
    home_clear_alias="Название сброшено",
    home_disconnected="Дом отключён",
    activation_created="Приглашение создано",
    invitation_cancelled="Приглашение отменено",
    settings_updated="Настройки сохранены",
    update_requested="Запрос обновления",
    notices_enabled="Уведомления подключены",
    notice_sent="Рассылка запущена",
    notice_stopped="Рассылка остановлена",
    notice_settings="Параметры акций изменены",
    support_review="Запрос в работе",
    support_answered="Ответ отправлен",
    support_closed="Обращение закрыто",
    warehouse_enabled="Склад подключён",
    model_saved="Модель сохранена",
    batch_created="Партия создана",
    unit_sell="Продажа",
    unit_issue="Бонусный QR создан",
    unit_cancel="Бонусный QR отменён",
    unit_credit="Бонус начислен",
    unit_return="Возврат",
    unit_replace="Гарантийная замена",
    routing_shared="Общий домен",
    routing_prepare="Проект домена",
    routing_isolated="Раздельные домены",
)
templates.env.globals.update(events=EVENTS, stages=stock.STAGES, filters=FILTERS)


def pager(request, total, number):
    pages = max(1, (total + LIMIT - 1) // LIMIT)

    def link(n):
        return (
            request.url.path
            + "?"
            + str(request.query_params.__class__(dict(request.query_params, page_number=n)))
        )

    return dict(number=number, pages=pages, prev=link(number - 1), next=link(number + 1))


async def nodes(db):
    return await db.fetch(
        "SELECT *,finished_at<now()-interval '30 seconds' AS stale FROM reconcile_status ORDER BY node"
    )


async def capacity(db):
    return await db.fetchrow(
        "SELECT count(*) AS total,count(*) FILTER(WHERE home_id IS NULL) AS free FROM tunnel_ports"
    )


async def stock_check(db):
    if not await stock.enabled(db):
        raise HTTPException(409, "Сначала подключите склад в разделе оборудования")


@router.get("")
async def overview(request: Request, period: int = 30, metric: str = "homes", q: str = ""):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    if q:
        return redirect_admin("/homes?q=" + quote(q[:80], safe=""))
    if period not in (7, 30, 90):
        period = 30
    async with request.app.state.pool.acquire() as db:
        stats = await db.fetchrow("""SELECT count(*) AS total,
            count(*) FILTER(WHERE status='active' AND subscription_until>now()) AS active,
            count(*) FILTER(WHERE status='active' AND subscription_until>now() AND tunnel_online) AS online,
            count(*) FILTER(WHERE status='active' AND subscription_until>now()
                             AND subscription_until<=now()+interval '7 days') AS expiring,
            count(*) FILTER(WHERE status='active' AND subscription_until<=now()) AS expired,
            count(*) FILTER(WHERE status='suspended') AS paused,
            count(*) FILTER(WHERE lifetime) AS lifetime
            FROM homes WHERE status!='revoked'""")
        from . import messages

        questions = (
            await db.fetchval("SELECT count(*) FROM support_requests WHERE state='open'")
            if await messages.ready(db)
            else 0
        )
        warehouse = await stock.enabled(db)
        inventory = (
            await db.fetchrow("""SELECT count(*) FILTER(WHERE state='stock') AS available,
              count(*) FILTER(WHERE state='sold') AS sold,
              count(*) FILTER(WHERE stage='issued') AS issued,
              count(*) FILTER(WHERE stage='activated') AS redeemed FROM stock_register""")
            if warehouse
            else None
        )
        sources = {
            "homes": ("Новые дома", "homes", "created_at", "true"),
            "renew": (
                "Продления",
                "audit_log",
                "created_at",
                "action IN ('home_extend','home_lifetime','unit_credit')",
            ),
        }
        if warehouse:
            sources["sales"] = ("Продажи", "stock_units", "sold_at", "replaces IS NULL")
        if metric not in sources:
            metric = "homes"
        _, table, col, where = sources[metric]
        # All SQL identifiers and predicates come from the closed list above.
        series = await db.fetch(
            f"""WITH counts AS (
          SELECT ({col} AT TIME ZONE 'Europe/Moscow')::date AS day,count(*) AS value
          FROM {table} WHERE {where} AND {col} >= now()-($1::int+1)*interval '1 day' GROUP BY 1
        ) SELECT d.day,coalesce(c.value,0) AS value FROM (
          SELECT (now() AT TIME ZONE 'Europe/Moscow')::date-i AS day
          FROM generate_series(0,$1::int-1) i
        ) d LEFT JOIN counts c USING(day) ORDER BY d.day""",
            period,
        )
        agents = await nodes(db)
        recent = await db.fetch(
            "SELECT id,label,plan,lifetime,status,tunnel_online,subscription_until,created_at,"
            "subscription_until<=now() AS expired FROM homes "
            "WHERE status!='revoked' ORDER BY created_at DESC LIMIT 5"
        )
    peak = max(4, max(r["value"] for r in series))
    peak = ((peak + 3) // 4) * 4
    return page(
        request,
        "dashboard.html",
        admin,
        stats=stats,
        inventory=inventory,
        questions=questions,
        agents=agents,
        recent=recent,
        metric=metric,
        sources=sources,
        period=period,
        series=series,
        peak=peak,
        count=sum(r["value"] for r in series),
    )


@router.get("/homes")
async def homes(
    request: Request,
    q: str = Query("", max_length=80),
    state: str = "all",
    page_number: int = Query(1, ge=1, le=1000000),
):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    if state not in FILTERS:
        state = "all"
    expr = "(" + FILTERS[state][1] + ") AND (strpos(lower(label),lower($1))>0 OR id::text=$1)"
    if state != "revoked":
        expr += " AND status!='revoked'"
    async with request.app.state.pool.acquire() as db:
        total = await db.fetchval("SELECT count(*) FROM homes WHERE " + expr, q.strip())
        rows = await db.fetch(
            "SELECT id,label,plan,lifetime,status,tunnel_online,subscription_until,created_at,"
            "subscription_until<=now() AS expired FROM homes WHERE "
            + expr
            + " ORDER BY subscription_until,id LIMIT $2 OFFSET $3",
            q.strip(),
            LIMIT,
            (page_number - 1) * LIMIT,
        )
    return page(
        request,
        "homes.html",
        admin,
        homes=rows,
        total=total,
        state=state,
        q=q,
        pager=pager(request, total, page_number),
    )


@router.get("/homes/{home_id}")
async def home(request: Request, home_id: uuid.UUID):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    async with request.app.state.pool.acquire() as db:
        h = await db.fetchrow(
            "SELECT id,label,plan,lifetime,status,tunnel_online,subscription_until,created_at,"
            "reverse_port,tunnel_node,last_lease_at,tunnel_changed_at,subscription_until<=now() AS expired FROM homes WHERE id=$1",
            home_id,
        )
        if not h:
            raise HTTPException(404, "Дом не найден")
        rows = await db.fetch(
            "SELECT action,created_at,details->>'days' AS days FROM audit_log "
            "WHERE home_id=$1 ORDER BY created_at DESC LIMIT 50",
            home_id,
        )
        units = (
            await db.fetch("SELECT * FROM stock_register WHERE home=$1 ORDER BY sold_at DESC", home_id)
            if await stock.enabled(db)
            else []
        )
        from . import messages

        notices = (
            await db.fetchrow(messages.BASE + " SELECT * FROM people WHERE id=$1", home_id)
            if await messages.ready(db)
            else None
        )
    return page(request, "home.html", admin, home=h, rows=rows, units=units, notices=notices)


@router.get("/invitations")
async def invitations(request: Request, state: str = "open", page_number: int = Query(1, ge=1, le=1000000)):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    choices = {
        "open": "used_at IS NULL AND expires_at>now()",
        "used": "used_at IS NOT NULL",
        "expired": "used_at IS NULL AND expires_at<=now()",
    }
    if state not in choices:
        state = "open"
    async with request.app.state.pool.acquire() as db:
        total = await db.fetchval("SELECT count(*) FROM activation_codes WHERE " + choices[state])
        column = (
            "(SELECT serial FROM stock_units WHERE activation=a.id)"
            if await stock.enabled(db)
            else "NULL::text"
        )
        rows = await db.fetch(
            "SELECT id,label,plan,lifetime,duration_days,created_at,used_home,used_at,expires_at, "
            + column
            + " AS serial FROM activation_codes a WHERE "
            + choices[state]
            + " ORDER BY created_at DESC LIMIT $1 OFFSET $2",
            LIMIT,
            (page_number - 1) * LIMIT,
        )
    return page(
        request,
        "invitations.html",
        admin,
        rows=rows,
        state=state,
        total=total,
        pager=pager(request, total, page_number),
    )


@router.get("/equipment")
async def equipment(
    request: Request,
    tab: str = "units",
    q: str = Query("", max_length=48),
    stage: str = "",
    batch: int = Query(0, ge=0, le=2**63 - 1),
    page_number: int = Query(1, ge=1, le=1000000),
):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    if stage not in stock.STAGES:
        stage = ""
    if tab not in ("models", "batches", "units"):
        tab = "units"
    offset = (page_number - 1) * LIMIT
    async with request.app.state.pool.acquire() as db:
        if not await stock.enabled(db):
            return page(request, "warehouse.html", admin)
        models = await db.fetch("SELECT * FROM stock_models ORDER BY sku")
        counts = await db.fetch("SELECT stage,count(*) AS amount FROM stock_register GROUP BY stage")
        if tab == "batches":
            total = await db.fetchval("SELECT count(*) FROM stock_batches")
            rows = await db.fetch(
                """SELECT batch,sku,title,days,created_at,count(*) AS quantity,
                count(*) FILTER(WHERE state='stock') AS remaining FROM stock_register
                GROUP BY batch,sku,title,days,created_at ORDER BY batch DESC LIMIT $1 OFFSET $2""",
                LIMIT,
                offset,
            )
        elif tab == "units":
            expr = """ FROM stock_register WHERE ($1='' OR stage=$1) AND ($2::bigint=0 OR batch=$2)
                   AND (strpos(serial,upper($3))>0 OR strpos(lower(title),lower($3))>0)"""
            total = await db.fetchval("SELECT count(*)" + expr, stage, batch, q.strip())
            rows = await db.fetch(
                "SELECT *" + expr + " ORDER BY batch DESC,serial LIMIT $4 OFFSET $5",
                stage,
                batch,
                q.strip(),
                LIMIT,
                offset,
            )
        else:
            rows, total = [], 0
    return page(
        request,
        "equipment.html",
        admin,
        models=models,
        rows=rows,
        tab=tab,
        q=q,
        batch=batch,
        stage=stage,
        counts={r["stage"]: r["amount"] for r in counts},
        reference=uuid.uuid4(),
        pager=pager(request, total, page_number),
    )


@router.post("/equipment/enable")
async def enable(request: Request, csrf: str = Form()):
    admin = await require_post_admin(request, csrf)
    async with request.app.state.pool.acquire() as db:
        await stock.install(db, admin["id"])
    return redirect_admin("/equipment?tab=models")


@router.post("/equipment/models")
async def model(
    request: Request,
    csrf: str = Form(),
    sku: str = Form(max_length=10),
    title: str = Form(max_length=48),
    days: int = Form(ge=0, le=3660),
    edit: bool = Form(False),
    active: bool = Form(False),
):
    admin = await require_post_admin(request, csrf)
    async with request.app.state.pool.acquire() as db, db.transaction():
        await stock_check(db)
        await stock.model(db, admin["id"], sku, title, days, edit, active)
    return redirect_admin("/equipment?tab=models")


@router.post("/equipment/batches")
async def batch_create(
    request: Request,
    reference: Annotated[uuid.UUID, Form()],
    csrf: str = Form(),
    sku: str = Form(max_length=10),
    quantity: int = Form(ge=1, le=500),
):
    admin = await require_post_admin(request, csrf)
    async with request.app.state.pool.acquire() as db, db.transaction():
        await stock_check(db)
        number = await stock.batch(db, admin["id"], sku, quantity, reference)
    return redirect_admin(f"/equipment?batch={number}")


def qr(value):
    return (
        qrcode.make(value, image_factory=qrcode.image.svg.SvgPathImage, box_size=8, border=4)
        .to_string()
        .decode()
    )


@router.get("/equipment/labels/{batch}")
async def labels(request: Request, batch: int, page_number: int = Query(1, ge=1, le=1000000)):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    async with request.app.state.pool.acquire() as db:
        await stock_check(db)
        total = await db.fetchval("SELECT count(*) FROM stock_units WHERE batch=$1", batch)
        rows = await db.fetch(
            "SELECT serial,title FROM stock_register WHERE batch=$1 ORDER BY serial LIMIT $2 OFFSET $3",
            batch,
            LIMIT,
            (page_number - 1) * LIMIT,
        )
    if not rows:
        raise HTTPException(404, "Нет этикеток")
    codes = await run_in_threadpool(lambda: [(r, qr(r["serial"])) for r in rows])
    return page(
        request, "labels.html", admin, codes=codes, batch=batch, pager=pager(request, total, page_number)
    )


@router.get("/equipment/unit/{serial}")
async def unit(request: Request, serial: str):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    async with request.app.state.pool.acquire() as db:
        await stock_check(db)
        item = await db.fetchrow(
            "SELECT r.*,a.expires_at FROM stock_register r LEFT JOIN activation_codes a ON a.id=r.activation WHERE r.serial=$1",
            serial,
        )
        if not item:
            raise HTTPException(404, "Модуль не найден")
        successor = await db.fetchval("SELECT serial FROM stock_units WHERE replaces=$1", serial)
        rows = await db.fetch(
            "SELECT action,created_at FROM audit_log WHERE details->>'serial'=$1 "
            "OR details->>'replacement'=$1 ORDER BY id DESC LIMIT 40",
            serial,
        )
    return page(request, "unit.html", admin, item=item, successor=successor, rows=rows)


@router.post("/equipment/unit/{serial}")
async def unit_change(
    request: Request,
    serial: str,
    revision: int = Form(),
    action: str = Form(),
    csrf: str = Form(),
    home: Annotated[uuid.UUID | None, Form()] = None,
    replacement: str = Form("", max_length=40),
    minutes: int = Form(1440),
):
    admin = await require_post_admin(request, csrf)
    async with request.app.state.pool.acquire() as db, db.transaction():
        await stock_check(db)
        code = await stock.operate(db, admin["id"], serial, revision, action, home, replacement, minutes)
        if code:
            public = request.app.state.settings.public_url
            link = f"{public}/connect/activate?code={code}"
            image = await run_in_threadpool(
                qr, f"boilernaya://connect?server={quote(public, safe='')}&activation={quote(code, safe='')}"
            )
            item = await db.fetchrow(
                "SELECT r.*,a.expires_at FROM stock_register r JOIN activation_codes a ON a.id=r.activation WHERE r.serial=$1",
                serial,
            )
            return page(request, "voucher.html", admin, item=item, link=link, qr_svg=image)
    return redirect_admin("/equipment/unit/" + serial)


def cpu_sample():
    try:
        values = list(map(int, Path("/proc/stat").read_text().splitlines()[0].split()[1:9]))
        return sum(values), values[3] + values[4]
    except (OSError, ValueError, IndexError):
        return None


def resources():
    disk = shutil.disk_usage("/")
    out = {"disk": round(disk.used * 100 / disk.total), "free": round(disk.free / 2**30, 1)}
    try:
        info = {
            line.split(":")[0]: int(line.split()[1])
            for line in Path("/proc/meminfo").read_text().splitlines()
        }
        out["ram"] = round(100 * (1 - info["MemAvailable"] / info["MemTotal"]))
        out["size"] = round(info["MemTotal"] / 2**20, 1)
        out["days"] = int(float(Path("/proc/uptime").read_text().split()[0]) / 86400)
        net = [
            line.split(":")[1].split()
            for line in Path("/proc/net/dev").read_text().splitlines()[2:]
            if line.split(":")[0].strip() != "lo"
        ]
        out["traffic"] = [round(sum(int(r[i]) for r in net) / 2**30, 2) for i in (0, 8)]
    except (OSError, ValueError, IndexError, KeyError, ZeroDivisionError):
        pass
    return out


@router.get("/server")
async def server(request: Request):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    before = cpu_sample()
    metrics = resources()
    async with request.app.state.pool.acquire() as db:
        agents = await nodes(db)
        ports = await capacity(db)
        size = await db.fetchval("SELECT pg_size_pretty(pg_database_size(current_database()))")
        active = await db.fetchval(
            "SELECT count(*) FROM homes WHERE status='active' AND tunnel_online AND subscription_until>now()"
        )
    await asyncio.sleep(0.2)
    after = cpu_sample()
    if before and after and after[0] > before[0]:
        metrics["cpu"] = max(0, min(100, round(100 * (1 - (after[1] - before[1]) / (after[0] - before[0])))))
    return page(
        request,
        "server.html",
        admin,
        agents=agents,
        metrics=metrics,
        ports=ports,
        size=size,
        info=updates.status(),
        active=active,
        now=datetime.now(MOSCOW),
    )
