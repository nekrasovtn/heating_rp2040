"""Read-only delivery of operational notices and private reply *signals* to Android."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, Field

from .api import bearer
from .messages import API, authenticated, ready
from .security import digest, new_token

router = APIRouter()

# Optional, like notice_settings. Also works on existing 0.4 installations.
SCHEMA = """
CREATE TABLE IF NOT EXISTS notice_phones (
 token_hash bytea PRIMARY KEY, home_id uuid NOT NULL REFERENCES homes ON DELETE CASCADE,
 author_key text NOT NULL, installation uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '90 days',
 UNIQUE(home_id, installation)
);
CREATE INDEX IF NOT EXISTS phone_expiry ON notice_phones(expires_at);
"""


class Register(BaseModel):
    author_key: str = Field(pattern="^[0-9a-f]{64}$")
    installation: str = Field(pattern="^[0-9a-f]{32}$")


@router.post(API + "/mobile")
async def register(
    request: Request,
    response: Response,
    data: Register,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
):
    async with request.app.state.pool.acquire() as db, db.transaction():
        uid = await authenticated(db, credentials, request)
        if not await ready(db):
            raise HTTPException(409, "support_disabled")
        if not await db.fetchval("SELECT to_regclass('notice_phones') IS NOT NULL"):
            await db.execute("SELECT pg_advisory_xact_lock(hashtext('connect.notice_phones'))")
            await db.execute(SCHEMA)
        await db.execute("DELETE FROM notice_phones WHERE expires_at<=now()")
        token = new_token()
        expiry = await db.fetchval(
            """
          INSERT INTO notice_phones(token_hash,home_id,author_key,installation)
          VALUES ($1,$2,$3,$4::text::uuid)
          ON CONFLICT(home_id, installation) DO UPDATE SET token_hash=excluded.token_hash,
          author_key=excluded.author_key, created_at=now(), expires_at=excluded.expires_at
          RETURNING expires_at""",
            digest(token),
            uid,
            data.author_key,
            data.installation,
        )
        response.headers["Cache-Control"] = "no-store"
        return {"token": token, "until": int(expiry.timestamp())}


@router.post("/connect/api/v1/mobile/{action}")
async def inbox(
    request: Request,
    response: Response,
    action: str,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
):
    if action not in ("inbox", "disconnect") or not credentials:
        raise HTTPException(401)
    key = digest(credentials.credentials)
    response.headers["Cache-Control"] = "no-store"
    async with request.app.state.pool.acquire() as db, db.transaction():
        if not await db.fetchval("SELECT to_regclass('notice_phones') IS NOT NULL"):
            raise HTTPException(401)
        if action == "disconnect":
            await db.execute("DELETE FROM notice_phones WHERE token_hash=$1", key)
            return {}
        phone = await db.fetchrow(
            """SELECT p.* FROM notice_phones p JOIN homes h ON h.id=p.home_id
        WHERE p.token_hash=$1 AND p.expires_at>now() AND h.status='active' AND h.tunnel_node=$2
        FOR SHARE OF p,h""",
            key,
            request.app.state.settings.node,
        )
        if not phone:
            raise HTTPException(401)
        # Independent of the HA delivery receipt. Never send discounts to personal devices.
        notices = await db.fetch(
            """SELECT n.id,n.title,n.body FROM notice_targets t JOIN notices n ON t.notice_id=n.id
          WHERE t.home_id=$1 AND NOT t.withdrawn AND n.kind='important' AND n.sent_at>=$2
          AND n.expires_at>now() AND n.stopped_at IS NULL ORDER BY n.sent_at DESC LIMIT 40""",
            phone["home_id"],
            phone["created_at"],
        )
        replies = await db.fetch(
            """SELECT id FROM support_requests WHERE home_id=$1
          AND author_key=$2 AND state='answered' AND updated_at>=$3
          AND updated_at>now()-interval '7 days' ORDER BY updated_at DESC LIMIT 30""",
            phone["home_id"],
            phone["author_key"],
            phone["created_at"],
        )
        return {"messages": [dict(n) for n in notices], "answers": [r["id"] for r in replies]}
