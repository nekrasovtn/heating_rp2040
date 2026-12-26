"""Home-scoped broadcasts and separate private requests. No HA account data leaves the add-on."""

from __future__ import annotations

import hmac
import json
import re
import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Form, HTTPException, Query, Request
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, Field

from . import promotions
from .admin import current_admin, page, redirect_admin, require_post_admin
from .api import bearer
from .console import LIMIT, pager
from .db import audit
from .security import digest
from .services import LeaseError, home_credentials
from .web import MOSCOW

router = APIRouter()
ADMIN = "/connect/admin"
API = "/connect/api/v1/homes"
AUDIENCES = {
    "all": "Все подключённые дома",
    "active": "Действующие подписки",
    "year": "Годовые · 365 дней",
    "standard": "Стандартные",
    "trial": "Пробные",
    "lifetime": "Бессрочные",
    "soon": "Истекают за 7 дней",
    "expired": "Срок истёк",
}
FILTERS = {
    "all": "true",
    "active": "valid",
    "year": "valid AND plan='standard' AND NOT lifetime AND term=365",
    "standard": "valid AND plan='standard'",
    "trial": "valid AND plan='trial'",
    "lifetime": "valid AND lifetime",
    "soon": "valid AND subscription_until<=now()+interval '7 days'",
    "expired": "NOT valid",
}
SCHEMA = """
CREATE TABLE notice_settings (
 single boolean PRIMARY KEY DEFAULT true CHECK(single),
 promo_limit int NOT NULL DEFAULT 2 CHECK(promo_limit BETWEEN 0 AND 10),
 sender text NOT NULL DEFAULT ''
);
INSERT INTO notice_settings DEFAULT VALUES;
CREATE TABLE notice_clients (
 home_id uuid PRIMARY KEY REFERENCES homes,
 last_sync timestamptz NOT NULL DEFAULT now(),
 allowed boolean NOT NULL DEFAULT false
);
CREATE TABLE notice_consent (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 home_id uuid NOT NULL REFERENCES homes,
 granted boolean NOT NULL, sender text NOT NULL, wording text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE notices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 author uuid REFERENCES admin_users ON DELETE SET NULL,
 kind text NOT NULL CHECK(kind IN ('promo','important')), audience text NOT NULL,
 title text NOT NULL, body text NOT NULL, sender text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz,
 expires_at timestamptz, stopped_at timestamptz
);
CREATE INDEX notices_date ON notices(sent_at DESC);
CREATE TABLE notice_targets (
 home_id uuid NOT NULL REFERENCES homes, notice_id uuid NOT NULL REFERENCES notices ON DELETE CASCADE,
 offered_at timestamptz, delivered_at timestamptz, withdrawn boolean NOT NULL DEFAULT false,
 PRIMARY KEY(home_id,notice_id)
);
CREATE INDEX notice_target_campaign ON notice_targets(notice_id);
CREATE TABLE support_requests (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 home_id uuid NOT NULL REFERENCES homes,
 author_key text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('question','idea')),
 text_body text NOT NULL, answer text,
 state text NOT NULL DEFAULT 'open' CHECK(state IN ('open','review','answered','closed')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_home ON support_requests(home_id,created_at DESC);
CREATE INDEX support_state ON support_requests(state,created_at DESC);
CREATE INDEX IF NOT EXISTS notice_activation_home ON activation_codes(used_home) WHERE used_home IS NOT NULL;
"""
# One base term, not remaining time. Bonus top-ups do not turn a month into a year.
MONTH = "date_trunc('month',now() AT TIME ZONE 'Europe/Moscow') AT TIME ZONE 'Europe/Moscow'"
BASE = f"""
 WITH totals AS (
 SELECT t.home_id,count(*) FILTER (WHERE n.kind='promo') AS promos,
        count(*) FILTER (WHERE n.kind='important') AS important,
        count(t.delivered_at) AS delivered
 FROM notice_targets t JOIN notices n ON n.id=t.notice_id
 WHERE n.sent_at>={MONTH} GROUP BY t.home_id
 ), people AS (
 SELECT h.id,h.label,h.plan,h.lifetime,h.subscription_until,h.status,
 h.subscription_until>now() AS valid,
 coalesce(t.promos,0) AS promos,coalesce(t.important,0) AS important,coalesce(t.delivered,0) AS delivered,
 coalesce(c.allowed,false) AS allowed,c.last_sync,
 CASE WHEN h.status='active' THEN coalesce(
   (SELECT nullif(details->>'days','')::int FROM audit_log
    WHERE home_id=h.id AND action='home_extend' ORDER BY id DESC LIMIT 1),
   (SELECT duration_days FROM activation_codes WHERE used_home=h.id ORDER BY used_at DESC LIMIT 1)
 ) END AS term
 FROM homes h LEFT JOIN totals t ON t.home_id=h.id LEFT JOIN notice_clients c ON c.home_id=h.id
 )
"""
STATES = {"open": "Новые", "review": "В работе", "answered": "С ответом", "closed": "Закрыты"}


