"""Optional warehouse. Installation is a separate, explicit administrator action.

All primary Connect tables and their migrations remain unchanged. The entitlement
of a sold unit points at either an existing home or one ordinary activation,
so the public activation protocol and an API rollback both remain compatible.
"""

import json
import re
import uuid

from fastapi import HTTPException

from .db import audit
from .plans import INVITATIONS
from .security import digest, new_token

SCHEMA = """
CREATE TABLE stock_models (
    sku varchar(10) PRIMARY KEY CHECK(sku ~ '^[A-Z][A-Z0-9]{1,9}$'),
    title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 48),
    days integer NOT NULL CHECK(days BETWEEN 0 AND 3660),
    enabled boolean NOT NULL DEFAULT true
);
CREATE TABLE stock_batches (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reference uuid NOT NULL UNIQUE,
    sku varchar(10) NOT NULL REFERENCES stock_models,
    days integer NOT NULL CHECK(days BETWEEN 0 AND 3660),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE stock_units (
    serial text PRIMARY KEY,
    batch bigint NOT NULL REFERENCES stock_batches,
    state text NOT NULL DEFAULT 'stock' CHECK(state IN ('stock','sold','returned','replaced')),
    sold_at timestamptz,
    closed_at timestamptz,
    activation uuid UNIQUE REFERENCES activation_codes,
    credited_home uuid REFERENCES homes,
    replaces text UNIQUE REFERENCES stock_units,
    transferred_days integer CHECK(transferred_days BETWEEN 0 AND 3660),
    revision integer NOT NULL DEFAULT 0,
    CHECK(activation IS NULL OR credited_home IS NULL)
);
CREATE INDEX stock_units_batch ON stock_units(batch);
CREATE INDEX stock_units_sales ON stock_units(sold_at);
CREATE INDEX stock_units_home ON stock_units(credited_home);
INSERT INTO stock_models(sku,title,days) VALUES
 ('HE','Контроллер отопления',180),('OX','Оксидайзер',90),
 ('SF','Умягчитель',90),('VE','Вентиляция',90);
CREATE VIEW stock_register AS
 SELECT u.*, b.sku,coalesce(u.transferred_days,b.days) AS days,b.created_at,m.title,
        coalesce(u.credited_home,a.used_home) AS home,
        CASE WHEN u.state<>'sold' THEN u.state
             WHEN coalesce(u.credited_home,a.used_home) IS NOT NULL THEN 'activated'
             WHEN a.expires_at>now() THEN 'issued' ELSE 'sold' END AS stage
 FROM stock_units u JOIN stock_batches b ON u.batch=b.id
 JOIN stock_models m ON m.sku=b.sku LEFT JOIN activation_codes a ON a.id=u.activation;
"""

STAGES = dict(
    stock="На складе",
    sold="Продан",
    issued="QR выдан",
    activated="Бонус начислен",
    returned="Возврат",
    replaced="Заменён",
)


async def enabled(db):
    return await db.fetchval("SELECT to_regclass('stock_register') IS NOT NULL")


async def install(db, admin_id):
    async with db.transaction():
        await db.execute("SELECT pg_advisory_xact_lock(74230120)")
        if not await enabled(db):
            await db.execute(SCHEMA)
            await audit(db, "warehouse_enabled", admin_id)


def conflict(message):
    raise HTTPException(409, message)


async def model(db, admin_id, sku, title, days, edit, active):
    sku, title = sku.strip().upper(), title.strip()
    if not re.fullmatch(r"[A-Z][A-Z0-9]{1,9}", sku) or not re.fullmatch(
        r"[А-Яа-яЁёA-Za-z0-9][А-Яа-яЁёA-Za-z0-9 ()+./-]{0,47}", title
    ):
        raise HTTPException(400, "Проверьте код и название модели")
    if edit:
        result = await db.execute(
            "UPDATE stock_models SET title=$2,days=$3,enabled=$4 WHERE sku=$1", sku, title, days, active
        )
        if result != "UPDATE 1":
            conflict("Модель не найдена")
    elif not await db.fetchval(
        "INSERT INTO stock_models(sku,title,days) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING sku",
        sku,
        title,
        days,
    ):
        conflict("Такой код уже используется")
    await audit(db, "model_saved", admin_id, details=json.dumps({"sku": sku, "days": days}))


