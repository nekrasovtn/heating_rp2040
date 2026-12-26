"""Private advertising inbox. Public HA messages and device push never use this table."""

import json
import re
import uuid
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field

WORDING = (
    "Я согласен получать рекламу скидок на собственные товары указанного рекламодателя "
    "в личном разделе «Скидки и акции» этого профиля. Согласие можно отозвать в этом же разделе. "
    "Мой выбор не влияет на сервисные сообщения."
)

# Optional schema, created transactionally under the same lock as notice activation.
SCHEMA = """
ALTER TABLE notice_settings ADD COLUMN seller jsonb;
ALTER TABLE notices ADD COLUMN seller jsonb, ADD COLUMN erid text;
CREATE TABLE promo_accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), home_id uuid NOT NULL REFERENCES homes,
 profile text NOT NULL, terms uuid NOT NULL DEFAULT gen_random_uuid(),
 allowed boolean NOT NULL DEFAULT false, asked boolean NOT NULL DEFAULT false,
 UNIQUE(home_id,profile)
);
CREATE TABLE promo_decisions (
 account uuid NOT NULL REFERENCES promo_accounts, granted boolean NOT NULL,
 seller jsonb NOT NULL, wording text NOT NULL, terms uuid NOT NULL,
 decided_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE promo_mail (
 account uuid NOT NULL REFERENCES promo_accounts, notice_id uuid NOT NULL REFERENCES notices ON DELETE CASCADE,
 invitation boolean NOT NULL, claimed_at timestamptz, accepted_at timestamptz,
 delivered_at timestamptz, withdrawn boolean NOT NULL DEFAULT false,
 PRIMARY KEY(account,notice_id)
);
CREATE INDEX promo_campaign ON promo_mail(notice_id);
UPDATE notice_clients SET allowed=false WHERE allowed;
UPDATE notices SET stopped_at=now() WHERE kind='promo' AND stopped_at IS NULL;
UPDATE notice_targets t SET withdrawn=true FROM notices n
 WHERE t.notice_id=n.id AND n.kind='promo' AND t.delivered_at IS NULL;
"""


async def ensure(db):
    if await db.fetchval("SELECT to_regclass('promo_accounts') IS NOT NULL"):
        return
    async with db.transaction():
        # Re-read the catalog after acquiring the DDL lock. Never re-run the
        # one-time cancellation of old shared campaigns on a racing request.
        await db.execute("LOCK TABLE notice_settings IN ACCESS EXCLUSIVE MODE")
        exists = await db.fetchval("""SELECT EXISTS(SELECT FROM pg_catalog.pg_class c
           WHERE c.relnamespace=current_schema()::regnamespace AND c.relname='promo_accounts')""")
        if not exists:
            await db.execute(SCHEMA)


def seller_data(brand, kind, name, inn, number, address):
    if not any((brand, name, inn, number, address)):
        return None
    if not brand or kind not in ("ip", "company", "npd") or len(name.strip()) < 3:
        raise HTTPException(400, "Укажите бренд, форму регистрации и полное имя продавца.")
    company = kind == "company"
    if not re.fullmatch(r"[0-9]{10}" if company else r"[0-9]{12}", inn):
        raise HTTPException(400, "Проверьте длину ИНН.")
    if kind != "npd" and not re.fullmatch(r"[0-9]{13}" if company else r"[0-9]{15}", number):
        raise HTTPException(400, "Проверьте регистрационный номер продавца.")
    if company and not address.strip():
        raise HTTPException(400, "Укажите место нахождения организации.")
    if any(not x.isprintable() or re.search(r"[<>{}]", x) for x in (brand, name, address)):
        raise HTTPException(400, "Используйте обычный текст без разметки.")
    return dict(
        brand=brand,
        kind=kind,
        name=name.strip(),
        inn=inn,
        number=number if kind != "npd" else "",
        address=address.strip() if company else "",
    )


def details(seller):
    if not seller:
        return ""
    prefix = {"ip": "ИП ", "company": "", "npd": "Самозанятый "}[seller["kind"]]
    parts = [prefix + seller["name"], "ИНН " + seller["inn"]]
    if seller["number"]:
        parts.append(("ОГРН " if seller["kind"] == "company" else "ОГРНИП ") + seller["number"])
    if seller["address"]:
        parts.append(seller["address"])
    return " · ".join(parts)


class Request(BaseModel):
    profile: str = Field(pattern=r"^[a-f0-9]{64}$")
    op: Literal["check", "claim", "allow", "revoke", "inbox"] = "check"
    terms: uuid.UUID | None = None
    prompt_id: uuid.UUID | None = None


