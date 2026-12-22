from __future__ import annotations

import json
import os
import tempfile
import uuid
from pathlib import Path


def queue_secret(outbox: Path, home_id: uuid.UUID, secret: str, config_version: int) -> None:
    """Pass a new tunnel secret to the root reconciler without storing it in PostgreSQL."""
    outbox.mkdir(parents=True, exist_ok=True, mode=0o750)
    payload = json.dumps(
        {"home_id": str(home_id), "secret": secret, "config_version": config_version},
        separators=(",", ":"),
    ).encode("utf-8")
    fd, temporary = tempfile.mkstemp(prefix=".pending-", dir=outbox)
    try:
        if hasattr(os, "fchmod"):
            os.fchmod(fd, 0o640)
        with os.fdopen(fd, "wb") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, outbox / f"{home_id}.json")
    except BaseException:
        try:
            os.close(fd)
        except OSError:
            pass
        Path(temporary).unlink(missing_ok=True)
        raise