async def batch(db, admin_id, sku, quantity, reference: uuid.UUID):
    row = await db.fetchrow("SELECT * FROM stock_models WHERE sku=$1 AND enabled FOR SHARE", sku)
    if not row or not 1 <= quantity <= 500:
        conflict("Выберите действующую модель и количество от 1 до 500")
    number = await db.fetchval(
        "INSERT INTO stock_batches(reference,sku,days) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id",
        reference,
        sku,
        row["days"],
    )
    if number is None:
        return await db.fetchval("SELECT id FROM stock_batches WHERE reference=$1", reference)
    prefix = f"BL-{sku}-{number:05}-"
    await db.execute(
        "INSERT INTO stock_units(serial,batch) SELECT $1::text||lpad(i::text,3,'0'),$2 "
        "FROM generate_series(1,$3::int) i",
        prefix,
        number,
        quantity,
    )
    await audit(db, "batch_created", admin_id, details=json.dumps({"batch": number, "quantity": quantity}))
    return number


async def operate(db, admin_id, serial, revision, action, home=None, replacement="", minutes=1440):
    """Caller owns the transaction. Lock units in serial order, then invitation, then home."""
    if action not in {"sell", "issue", "credit", "return", "replace", "cancel"}:
        raise HTTPException(400, "Неизвестная операция")
    replacement = replacement.strip().upper() if action == "replace" else ""
    rows = await db.fetch(
        "SELECT u.*, coalesce(u.transferred_days,b.days) AS days,b.sku FROM stock_units u JOIN stock_batches b ON b.id=u.batch "
        "WHERE u.serial=ANY($1::text[]) ORDER BY u.serial FOR UPDATE OF u",
        [serial, replacement],
    )
    units = {row["serial"]: row for row in rows}
    u = units.get(serial)
    if not u or u["revision"] != revision or u["state"] not in ("stock", "sold"):
        conflict("Карточка изменилась. Обновите список устройств.")
    days = u["days"]
    target = u["credited_home"]
    code = None
    if u["activation"]:
        # activate_home takes the same row lock. Never reissue a consumed QR.
        target = await db.fetchval(
            "SELECT used_home FROM activation_codes WHERE id=$1 FOR UPDATE", u["activation"]
        )
    if action == "sell":
        if u["state"] != "stock":
            conflict("Продажа уже зарегистрирована")
        await db.execute("UPDATE stock_units SET state='sold',sold_at=now() WHERE serial=$1", serial)
    else:
        if u["state"] != "sold":
            conflict("Сначала отметьте продажу")
        if action in ("issue", "credit", "cancel") and (target or not days):
            conflict("Бонус недоступен или уже использован")
        if u["activation"] and not target:
            await db.execute(
                "UPDATE activation_codes SET expires_at=now() WHERE id=$1 AND used_at IS NULL",
                u["activation"],
            )
        if action == "issue":
            if minutes not in INVITATIONS:
                conflict("Укажите допустимый срок действия приглашения")
            code = new_token(32)
            invitation = await db.fetchval(
                "INSERT INTO activation_codes(code_hash,plan,duration_days,expires_at,created_by) "
                "VALUES($1,'standard',$2,now()+$3::int*interval '1 minute',$4) RETURNING id",
                digest(code),
                days,
                minutes,
                admin_id,
            )
            await db.execute("UPDATE stock_units SET activation=$2 WHERE serial=$1", serial, invitation)
        elif action == "cancel":
            if not u["activation"]:
                conflict("Нет выданного кода")
            await db.execute("UPDATE stock_units SET activation=NULL WHERE serial=$1", serial)
        elif action == "credit":
            if not home:
                conflict("Укажите идентификатор дома")
            target = await db.fetchval(
                "UPDATE homes SET plan='standard',subscription_until=greatest(now(),subscription_until)"
                "+$2::int*interval '1 day',config_version=config_version+1 "
                "WHERE id=$1 AND status='active' AND NOT lifetime RETURNING id",
                home,
                days,
            )
            if not target:
                conflict("Дом недоступен, приостановлен или уже имеет бессрочную подписку")
            await db.execute(
                "UPDATE stock_units SET activation=NULL,credited_home=$2 WHERE serial=$1", serial, target
            )
        else:
            if action == "replace":
                new = units.get(replacement)
                if not new or new["state"] != "stock" or new["sku"] != u["sku"]:
                    conflict("Для замены нужен складской модуль той же модели")
                # Carry the original entitlement, even across a change in batch terms.
                await db.execute(
                    "UPDATE stock_units SET state='sold',sold_at=now(),replaces=$2,"
                    "credited_home=$3,transferred_days=$4,revision=revision+1 WHERE serial=$1",
                    replacement,
                    serial,
                    target,
                    days,
                )
            await db.execute(
                "UPDATE stock_units SET state=$2,closed_at=now() WHERE serial=$1",
                serial,
                "replaced" if action == "replace" else "returned",
            )
    await db.execute("UPDATE stock_units SET revision=revision+1 WHERE serial=$1", serial)
    details = {"serial": serial}
    if replacement:
        details["replacement"] = replacement
    if action in ("credit", "issue"):
        details["days"] = days
    await audit(db, "unit_" + action, admin_id, target, json.dumps(details))
    return code