async def ready(db):
    return await db.fetchval("SELECT to_regclass('notice_settings') IS NOT NULL")


async def settings(db, lock=False):
    if not await ready(db):
        raise HTTPException(409, "Подключите уведомления в консоли Connect.")
    return await db.fetchrow("SELECT * FROM notice_settings" + (" FOR UPDATE" if lock else ""))


def clean(value, maximum):
    value = value.strip()
    if not value or len(value) > maximum or any(not c.isprintable() and c not in "\r\n" for c in value):
        raise HTTPException(400, "Проверьте длину и содержание текста.")
    return value


async def recipients(db, audience, kind, config):
    if kind not in ("important", "promo") or audience not in AUDIENCES:
        raise HTTPException(400)
    source = (
        "SELECT * FROM people"
        if kind == "important"
        else """
      SELECT p.*, a.id AS account,a.allowed AS subscribed,a.asked FROM people p
      JOIN promo_accounts a ON p.id=a.home_id"""
    )
    rows = await db.fetch(BASE + source + " WHERE status='active' AND (" + FILTERS[audience] + ")")
    targets, waiting = [], []
    blocked = full = 0
    for row in rows:
        if kind == "promo" and row["promos"] >= config["promo_limit"]:
            full += 1
        elif kind == "promo" and not row["subscribed"]:
            blocked += 1
            if not row["asked"]:
                waiting.append(row)
        else:
            targets.append(row)
    return (
        targets,
        waiting,
        dict(
            total=len(rows),
            blocked=blocked,
            full=full,
            prompts=len(waiting),
            eligible=len(targets),
            peak=max((r["promos"] + r["important"] for r in targets), default=0),
            offline=sum(r["last_sync"] is None for r in targets) if kind == "important" else 0,
        ),
    )


@router.post(ADMIN + "/notices/enable")
async def enable(request: Request, csrf: str = Form()):
    admin = await require_post_admin(request, csrf)
    async with request.app.state.pool.acquire() as db, db.transaction():
        await db.execute("SELECT pg_advisory_xact_lock(74230121)")
        if not await ready(db):
            await db.execute(SCHEMA)
            await audit(db, "notices_enabled", admin["id"])
    return redirect_admin("/notices")


@router.get(ADMIN + "/notices")
async def index(request: Request, month: str = "", page_number: int = Query(1, ge=1, le=1000000)):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    return await notices_page(request, admin, month, page_number)


