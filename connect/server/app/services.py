from __future__ import annotations

import hmac
import uuid
from datetime import timedelta
from pathlib import Path

import asyncpg

from .config import Settings
from .db import audit
from .plans import LIFETIME_END, entitlement
from .outbox import queue_secret
from .security import LeaseSigner, digest, new_token, utcnow


def home_credentials(access_token: str) -> tuple[uuid.UUID, str]:
    try:
        home_text, secret = access_token.split(".", 1)
        home_id = uuid.UUID(home_text)
    except (ValueError, AttributeError) as exc:
        raise LeaseError("invalid_home_credentials") from exc
    if len(secret) < 40:
        raise LeaseError("invalid_home_credentials")
    return home_id, secret


class ActivationError(ValueError):
    pass


class LeaseError(ValueError):
    pass


def tunnel_public(home_id: uuid.UUID, port: int, settings: Settings) -> dict:
    return {
        "url": f"wss://{settings.domain}/_tunnel",
        "fingerprint": settings.chisel_fingerprint,
        # HA OS exposes the local web endpoint to add-ons as the stable
        # supervisor DNS service. The add-on itself stays on bridge networking.
        "remote": f"R:127.0.0.1:{port}:homeassistant:80",
        "node": settings.node,
    }


async def create_activation(
    pool: asyncpg.Pool,
    admin_id: uuid.UUID,
    plan: str,
    duration_days: int,
    term="custom", minutes=1440, label=None,
) -> dict:
    plan, duration_days, lifetime = entitlement(plan, term, duration_days, minutes)
    code = new_token(32)
    now = utcnow()
    async with pool.acquire() as connection:
        row = await connection.fetchrow(
            "INSERT INTO activation_codes(code_hash, plan, duration_days, expires_at, created_by, label, lifetime) "
            "VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id, expires_at",
            digest(code),
            plan,
            duration_days,
            now + timedelta(minutes=minutes),
            admin_id, label, lifetime,
        )
        await audit(connection, "activation_created", admin_id=admin_id, details=f'{{"plan":"{plan}"}}')
    return {"id": row["id"], "code": code, "lifetime": lifetime, "plan": plan, "duration_days": duration_days, "expires_at": row["expires_at"]}


async def activate_home(
    pool: asyncpg.Pool, settings: Settings, code: str, label: str | None,
    client_secret: str | None = None,
) -> dict:
    now = utcnow()
    home_id = uuid.uuid4()
    secret = client_secret or new_token(32)
    async with pool.acquire() as connection:
        async with connection.transaction():
            activation = await connection.fetchrow(
                "SELECT * FROM activation_codes WHERE code_hash=$1 FOR UPDATE", digest(code)
            )
            if not activation or activation["expires_at"] <= now:
                raise ActivationError("invalid_or_expired_code")
            if activation["used_at"]:
                # Retry after a lost response: require the original installation's
                # independently generated secret. A QR alone remains single-use.
                home = await connection.fetchrow(
                    "SELECT * FROM homes WHERE id=$1 AND status='active' AND subscription_until>now() "
                    "AND tunnel_node=$2 FOR UPDATE", activation["used_home"], settings.node,
                )
                if not client_secret or not home or not hmac.compare_digest(home["secret_hash"], digest(secret)):
                    raise ActivationError("invalid_or_expired_code")
                home_id = home["id"]
            else:
                port = await connection.fetchrow(
                    "SELECT port FROM tunnel_ports WHERE home_id IS NULL "
                    "ORDER BY port FOR UPDATE SKIP LOCKED LIMIT 1"
                )
                if not port:
                    raise ActivationError("no_available_tunnel_ports")
                # The client's local HA name may contain a resident's name or address.
                # Only keep the optional operator alias on the server.
                home_label = activation["label"] or f"Дом {home_id.hex[:8]}"
                await connection.execute(
                    "INSERT INTO homes(id, label, plan, secret_hash, reverse_port, tunnel_node, subscription_until, lifetime) "
                    "VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
                    home_id,
                    home_label,
                    activation["plan"],
                    digest(secret),
                    port["port"],
                    settings.node,
                    LIFETIME_END if activation["lifetime"] else now + timedelta(days=activation["duration_days"]),
                    activation["lifetime"],
                )
                await connection.execute("UPDATE tunnel_ports SET home_id=$1 WHERE port=$2", home_id, port["port"])
                await connection.execute(
                    "UPDATE activation_codes SET used_at=now(), used_home=$1, label=NULL WHERE id=$2", home_id, activation["id"]
                )
                await audit(
                    connection,
                    "home_activated",
                    home_id=home_id,
                    details=f'{{"plan":"{activation["plan"]}"}}',
                )
                queue_secret(Path(settings.outbox), home_id, secret, 1)
                home = await connection.fetchrow("SELECT * FROM homes WHERE id=$1", home_id)
    lease, _ = LeaseSigner(settings.lease_key).issue(
        home_id=home_id,
        plan=home["plan"],
        subscription_until=home["subscription_until"],
        config_version=home["config_version"],
        now=now,
        lease_seconds=settings.lease_seconds,
    )
    return {
        "home_id": str(home_id),
        "access_token": f"{home_id}.{secret}",
        "tunnel": tunnel_public(home_id, home["reverse_port"], settings) | {"auth": f"{home_id}:{secret}"},
        "external_url": f"{settings.public_url}/connect/home/{home_id}",
        "origin": settings.public_url,
        "lease": lease,
        "lease_public_key": LeaseSigner(settings.lease_key).public_key,
        "subscription_until": home["subscription_until"],
        "lifetime": home["lifetime"],
    }


