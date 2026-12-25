from __future__ import annotations

import base64
import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True, slots=True)
class Settings:
    database_url: str
    domain: str
    lease_key: bytes
    chisel_fingerprint: str
    node: str = "dev-1"
    outbox: Path = Path("/var/lib/boilernaya-connect/outbox")
    public_url: str = ""
    lease_seconds: int = 30 * 60 * 60
    session_seconds: int = 8 * 60 * 60
    homes_domain: str = ""

    @classmethod
    def from_env(cls) -> "Settings":
        domain = os.environ.get("CONNECT_DOMAIN", "").strip().lower()
        if not domain or len(domain) > 253:
            raise RuntimeError("CONNECT_DOMAIN is required")
        key_text = os.environ.get("CONNECT_LEASE_KEY", "")
        try:
            key = base64.b64decode(key_text, validate=True)
        except ValueError as exc:
            raise RuntimeError("CONNECT_LEASE_KEY must be base64") from exc
        if len(key) != 32:
            raise RuntimeError("CONNECT_LEASE_KEY must decode to 32 bytes")
        database_url = os.environ.get("CONNECT_DATABASE_URL", "")
        if not database_url.startswith("postgresql://"):
            raise RuntimeError("CONNECT_DATABASE_URL must be a postgresql:// URL")
        fingerprint = os.environ.get("CONNECT_CHISEL_FINGERPRINT", "").removeprefix("SHA256:")
        if len(fingerprint) != 44 or not fingerprint.endswith("="):
            raise RuntimeError("CONNECT_CHISEL_FINGERPRINT must be a padded SHA-256 fingerprint")
        return cls(
            database_url=database_url,
            domain=domain,
            homes_domain=os.getenv("CONNECT_HOMES_DOMAIN", "").strip().lower(),
            public_url=f"https://{domain}",
            lease_key=key,
            chisel_fingerprint=fingerprint,
            node=os.environ.get("CONNECT_NODE", "dev-1"),
            outbox=Path(os.environ.get("CONNECT_OUTBOX", "/var/lib/boilernaya-connect/outbox")),
        )