async def notices_page(request, admin, month="", page_number=1, compose=None):
    now = datetime.now(MOSCOW)
    try:
        start = datetime.strptime(month or now.strftime("%Y-%m"), "%Y-%m").replace(tzinfo=MOSCOW)
        if not 2000 <= start.year <= 9998:
            raise ValueError
    except ValueError as exc:
        raise HTTPException(400, "Неверный месяц.") from exc
    end = start.replace(year=start.year + int(start.month == 12), month=start.month % 12 + 1)
    async with request.app.state.pool.acquire() as db:
        if not await ready(db):
            return page(request, "notices.html", admin, config=None)
        await promotions.ensure(db)
        config = await settings(db)
        stats = await db.fetchrow(
            """SELECT count(DISTINCT n.id) AS campaigns,count(t.home_id) AS sent,
            count(t.home_id) FILTER(WHERE kind='promo') AS promo,count(t.delivered_at) AS delivered,
            count(DISTINCT t.home_id) AS homes FROM notices n LEFT JOIN notice_targets t ON t.notice_id=n.id
            WHERE n.sent_at>=$1 AND n.sent_at<$2""",
            start,
            end,
        )
        history = await db.fetch(
            """SELECT n.*,count(t.home_id) AS sent,count(t.delivered_at) AS delivered,
              n.stopped_at IS NULL AND expires_at>now() AND (kind='promo' OR count(*) FILTER(WHERE NOT withdrawn AND delivered_at IS NULL)>0) AS pending
              FROM notices n LEFT JOIN notice_targets t ON t.notice_id=n.id
              WHERE n.sent_at>=$1 AND n.sent_at<$2 GROUP BY n.id ORDER BY sent_at DESC LIMIT $3 OFFSET $4""",
            start,
            end,
            LIMIT,
            (page_number - 1) * LIMIT,
        )
        requests_by_campaign = {}
        if history:
            prompts = await db.fetch(
                """SELECT notice_id,count(*) FILTER(WHERE invitation) AS requested,
              count(claimed_at) AS issued,count(delivered_at) AS received,
              count(*) FILTER(WHERE NOT invitation OR accepted_at IS NOT NULL) AS assigned
              FROM promo_mail WHERE notice_id=ANY($1::uuid[]) GROUP BY notice_id""",
                [n["id"] for n in history],
            )
            requests_by_campaign = {r["notice_id"]: r for r in prompts}
        homes = await db.fetch(
            """SELECT h.id,h.label,count(*) AS sent,count(t.delivered_at) AS delivered,
              count(*) FILTER(WHERE kind='promo') AS promo FROM notices n JOIN notice_targets t ON n.id=t.notice_id
              JOIN homes h ON h.id=t.home_id WHERE n.sent_at>=$1 AND n.sent_at<$2
              GROUP BY h.id ORDER BY sent DESC,h.id LIMIT $3 OFFSET $4""",
            start,
            end,
            LIMIT,
            (page_number - 1) * LIMIT,
        )
        questions = await db.fetchval("SELECT count(*) FROM support_requests WHERE state='open'")
        consent = await db.fetchval(
            "SELECT count(*) FROM promo_accounts c JOIN homes h ON h.id=c.home_id WHERE c.allowed AND h.status='active'"
        )
    return page(
        request,
        "notices.html",
        admin,
        config=config,
        seller=json.loads(config["seller"] or "{}"),
        stats=stats,
        history=history,
        requests_by_campaign=requests_by_campaign,
        compose=compose or {},
        homes=homes,
        month=start.strftime("%Y-%m"),
        questions=questions,
        consent=consent,
        audiences=AUDIENCES,
        pager=pager(request, max(stats["campaigns"], stats["homes"]), page_number),
    )


