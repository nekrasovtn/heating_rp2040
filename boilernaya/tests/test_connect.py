from __future__ import annotations

import base64
import asyncio
import gzip
import hashlib
import importlib.util
import json
import sys
import tempfile
import types
import unittest
import uuid
from pathlib import Path
from unittest import mock

if importlib.util.find_spec("aiohttp") is None:
    aiohttp_module = types.ModuleType("aiohttp")  # Чистые функции тестируются без сетевого runtime дополнения.
    aiohttp_module.ClientTimeout = lambda **kwargs: kwargs
    aiohttp_module.ClientError = OSError
    sys.modules["aiohttp"] = aiohttp_module

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app"))

import connect


class ActivationTests(unittest.TestCase):
    def test_code_and_deep_link(self):
        code = "a" * 43
        self.assertEqual(connect.parse_activation(code), (connect.DEFAULT_SERVER, code))
        link = f"boilernaya://connect?server=https%3A%2F%2Fboilernaia.duckdns.org&activation={code}"
        self.assertEqual(connect.parse_activation(link), (connect.DEFAULT_SERVER, code))
        self.assertEqual(connect.parse_activation(f"https://boilernaia.duckdns.org/connect/activate?code={code}"), (connect.DEFAULT_SERVER, code))
        with self.assertRaises(connect.ConnectError):
            connect.parse_activation(f"http://boilernaia.duckdns.org/connect/activate?code={code}")


class ConfigurationTests(unittest.TestCase):
    def test_add_and_remove_complete_block(self):
        updated, changed = connect.update_proxy_configuration("homeassistant:\n  name: Home\n")
        self.assertTrue(changed)
        self.assertIn("use_x_forwarded_for: true", updated)
        self.assertIn("- 127.0.0.1", updated)
        self.assertEqual(connect.remove_proxy_configuration(updated), "homeassistant:\n  name: Home\n")

    def test_merge_existing_http_without_rewriting(self):
        original = "http:\n  server_port: 8123\nhomeassistant:\n  name: Home\n"
        updated, changed = connect.update_proxy_configuration(original)
        self.assertTrue(changed)
        self.assertIn("  server_port: 8123\n", updated)
        self.assertIn("  use_x_forwarded_for: true\n", updated)
        self.assertEqual(connect.remove_proxy_configuration(updated), original)

    def test_add_loopback_to_existing_proxy_list(self):
        original = "http:\n  use_x_forwarded_for: true\n  trusted_proxies:\n    - 10.0.0.1\nhomeassistant:\n"
        updated, _ = connect.update_proxy_configuration(original)
        self.assertIn("    - 10.0.0.1\n    # BEGIN BOILERNAYA CONNECT\n    - 127.0.0.1", updated)
        self.assertEqual(connect.remove_proxy_configuration(updated), original)

    def test_fail_closed_on_conflicting_proxy(self):
        with self.assertRaises(connect.ConnectError):
            connect.update_proxy_configuration("http:\n  use_x_forwarded_for: false\n")
        with self.assertRaises(connect.ConnectError):
            connect.update_proxy_configuration("http:\n  use_x_forwarded_for: true\n  trusted_proxies: [10.0.0.1]\n")


