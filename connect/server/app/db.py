from __future__ import annotations

from pathlib import Path

import asyncpg


async def create_pool(database_url: str) -> asyncpg.Pool:
    return await asyncpg.create_pool(
        database_url,
        min_size=1,
        max_size=10,
        command_timeout=15,
        server_settings={"application_name": "boilernaya-connect"},
    )


async def migrate(pool: asyncpg.Pool, migrations_dir: Path) -> None:
    async with pool.acquire() as connection:
        await connection.execute(
            "CREATE TABLE IF NOT EXISTS schema_migrations "
            "(version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
        )
        for migration in sorted(migrations_dir.glob("*.sql")):
            async with connection.transaction():
                await connection.execute("SELECT pg_advisory_xact_lock(74230119)")
                applied = await connection.fetchval(
                    "SELECT 1 FROM schema_migrations WHERE version=$1", migration.name
                )
                if applied:
                    continue
                await connection.execute(migration.read_text(encoding="utf-8"))
                await connection.execute("INSERT INTO schema_migrations(version) VALUES($1)", migration.name)


async def audit(connection: asyncpg.Connection, action: str, admin_id=None, home_id=None, details="{}") -> None:
    await connection.execute(
        "INSERT INTO audit_log(admin_id, home_id, action, details) VALUES($1,$2,$3,$4::jsonb)",
        admin_id,
        home_id,
        action,
        details,
    )