@router.post(ADMIN + "/notices/settings")
async def configure(
    request: Request,
    csrf: str = Form(),
    promo_limit: int = Form(ge=0, le=10),
    sender: str = Form("", max_length=100),
    seller_type: str = Form("ip"),
    legal_name: str = Form("", max_length=200),
    inn: str = Form("", max_length=12),
    reg_number: str = Form("", max_length=15),
    address: str = Form("", max_length=240),
):
    admin = await require_post_admin(request, csrf)
    sender = clean(sender, 100) if sender.strip() else ""
    seller = promotions.seller_data(sender, seller_type, legal_name, inn, reg_number, address)
    async with request.app.state.pool.acquire() as db, db.transaction():
        if not await ready(db):
            raise HTTPException(409)
        await promotions.ensure(db)
        old = await settings(db, True)
        changed = seller != json.loads(old["seller"] or "null")
        if changed:
            await db.execute("UPDATE promo_accounts SET allowed=false,terms=gen_random_uuid()")
        if changed or not promo_limit:
            await db.execute("UPDATE notices SET stopped_at=now() WHERE kind='promo' AND stopped_at IS NULL")
            await db.execute("""UPDATE notice_targets t SET withdrawn=true FROM notices n
                WHERE n.id=t.notice_id AND n.kind='promo' AND t.delivered_at IS NULL""")
        elif promo_limit < old["promo_limit"]:
            await db.execute(
                f"""WITH ranked AS (
                SELECT t.home_id,t.notice_id,row_number() OVER (
                    PARTITION BY t.home_id ORDER BY (t.delivered_at IS NULL),n.sent_at,n.id) AS position
                FROM notice_targets t JOIN notices n ON n.id=t.notice_id
                WHERE n.kind='promo' AND n.sent_at>={MONTH})
                UPDATE notice_targets t SET withdrawn=true FROM ranked r
                WHERE r.home_id=t.home_id AND r.notice_id=t.notice_id
                AND r.position>$1 AND t.delivered_at IS NULL""",
                promo_limit,
            )
        await db.execute(
            "UPDATE notice_settings SET promo_limit=$1,sender=$2,seller=$3",
            promo_limit,
            sender,
            json.dumps(seller) if seller else None,
        )
        await audit(db, "notice_settings", admin["id"])
    if request.headers.get("accept") == "application/json":
        return {"sender": sender, "promo_limit": promo_limit, "seller": seller or {}, "changed": changed}
    return redirect_admin("/notices")


@router.post(ADMIN + "/notices/preview")
async def preview(
    request: Request,
    csrf: str = Form(),
    kind: str = Form(),
    audience: str = Form(),
    title: str = Form(max_length=80),
    body: str = Form(max_length=800),
    erid: str = Form("", max_length=160),
    distribution: str = Form("registered"),
    exception_confirmed: bool = Form(False),
):
    admin = await require_post_admin(request, csrf)
    title, body = clean(title, 80), clean(body, 800)
    if re.search(r"(?i)(?:https?://|boilernaya://|www\.|[<>\[\]{}`])", title + body):
        raise HTTPException(400, "Используйте обычный текст без ссылок и разметки.")
    erid = erid.strip()
    if kind == "important" and erid:
        raise HTTPException(400, "Идентификатор относится только к рекламе.")
    result = await prepare_preview(
        request, admin, kind, audience, title, body, erid, distribution, exception_confirmed
    )
    if result is None:
        # Settings may have changed in another tab. Keep the text out of URLs and storage.
        return await notices_page(request, admin, compose=dict(audience=audience, title=title, body=body))
    return result


async def prepare_preview(
    request, admin, kind, audience, title, body, erid, distribution, exception_confirmed
):
    async with request.app.state.pool.acquire() as db, db.transaction():
        if not await ready(db):
            raise HTTPException(409)
        await promotions.ensure(db)
        cfg = await settings(db, True)
        if kind == "promo":
            if not cfg["seller"] or not cfg["promo_limit"]:
                return None
            if distribution == "registered":
                if not re.fullmatch(r"[a-zA-Z0-9]+", erid):
                    raise HTTPException(400, "Введите идентификатор от ОРД без префикса erid.")
            elif distribution != "direct" or not exception_confirmed or erid:
                raise HTTPException(400, "Проверьте основание для адресной рассылки без ERID.")
        targets, waiting, counts = await recipients(db, audience, kind, cfg)
        await db.execute(
            "DELETE FROM notices WHERE sent_at IS NULL AND created_at<now()-interval '30 minutes'"
        )
        draft = await db.fetchrow(
            """INSERT INTO notices(author,kind,audience,title,body,sender,seller,erid)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *""",
            admin["id"],
            kind,
            audience,
            title,
            body,
            cfg["sender"] if kind == "promo" else "",
            cfg["seller"] if kind == "promo" else None,
            erid or None,
        )
        await db.execute(
            "INSERT INTO notice_targets(notice_id,home_id) SELECT $1,id FROM unnest($2::uuid[]) AS id",
            draft["id"],
            list({r["id"] for r in targets}),
        )
        if kind == "promo":
            for invited, rows in ((False, targets), (True, waiting)):
                await db.execute(
                    """INSERT INTO promo_mail(notice_id,account,invitation)
                   SELECT $1,id,$3 FROM unnest($2::uuid[]) AS id""",
                    draft["id"],
                    [r["account"] for r in rows],
                    invited,
                )
    return page(
        request,
        "notice_preview.html",
        admin,
        config=cfg,
        draft=draft,
        counts=counts,
        audiences=AUDIENCES,
        details=promotions.details(json.loads(draft["seller"] or "null")),
    )