class ModernHTTPTests(unittest.TestCase):
    def test_migrate_yaml_and_preserve_ui_settings(self):
        original, _ = connect.update_proxy_configuration("homeassistant:\n  name: Home\n")
        stable = {
            "server_port": 8123,
            "ssl_certificate": "/ssl/fullchain.pem",
            "cors_allowed_origins": ["https://example.ru"],
            "use_x_forwarded_for": True,
            "trusted_proxies": ["127.0.0.1/32"],
            "created_at": "2026-12-23T00:00:00+00:00",
        }

        class HA:
            def __init__(self):
                self.pending = None

            async def call(self, _message):
                return {"stable": stable, "pending": self.pending}

            async def rest(self, *_args):
                return {"result": "valid"}

        with tempfile.TemporaryDirectory() as folder:
            configuration = Path(folder) / "configuration.yaml"
            configuration.write_text(original, encoding="utf-8")
            ha = HA()
            manager = connect.ConnectManager(ha, str(Path(folder) / "connect.json"), str(configuration))
            preparation = asyncio.run(manager._prepare_ha())
            self.assertEqual(preparation["mode"], "websocket")
            self.assertFalse(preparation["http_changed"])
            self.assertEqual(preparation["http_desired"]["server_port"], 8123)
            self.assertEqual(preparation["http_desired"]["ssl_certificate"], "/ssl/fullchain.pem")
            self.assertNotIn("created_at", preparation["http_desired"])
            self.assertEqual(configuration.read_text(encoding="utf-8"), "homeassistant:\n  name: Home\n")
            removed = connect._without_connect_proxy(preparation["http_desired"], True, True)
            self.assertEqual(removed["trusted_proxies"], [])
            self.assertFalse(removed["use_x_forwarded_for"])

            configuration.write_text(original, encoding="utf-8")
            ha.pending = {**stable, "error": "not_promoted"}
            preparation = asyncio.run(manager._prepare_ha())
            self.assertTrue(preparation["http_changed"])  # Очищается откатившийся импорт YAML.


class ChiselInstallTests(unittest.TestCase):
    def test_verified_runtime_install(self):
        binary = b"\x7fELF" + b"test-chisel" * 200
        archive = gzip.compress(binary)
        architecture = {"x86_64": "amd64", "amd64": "amd64", "aarch64": "arm64", "arm64": "arm64", "armv7l": "armv7"}.get(connect.platform.machine().lower())
        if not architecture:
            self.skipTest("неподдерживаемая архитектура тестового узла")
        name = f"chisel_{connect.CHISEL_VERSION}_linux_{architecture}.gz"
        checksum = hashlib.sha256(archive).hexdigest().encode() + b"  " + name.encode() + b"\n"

        class Content:
            def __init__(self, value):
                self.chunks = [value[:3], value[3:]]  # Ответ сети может прийти несколькими фрагментами.

            async def read(self, _limit):
                return self.chunks.pop(0) if self.chunks else b""

        class Response:
            status = 200
            def __init__(self, value): self.content = Content(value)
            async def __aenter__(self): return self
            async def __aexit__(self, *args): return None

        class Session:
            def get(self, url, **_kwargs):
                return Response(checksum if url.endswith("checksums.txt") else archive)

        with tempfile.TemporaryDirectory() as folder:
            real_access = connect.os.access
            with mock.patch.object(connect.shutil, "which", return_value=None), mock.patch.object(
                connect.os, "access", side_effect=lambda path, mode: False if path == "/usr/local/bin/chisel" else real_access(path, mode)
            ):
                manager = connect.ConnectManager(types.SimpleNamespace(session=Session()), str(Path(folder) / "connect.json"), str(Path(folder) / "configuration.yaml"))
                executable = asyncio.run(manager._ensure_chisel())
                self.assertEqual(Path(executable).read_bytes(), binary)
                self.assertEqual(manager._chisel_path(), executable)


@unittest.skipUnless(__import__("importlib").util.find_spec("cryptography"), "cryptography не установлена в локальном runtime")
class LeaseTests(unittest.TestCase):
    def test_signature_and_tamper(self):
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
        from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

        private = Ed25519PrivateKey.generate()
        home_id = str(uuid.uuid4())
        now = connect.utcnow()
        payload = {"home_id": home_id, "plan": "standard", "issued_at": int(now.timestamp()),
                   "expires_at": int(now.timestamp()) + 3600, "lease_id": str(uuid.uuid4()), "config_version": 1}
        packed = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()
        signature = private.sign(packed)
        encode = lambda value: base64.urlsafe_b64encode(value).rstrip(b"=").decode()
        token = f"{encode(packed)}.{encode(signature)}"
        public = base64.b64encode(private.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)).decode()
        self.assertEqual(connect.verify_lease(token, public, home_id), payload)
        with self.assertRaises(connect.ConnectError):
            connect.verify_lease(token + "x", public, home_id)


if __name__ == "__main__":
    unittest.main()