async def issue_lease(pool: asyncpg.Pool, settings: Settings, access_token: str) -> dict:
    home_id, secret = home_credentials(access_token)
    now = utcnow()
    async with pool.acquire() as connection:
        home = await connection.fetchrow("SELECT * FROM homes WHERE id=$1", home_id)
        if not home or not hmac.compare_digest(home["secret_hash"], digest(secret)):
            raise LeaseError("invalid_home_credentials")
        if home["tunnel_node"] != settings.node:
            raise LeaseError("wrong_tunnel_node")
        if home["status"] != "active" or home["subscription_until"] <= now:
            raise LeaseError("subscription_inactive")
        await connection.execute("UPDATE homes SET last_lease_at=$1 WHERE id=$2", now, home_id)
    lease, payload = LeaseSigner(settings.lease_key).issue(
        home_id=home_id,
        plan=home["plan"],
        subscription_until=home["subscription_until"],
        config_version=home["config_version"],
        now=now,
        lease_seconds=settings.lease_seconds,
    )
    return {
        "lease": lease,
        "payload": payload,
        "lease_public_key": LeaseSigner(settings.lease_key).public_key,
        "subscription_until": home["subscription_until"],
        "lifetime": home["lifetime"],
        "tunnel": tunnel_public(home_id, home["reverse_port"], settings),
        "external_url": f"{settings.public_url}/connect/home/{home_id}",
        "origin": settings.public_url,
    }


async def disconnect_home(pool: asyncpg.Pool, access_token: str) -> dict:
    """Окончательно отзывает дом по его Bearer token; повторный вызов идемпотентен."""
    home_id, secret = home_credentials(access_token)
    async with pool.acquire() as connection:
        async with connection.transaction():
            home = await connection.fetchrow("SELECT * FROM homes WHERE id=$1 FOR UPDATE", home_id)
            if not home or not hmac.compare_digest(home["secret_hash"], digest(secret)):
                raise LeaseError("invalid_home_credentials")
            if home["status"] != "revoked":
                await connection.execute(
                    "UPDATE homes SET status='revoked',revoked_at=now(),config_version=config_version+1,"
                    "tunnel_online=false WHERE id=$1",
                    home_id,
                )
                await audit(connection, "home_disconnected", home_id=home_id)
    return {"status": "revoked", "home_id": str(home_id)}