@router.post(ADMIN + "/notices/{notice_id}/send")
async def send(request: Request, notice_id: uuid.UUID, csrf: str = Form(), confirmed: bool = Form(False)):
    admin = await require_post_admin(request, csrf)
    if not confirmed:
        raise HTTPException(400, "Подтвердите тип и условия рассылки.")
    async with request.app.state.pool.acquire() as db, db.transaction():
        # Serialize sends and re-evaluate consent, membership and month limits inside the lock.
        await promotions.ensure(db)
        cfg = await settings(db, True)
        n = await db.fetchrow(
            """SELECT * FROM notices WHERE id=$1 AND author=$2 AND sent_at IS NULL
                AND created_at>now()-interval '30 minutes' FOR UPDATE""",
            notice_id,
            admin["id"],
        )
        if (
            not n
            or n["stopped_at"]
            or (n["kind"] == "promo" and (not cfg["seller"] or n["seller"] != cfg["seller"]))
        ):
            raise HTTPException(409, "Рассылка уже запущена или предпросмотр устарел.")
        targets, waiting, _ = await recipients(db, n["audience"], n["kind"], cfg)
        pending = False
        if n["kind"] == "promo":
            for invited, rows in ((False, targets), (True, waiting)):
                await db.execute(
                    """DELETE FROM promo_mail WHERE notice_id=$1 AND invitation=$2
                      AND (withdrawn OR NOT(account=ANY($3::uuid[])))""",
                    notice_id,
                    invited,
                    [r["account"] for r in rows],
                )
            pending = await db.fetchval("SELECT 1 FROM promo_mail WHERE notice_id=$1", notice_id)
            await db.execute(
                """DELETE FROM notice_targets t WHERE t.notice_id=$1 AND NOT EXISTS
              (SELECT FROM promo_mail m JOIN promo_accounts a ON a.id=m.account
               WHERE m.notice_id=t.notice_id AND a.home_id=t.home_id AND NOT m.invitation)""",
                notice_id,
            )
        else:
            await db.execute(
                "DELETE FROM notice_targets WHERE notice_id=$1 AND (withdrawn OR NOT(home_id=ANY($2::uuid[])))",
                notice_id,
                [r["id"] for r in targets],
            )
        if not pending and not await db.fetchval(
            "SELECT 1 FROM notice_targets WHERE notice_id=$1", notice_id
        ):
            raise HTTPException(409, "Доступных получателей больше нет. Проверьте аудиторию.")
        await db.execute(
            """UPDATE notices SET sent_at=now(),expires_at=CASE WHEN kind='promo'
             THEN least(now()+interval '7 days',(date_trunc('month',now() AT TIME ZONE 'Europe/Moscow')+interval '1 month') AT TIME ZONE 'Europe/Moscow') ELSE now()+interval '7 days' END WHERE id=$1""",
            notice_id,
        )
        await audit(db, "notice_sent", admin["id"], details=json.dumps({"id": str(notice_id)}))
    return redirect_admin("/notices")