async def inbox(db, uid, data, cfg, base, filters):
    seller = json.loads(cfg["seller"]) if cfg["seller"] else None
    enabled = bool(seller and cfg["promo_limit"])
    # Serialize reads, withdrawals and acceptance per home, including the shared campaign cap.
    await db.execute("SELECT pg_advisory_xact_lock(hashtextextended($1, 23))", str(uid))
    await db.execute(
        "INSERT INTO promo_accounts(home_id,profile) VALUES($1,$2) ON CONFLICT DO NOTHING", uid, data.profile
    )
    user = await db.fetchrow(
        "SELECT * FROM promo_accounts WHERE home_id=$1 AND profile=$2 FOR UPDATE", uid, data.profile
    )
    key = user["id"]
    allowed = user["allowed"]
    terms = user["terms"]
    prompt = None
    if data.op in ("claim", "allow") and (not enabled or terms != data.terms):
        raise HTTPException(409, "terms_changed")
    if enabled and not allowed and data.op != "revoke" and (not user["asked"] or data.prompt_id):
        rows = await db.fetch(
            """SELECT n.id,n.audience,m.claimed_at FROM promo_mail m JOIN notices n ON n.id=m.notice_id
          WHERE m.account=$1 AND m.invitation AND NOT m.withdrawn AND n.sent_at IS NOT NULL
          AND n.stopped_at IS NULL AND n.expires_at>now() AND n.seller=$2::jsonb
          AND ($3::uuid IS NULL OR n.id=$3) ORDER BY n.sent_at,n.id""",
            key,
            cfg["seller"],
            data.prompt_id,
        )
        for row in rows:
            if await db.fetchval(
                base
                + """SELECT 1 FROM people WHERE id=$1 AND status='active'
              AND (promos<$2 OR EXISTS(SELECT FROM notice_targets WHERE home_id=$1 AND notice_id=$3 AND NOT withdrawn))
              AND NOT EXISTS(SELECT FROM notice_targets WHERE home_id=$1 AND notice_id=$3 AND withdrawn)
              AND ("""
                + filters[row["audience"]]
                + ")",
                uid,
                cfg["promo_limit"],
                row["id"],
            ):
                prompt = row
                break
    if data.op == "claim":
        if user["asked"] or not prompt or prompt["id"] != data.prompt_id:
            raise HTTPException(409, "prompt_unavailable")
        await db.execute("UPDATE promo_accounts SET asked=true WHERE id=$1", key)
        await db.execute(
            "UPDATE promo_mail SET claimed_at=now() WHERE account=$1 AND notice_id=$2", key, data.prompt_id
        )
    if data.op in ("allow", "revoke"):
        grant = data.op == "allow"
        if grant and data.prompt_id and (not prompt or not prompt["claimed_at"]):
            raise HTTPException(409, "prompt_unavailable")
        if grant != allowed:
            await db.execute(
                """INSERT INTO promo_decisions(account,granted,seller,wording,terms)
                VALUES($1,$2,$3,$4,$5)""",
                key,
                grant,
                cfg["seller"],
                WORDING,
                terms,
            )
            allowed = grant
        terms = await db.fetchval(
            """UPDATE promo_accounts SET allowed=$2,asked=true,terms=gen_random_uuid()
          WHERE id=$1 RETURNING terms""",
            key,
            allowed,
        )
        if not grant:
            await db.execute("UPDATE promo_mail SET withdrawn=true WHERE account=$1 AND NOT withdrawn", key)
        elif data.prompt_id:
            await db.execute(
                "UPDATE promo_mail SET accepted_at=now() WHERE account=$1 AND notice_id=$2",
                key,
                data.prompt_id,
            )
            await db.execute(
                "INSERT INTO notice_targets(home_id,notice_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
                uid,
                data.prompt_id,
            )
    items = []
    if enabled and allowed:
        rows = await db.fetch(
            """SELECT n.id,n.title,n.body,n.erid,n.sent_at,m.delivered_at FROM promo_mail m
            JOIN notices n ON n.id=m.notice_id JOIN notice_targets t ON t.notice_id=n.id AND t.home_id=$2
            WHERE m.account=$1 AND NOT m.withdrawn AND NOT t.withdrawn
            AND (NOT m.invitation OR m.accepted_at IS NOT NULL) AND n.seller=$3::jsonb
            AND n.kind='promo' AND n.sent_at IS NOT NULL AND n.stopped_at IS NULL AND n.expires_at>now()
            ORDER BY n.sent_at DESC LIMIT 10""",
            key,
            uid,
            cfg["seller"],
        )
        if data.op in ("allow", "inbox"):
            ids = [r["id"] for r in rows if not r["delivered_at"]]
            if ids:
                await db.execute(
                    "UPDATE promo_mail SET delivered_at=now() WHERE account=$1 AND notice_id=ANY($2::uuid[])",
                    key,
                    ids,
                )
                await db.execute(
                    """UPDATE notice_targets SET delivered_at=coalesce(delivered_at,now())
                    WHERE home_id=$1 AND notice_id=ANY($2::uuid[])""",
                    uid,
                    ids,
                )
            items = [
                dict(
                    id=str(r["id"]),
                    title=r["title"],
                    body=r["body"],
                    erid=r["erid"],
                    sent_at=r["sent_at"].isoformat(),
                )
                for r in rows
            ]
    return dict(
        enabled=enabled,
        allowed=allowed,
        terms=terms,
        sender=seller["brand"] if seller else "",
        details=details(seller),
        wording=WORDING,
        limit=cfg["promo_limit"],
        version=2,
        prompt_id=prompt["id"] if prompt and not user["asked"] and data.op == "check" else None,
        unread=sum(not r["delivered_at"] for r in rows) if enabled and allowed and data.op == "check" else 0,
        messages=items,
    )
