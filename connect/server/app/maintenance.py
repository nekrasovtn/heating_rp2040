"""Offline port reclamation. Never recycle a live Chisel listener."""
from __future__ import annotations

import json
import subprocess

from . import reconcile
from .config import Settings
from .db import create_pool


async def release_retired(pool, node: str, busy: set[int]) -> int:
    async with pool.acquire() as db, db.transaction():
        # Keep the home, subscription and audit trail. Only remove the assignment.
        rows = await db.fetch(
            "WITH retired AS ("
            " UPDATE tunnel_ports p SET home_id=NULL FROM homes h"
            " WHERE p.home_id=h.id AND p.port=h.reverse_port AND h.tunnel_node=$1"
            " AND h.status='revoked' AND NOT (p.port=ANY($2::int[])) RETURNING h.id"
            ") UPDATE homes h SET reverse_port=NULL FROM retired r WHERE h.id=r.id RETURNING h.id",
            node, list(busy),
        )
        return len(rows)


async def reclaim() -> None:
    settings = Settings.from_env()
    # Full stop drains old Nginx workers, Chisel sessions and open listeners.
    for service in ("boilernaya-connect-api", "boilernaya-connect-reconcile", "boilernaya-chisel", "nginx"):
        state = subprocess.check_output(
            ["systemctl", "show", service, "--property=ActiveState", "--value"], text=True
        ).strip()
        if state != "inactive":
            raise RuntimeError(f"Stop {service} before reclaiming ports")
    pool = await create_pool(settings.database_url)
    try:
        # Refuse stale files. Regenerate them with a normal reconciliation before maintenance.
        await verify_inventory(pool, settings, check_routes=True)
        count = await release_retired(pool, settings.node, reconcile.listening_ports())
        print(f"Released {count} retired ports")
    finally:
        await pool.close()

async def verify_inventory(pool, settings: Settings, *, check_routes: bool) -> None:
    homes = await pool.fetch(
        "SELECT id,reverse_port,secret_hash,status='active' AND subscription_until>now() AS eligible "
        "FROM homes WHERE tunnel_node=$1 AND status!='revoked'", settings.node,
    )
    users = json.loads(reconcile.USERS_PATH.read_bytes())
    expected, missing = reconcile.chisel_users(homes, users, {})
    if missing or users != expected or any(settings.outbox.glob("*.json")):
        raise RuntimeError("Chisel configuration or pending activations do not match the database")
    inconsistent = await pool.fetchval(
        "SELECT EXISTS(SELECT 1 FROM homes h LEFT JOIN tunnel_ports p ON h.id=p.home_id "
        "WHERE h.tunnel_node=$1 AND h.reverse_port IS DISTINCT FROM p.port)", settings.node,
    )
    if inconsistent:
        raise RuntimeError("Inconsistent tunnel port assignments")
    if check_routes:
        domain = await pool.fetchval("SELECT value FROM server_settings WHERE key=$1",
                                     "routing:" + settings.node)
        routes = reconcile.nginx_map([home for home in homes if home["eligible"]], domain or "")
        if reconcile.MAP_PATH.read_text() != routes:
            raise RuntimeError("Refresh routes before offline maintenance")


async def verify_restore() -> None:
    settings = Settings.from_env()
    pool = await create_pool(settings.database_url)
    try:
        # A subscription can expire while the archive is stored. Rebuild routes
        # only after the archived Chisel configuration and assignments agree.
        await verify_inventory(pool, settings, check_routes=False)
    finally:
        await pool.close()