@router.post(ADMIN + "/notices/{notice_id}/stop")
async def stop(request: Request, notice_id: uuid.UUID, csrf: str = Form()):
    admin = await require_post_admin(request, csrf)
    async with request.app.state.pool.acquire() as db, db.transaction():
        await settings(db, True)
        result = await db.execute(
            "UPDATE notices SET stopped_at=now() WHERE id=$1 AND sent_at IS NOT NULL AND stopped_at IS NULL",
            notice_id,
        )
        if result != "UPDATE 1":
            raise HTTPException(409)
        await audit(db, "notice_stopped", admin["id"], details=json.dumps({"id": str(notice_id)}))
    return redirect_admin("/notices")


@router.get(ADMIN + "/support")
async def support(
    request: Request, state: str = "open", kind: str = "", page_number: int = Query(1, ge=1, le=1000000)
):
    admin = await current_admin(request)
    if not admin:
        return redirect_admin("/login")
    if state not in STATES:
        state = "open"
    if kind not in ("question", "idea"):
        kind = ""
    async with request.app.state.pool.acquire() as db:
        if not await ready(db):
            return redirect_admin("/notices")
        counts = await db.fetch(
            "SELECT state,count(*) AS total FROM support_requests WHERE $1='' OR kind=$1 GROUP BY state", kind
        )
        counts = {r["state"]: r["total"] for r in counts}
        rows = await db.fetch(
            """SELECT s.id,s.kind,s.home_id,s.text_body,s.answer,s.created_at,h.label
          FROM support_requests s JOIN homes h ON h.id=s.home_id WHERE s.state=$1 AND ($2='' OR s.kind=$2)
          ORDER BY s.created_at DESC LIMIT $3 OFFSET $4""",
            state,
            kind,
            LIMIT,
            (page_number - 1) * LIMIT,
        )
    return page(
        request,
        "support.html",
        admin,
        rows=rows,
        states=STATES,
        counts=counts,
        state=state,
        kind=kind,
        pager=pager(request, counts.get(state, 0), page_number),
    )


@router.post(ADMIN + "/support/{number}")
async def reply(
    request: Request,
    number: int,
    csrf: str = Form(),
    state: str = Form(),
    action: str = Form(),
    answer: str = Form("", max_length=1500),
):
    admin = await require_post_admin(request, csrf)
    if state not in ("open", "review") or action not in ("review", "answered", "closed"):
        raise HTTPException(400)
    text = clean(answer, 1500) if action == "answered" else None
    async with request.app.state.pool.acquire() as db, db.transaction():
        await settings(db)
        changed = await db.fetchval(
            """UPDATE support_requests SET state=$3,answer=$4,updated_at=now()
          WHERE id=$1 AND state=$2 RETURNING home_id""",
            number,
            state,
            action,
            text,
        )
        if not changed:
            raise HTTPException(409)
        await audit(db, "support_" + action, admin["id"], changed)
    return redirect_admin("/support?state=" + state)


class Sync(BaseModel):
    ack: list[uuid.UUID] = Field(default_factory=list, max_length=50)
    consent: bool | None = None
    sender: str = Field("", max_length=100)
    version: int = 1
    claim_prompt: uuid.UUID | None = None
    accept_prompt: uuid.UUID | None = None


async def authenticated(db, credentials, request):
    try:
        uid, secret = home_credentials(credentials.credentials if credentials else "")
    except LeaseError as exc:
        raise HTTPException(401, "invalid_home_credentials") from exc
    home = await db.fetchrow("SELECT secret_hash,status,tunnel_node FROM homes WHERE id=$1 FOR SHARE", uid)
    if not home or not hmac.compare_digest(home["secret_hash"], digest(secret)):
        raise HTTPException(401, "invalid_home_credentials")
    if home["status"] != "active" or home["tunnel_node"] != request.app.state.settings.node:
        raise HTTPException(403, "subscription_inactive")
    return uid


