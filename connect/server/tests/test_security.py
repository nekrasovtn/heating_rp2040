from __future__ import annotations

import base64
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from app.security import LeaseSigner, canonical_json, hash_password, verify_password


def unpack(token: str) -> tuple[bytes, bytes]:
    packed, signature = token.split(".")
    decode = lambda value: base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))
    return decode(packed), decode(signature)


def test_lease_signature_and_expiry() -> None:
    signer = LeaseSigner(b"k" * 32)
    now = datetime(2026, 12, 23, tzinfo=UTC)
    home_id = uuid.uuid4()
    token, payload = signer.issue(
        home_id=home_id,
        plan="standard",
        subscription_until=now + timedelta(days=30),
        config_version=7,
        now=now,
    )
    packed, signature = unpack(token)
    assert packed == canonical_json(payload)
    assert payload["expires_at"] - payload["issued_at"] == 30 * 3600
    public = Ed25519PublicKey.from_public_bytes(base64.b64decode(signer.public_key))
    public.verify(signature, packed)
    with pytest.raises(InvalidSignature):
        public.verify(signature, packed + b"x")


def test_lease_never_outlives_subscription() -> None:
    signer = LeaseSigner(b"s" * 32)
    now = datetime(2026, 12, 23, tzinfo=UTC)
    _, payload = signer.issue(
        home_id=uuid.uuid4(),
        plan="trial",
        subscription_until=now + timedelta(hours=2),
        config_version=1,
        now=now,
    )
    assert payload["expires_at"] - payload["issued_at"] == 7200


def test_password_hashing_and_invalid_hash() -> None:
    encoded = hash_password("a-secure-password")
    assert verify_password(encoded, "a-secure-password")
    assert not verify_password(encoded, "wrong-password")
    assert not verify_password("not-argon2", "a-secure-password")
    with pytest.raises(ValueError):
        hash_password("short")
