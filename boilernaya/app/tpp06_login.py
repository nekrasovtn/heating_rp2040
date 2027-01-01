"""Opt-in password manager for the HA administrator's own, already authorized panels."""
from __future__ import annotations

import hashlib
import os
from pathlib import Path
import re
import secrets
import tempfile

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

import tpp06 as ps


class SavedLogins:
    """No passwords in HA YAML, installation journals, responses or browser storage.

    The random panel label prevents sending a saved password after DHCP reuses an IP.
    Legacy ADB does not provide TLS peer authentication. Use only on a trusted LAN.
    """
    def __init__(self, actor):
        self.owner = hashlib.sha256(actor.encode()).hexdigest()
        self.base = ps.STORE / "logins"
        self.directory = self.base / self.owner
        self.label = "/data/.boilernaya-id-" + self.owner[:24]

    def _path(self, hw):
        hw = ps.mac(hw)
        if not hw:
            raise ps.PanelError("Проверьте MAC панели.")
        return self.directory / (hw.replace(":", "") + ".enc")

    def saved(self):
        return sorted(hw for path in self.directory.glob("*.enc")
                      if (hw := ps.mac(path.stem)) and path == self._path(hw))

    def forget(self, hw):
        self._path(hw).unlink(missing_ok=True)

    def _cipher(self, create=False):
        path = self.base / "key"
        if create and not path.exists():
            with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as file:
                file.write(AESGCM.generate_key(bit_length=256))
                file.flush()
                os.fsync(file.fileno())
        return AESGCM(path.read_bytes())

    async def _read_label(self, panel):
        # The only pre-login file request is for our own public pairing label.
        # This uses ADB's already authorized file transfer on the same transport.
        with tempfile.TemporaryDirectory(dir=ps.STORE) as tmp:
            local = Path(tmp) / "id"
            await panel.adb("pull", self.label, str(local), timeout=5)
            if local.is_symlink() or not local.is_file() or local.stat().st_size != 33:
                return None
            raw = local.read_bytes()
            if re.fullmatch(rb"[0-9a-f]{32}\n", raw):
                return raw[:-1]
        return None

    async def enroll(self, panel, view, password):
        """Called only after explicit consent, login, inventory and expected MAC validation."""
        hw = view["mac"]
        if not panel.transport or view["kind"] == "unknown" or view.get("relay") == "separate":
            return False
        self.directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        cipher = self._cipher(create=True)
        new_id = secrets.token_hex(16)
        # Keep the existing label across password changes. A reinstall may have erased it.
        await panel.script(ps.guard(view) + f"""
label={self.label}
test ! -L "$label"
if [ ! -e "$label" ]; then
    ( set -C; umask 022; printf '%s\\n' {new_id} > "$label" )
    sync
fi
test -f "$label"
echo BN_OK
""")
        label = await self._read_label(panel)
        if label is None:
            return False
        nonce = os.urandom(12)
        aad = (self.owner + hw).encode() + label
        ciphertext = cipher.encrypt(nonce, password.encode("utf-8"), aad)
        path = self._path(hw)
        with tempfile.NamedTemporaryFile(dir=self.directory, delete=False) as f:
            try:
                f.write(hashlib.sha256(label).digest() + nonce + ciphertext)
                f.flush()
                os.fsync(f.fileno())
                os.replace(f.name, path)
            finally:
                Path(f.name).unlink(missing_ok=True)
        return True

    async def lookup(self, panel, expected):
        if not panel.transport or panel.console.prompt != "password":
            return None
        candidates = [hw for hw in self.saved() if not expected or ps.mac(expected) == hw]
        if not candidates:
            return None
        try:
            label = await self._read_label(panel)
            if label is None:
                return None
            fingerprint = hashlib.sha256(label).digest()
            matching = []
            for hw in candidates:
                data = self._path(hw).read_bytes()
                if data[:32] == fingerprint:
                    matching.append((hw, data))
            if len(matching) != 1:
                return None
            hw, data = matching[0]
            aad = (self.owner + hw).encode() + label
            password = self._cipher().decrypt(data[32:44], data[44:], aad)
            return hw, password.decode("utf-8")
        except (OSError, ValueError, ps.PanelError, InvalidTag):
            # Missing or changed identity, or a damaged local entry. Request manual login.
            return None
