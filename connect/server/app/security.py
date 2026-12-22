from __future__ import annotations

import base64
import hashlib
import json
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

password_hasher = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2)


def utcnow() -> datetime:
    return datetime.now(UTC)


def new_token(bytes_count: int = 32) -> str:
    return secrets.token_urlsafe(bytes_count)


def digest(value: str) -> bytes:
    return hashlib.sha256(value.encode("utf-8")).digest()


def hash_password(password: str) -> str:
    if len(password) < 14 or len(password) > 256:
        raise ValueError("Password length must be between 14 and 256 characters")
    return password_hasher.hash(password)


def verify_password(encoded: str, password: str) -> bool:
    try:
        return password_hasher.verify(encoded, password)
    except (VerificationError, ValueError):
        return False


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def canonical_json(value: dict[str, Any]) -> bytes:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


class LeaseSigner:
    def __init__(self, seed: bytes) -> None:
        if len(seed) != 32:
            raise ValueError("Ed25519 seed must contain 32 bytes")
        self._key = Ed25519PrivateKey.from_private_bytes(seed)

    @property
    def public_key(self) -> str:
        raw = self._key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)
        return base64.b64encode(raw).decode("ascii")

    def issue(
        self,
        *,
        home_id: uuid.UUID,
        plan: str,
        subscription_until: datetime,
        config_version: int,
        now: datetime,
        lease_seconds: int = 30 * 60 * 60,
    ) -> tuple[str, dict[str, Any]]:
        expires_at = min(now + timedelta(seconds=lease_seconds), subscription_until)
        payload: dict[str, Any] = {
            "home_id": str(home_id),
            "plan": plan,
            "issued_at": int(now.timestamp()),
            "expires_at": int(expires_at.timestamp()),
            "lease_id": str(uuid.uuid4()),
            "config_version": config_version,
        }
        packed = canonical_json(payload)
        signature = self._key.sign(packed)
        return f"{b64url(packed)}.{b64url(signature)}", payload