@router.post(API + "/notices")
async def sync(
    request: Request, data: Sync, credentials: HTTPAuthorizationCredentials | None = Depends(bearer)
):
    async with request.app.state.pool.acquire() as db, db.transaction():
        uid = await authenticated(db, credentials, request)
        if not await ready(db):
            return {"enabled": False}
        if data.consent is True or data.claim_prompt or data.accept_prompt:
            raise HTTPException(409, "personal_consent_required")
        await db.execute(
            """INSERT INTO notice_clients(home_id) VALUES($1)
             ON CONFLICT(home_id) DO UPDATE SET last_sync=now(),allowed=false""",
            uid,
        )
        if data.ack:
            await db.execute(
                """UPDATE notice_targets SET delivered_at=now() WHERE home_id=$1
                AND notice_id IN (SELECT id FROM notices WHERE kind='important') AND notice_id=ANY($2::uuid[]) AND offered_at IS NOT NULL AND delivered_at IS NULL""",
                uid,
                data.ack,
            )
        rows = await db.fetch(
            """SELECT n.id,n.kind,n.title,n.body,n.sender,n.sent_at
              FROM notice_targets t JOIN notices n ON n.id=t.notice_id
              WHERE t.home_id=$1 AND NOT t.withdrawn AND t.delivered_at IS NULL AND n.sent_at IS NOT NULL
              AND n.stopped_at IS NULL AND n.expires_at>now() AND n.kind='important'
              ORDER BY n.sent_at LIMIT 10""",
            uid,
        )
        if rows:
            await db.execute(
                """UPDATE notice_targets SET offered_at=coalesce(offered_at,now())
                WHERE home_id=$1 AND notice_id=ANY($2::uuid[])""",
                uid,
                [r["id"] for r in rows],
            )
        return dict(enabled=True, allowed=False, version=2, messages=[dict(row) for row in rows])


@router.post(API + "/offers")
async def personal_offers(
    request: Request,
    data: promotions.Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
):
    async with request.app.state.pool.acquire() as db, db.transaction():
        uid = await authenticated(db, credentials, request)
        if not await ready(db):
            return dict(enabled=False, allowed=False, messages=[], version=2)
        await promotions.ensure(db)
        cfg = await db.fetchrow("SELECT * FROM notice_settings FOR SHARE")
        return await promotions.inbox(db, uid, data, cfg, BASE, FILTERS)


class Ticket(BaseModel):
    author_key: str = Field(pattern="^[0-9a-f]{64}$")
    kind: Literal["question", "idea"] | None = None
    text: str = Field("", max_length=1200)


@router.post(API + "/support")
async def tickets(
    request: Request, data: Ticket, credentials: HTTPAuthorizationCredentials | None = Depends(bearer)
):
    async with request.app.state.pool.acquire() as db, db.transaction():
        uid = await authenticated(db, credentials, request)
        if not await ready(db):
            raise HTTPException(409, "support_disabled")
        if data.kind:
            text = clean(data.text, 1200)
            if re.search(r"(?i)(?:https?://|boilernaya://|@|bearer\s+|[\w-]{40,}|(?:\d[ ()+-]*){10})", text):
                raise HTTPException(400, "private_data")
            await db.execute("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", str(uid))
            recent = await db.fetch(
                """SELECT author_key,kind,text_body FROM support_requests
               WHERE home_id=$1 AND created_at>now()-interval '24 hours'""",
                uid,
            )
            if not any(
                r["author_key"] == data.author_key and r["kind"] == data.kind and r["text_body"] == text
                for r in recent
            ):
                if len(recent) >= 10:
                    raise HTTPException(429, "support_limit")
                await db.execute(
                    "INSERT INTO support_requests(home_id,author_key,kind,text_body) VALUES($1,$2,$3,$4)",
                    uid,
                    data.author_key,
                    data.kind,
                    text,
                )
        rows = await db.fetch(
            """SELECT id,kind,text_body,created_at,state,answer,updated_at FROM support_requests
            WHERE home_id=$1 AND author_key=$2 ORDER BY created_at DESC LIMIT 30""",
            uid,
            data.author_key,
        )
        return {"requests": [dict(row) for row in rows]}
