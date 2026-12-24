from __future__ import annotations

import argparse
import asyncio

import pyotp

from .config import Settings
from .db import create_pool, migrate
from .main import MIGRATIONS
from .maintenance import reclaim, verify_restore
from .security import hash_password, new_token, utcnow


async def create_admin(reset: bool) -> None:
    settings = Settings.from_env()
    pool = await create_pool(settings.database_url)
    try:
        await migrate(pool, MIGRATIONS)
        username = "admin"
        password = new_token(18)
        totp = pyotp.random_base32()
        password_hash = hash_password(password)
        async with pool.acquire() as connection:
            if reset:
                result = await connection.execute(
                    "UPDATE admin_users SET password_hash=$1,totp_secret=$2,updated_at=$3 WHERE username=$4",
                    password_hash,
                    totp,
                    utcnow(),
                    username,
                )
                if result == "UPDATE 0":
                    raise RuntimeError("Admin does not exist; run without --reset")
                await connection.execute(
                    "DELETE FROM admin_sessions WHERE admin_id=(SELECT id FROM admin_users WHERE username=$1)", username
                )
            else:
                await connection.execute(
                    "INSERT INTO admin_users(username,password_hash,totp_secret) VALUES($1,$2,$3)",
                    username,
                    password_hash,
                    totp,
                )
        print(f"username={username}")
        print(f"password={password}")
        print(f"totp_secret={totp}")
        print(f"provisioning_uri={pyotp.TOTP(totp).provisioning_uri(name='admin', issuer_name='Boilernaya Connect')}")
    finally:
        await pool.close()


async def run_migrations() -> None:
    settings = Settings.from_env()
    pool = await create_pool(settings.database_url)
    try:
        await migrate(pool, MIGRATIONS)
    finally:
        await pool.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Boilernaya Connect maintenance")
    subcommands = parser.add_subparsers(dest="command", required=True)
    subcommands.add_parser("migrate", help="Apply database migrations")
    subcommands.add_parser("verify-inventory", help="Compare Chisel and port assignments with the database")
    subcommands.add_parser("reclaim-ports", help="Release retired ports during offline maintenance")
    admin = subcommands.add_parser("create-admin", help="Create the administrator or reset credentials")
    admin.add_argument("--reset", action="store_true")
    args = parser.parse_args()
    if args.command == "verify-inventory":
        asyncio.run(verify_restore())
    if args.command == "reclaim-ports":
        asyncio.run(reclaim())
    if args.command == "migrate":
        asyncio.run(run_migrations())
    if args.command == "create-admin":
        asyncio.run(create_admin(args.reset))


if __name__ == "__main__":
    main()
