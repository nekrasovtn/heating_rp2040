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




class NetworkLifecycleTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.file = Path(temp.name) / "connect.json"
        self.ha = mock.AsyncMock()
        self.manager = connect.ConnectManager(self.ha, str(self.file))

    async def test_owner_only_prompt(self):
        manager = self.manager
        mid = str(uuid.uuid4())
        manager._state.update(enabled=True, access_token="technical", notices={"prompt_id":mid})
        info = dict(enabled=True, sender="Test", version=1, allowed=False, limit=2, messages=[])
        manager._request = mock.AsyncMock(return_value=info)
        self.ha.call.return_value = [{"id":"owner","is_active":True,"is_owner":True}]
        with self.assertRaises(connect.ConnectError):
            await manager.sync_notices(user_id="guest", claim=mid)
        manager._request.assert_not_called()
        await manager.sync_notices(user_id="owner", claim=mid)
        self.assertEqual(manager._request.await_args.args[2], {"ack":[], "claim_prompt":mid})
        with self.assertRaises(connect.ConnectError):
            await manager.sync_notices(user_id="owner", claim=mid)
        await manager.sync_notices(True, "owner", "Test", accept=mid)
        self.assertEqual(manager._request.await_args.args[2]["accept_prompt"], mid)

    async def test_notices_ha_ack_and_withdrawal(self):
        manager = self.manager
        mid = str(uuid.uuid4())
        manager._state.update(enabled=True, access_token="technical", notices={"sender":"Test","version":1})
        info = dict(enabled=True, sender="Test", version=1, allowed=True, limit=2,
                    messages=[dict(id=mid, kind="promo", sender="Test", title="News", body="Update")])
        manager._request = mock.AsyncMock(return_value=info)
        self.ha.call.return_value = [{"id":"owner","is_active":True,"is_owner":True}]
        with self.assertRaises(connect.ConnectError):
            await manager.sync_notices(True, "other", "Test")
        manager._request.assert_not_called()
        await manager.sync_notices(True, "owner", "Test")
        self.assertEqual(manager._request.await_args_list[0].args[2]["consent"], True)
        self.assertEqual(manager._request.await_args_list[1].args[2]["ack"], [mid])
        payload = self.ha.call.await_args.args[0]["service_data"]
        self.assertEqual(payload["notification_id"], "boilernaya_connect_" + mid)
        self.assertIn("Реклама", payload["title"])
        manager._request.side_effect = connect.ConnectError("offline")
        with self.assertRaises(connect.ConnectError):
            await manager.sync_notices(False, "owner")
        self.assertTrue(json.loads(self.file.read_text())["withdraw_ads"])
        self.ha.call.reset_mock()
        manager._request.side_effect = None
        await manager.sync_notices()
        self.assertIs(manager._request.await_args.args[2]["consent"],False)
        self.ha.call.assert_not_called()

    async def test_failed_ha_does_not_confirm_delivery(self):
        manager = self.manager
        manager._state.update(enabled=True, access_token="technical")
        info = dict(enabled=True, allowed=False, messages=[
            dict(id=str(uuid.uuid4()), kind="important", title="News", body="Update")])
        manager._request = mock.AsyncMock(return_value=info)
        self.ha.call.side_effect = RuntimeError("HA unavailable")
        await manager.sync_notices()
        self.assertEqual(manager._request.await_count,1)
        self.assertEqual(manager._state["notice_ack"],[])
        self.ha.call.side_effect = None
        manager._request.side_effect = [info,connect.ConnectError("no response")]
        with self.assertRaises(connect.ConnectError):
            await manager.sync_notices()
        self.assertEqual(json.loads(self.file.read_text())["notice_ack"],[info["messages"][0]["id"]])

    async def test_support_uses_per_account_key(self):
        self.manager._state.update(enabled=True, access_token="technical")
        self.manager._request = mock.AsyncMock(return_value={"requests":[]})
        with self.assertRaises(connect.ConnectError):
            await self.manager.support("")
        await self.manager.support("first-person","idea","Test")
        await self.manager.support("second-person")
        await self.manager.support("first-person")
        sent=[call.args[2] for call in self.manager._request.await_args_list]
        self.assertEqual(sent[0]["author_key"], sent[2]["author_key"])
        self.assertNotEqual(sent[0]["author_key"], sent[1]["author_key"])
        self.assertNotIn("first-person",str(sent))

    async def test_phone_key_does_not_expose_home_or_user(self):
        manager = self.manager
        manager._state.update(enabled=True, access_token="technical")
        manager._request = mock.AsyncMock(return_value={"token":"phone", "until":100})
        with self.assertRaises(connect.ConnectError):
            await manager.register_phone("", "1"*32)
        with self.assertRaises(connect.ConnectError):
            await manager.register_phone("alice", "bad")
        result = await manager.register_phone("alice", "1"*32)
        await manager.support("alice")
        phone, support = manager._request.await_args_list
        self.assertEqual(phone.args[2]["author_key"], support.args[2]["author_key"])
        self.assertNotIn("alice", str(phone.args[2]))
        self.assertNotIn("technical", str(result))
        self.assertEqual(result["token"], "phone")

    async def test_phone_fallback_only_for_legacy_server(self):
        manager = self.manager
        manager._state.update(enabled=True, access_token="technical")
        manager._request = mock.AsyncMock(side_effect=connect.ConnectError("old", 404))
        manager.sync_notices = mock.AsyncMock(return_value={"notices":{"enabled":True}})
        self.assertEqual(await manager.register_phone("alice", "1"*32), {"via":"ha"})
        manager._request.side_effect = connect.ConnectError("invalid", 403)
        with self.assertRaises(connect.ConnectError):
            await manager.register_phone("alice", "1"*32)

    async def test_response_may_be_fragmented(self):
        async def chunks(size):
            yield b'{"ok":'
            yield b'true}'
        response = mock.MagicMock(status=200)
        response.content.iter_chunked.return_value = chunks(1)
        self.ha.session = mock.MagicMock()
        self.ha.session.post.return_value.__aenter__.return_value = response
        result = await self.manager._request(connect.DEFAULT_SERVER, "/test")
        self.assertEqual(result, {"ok": True})

    async def test_activation_retry_survives_restart_without_ha_mutation(self):
        code = "x" * 43
        secrets = []
        for _ in range(2):
            manager = connect.ConnectManager(self.ha, str(self.file))
            manager._request = mock.AsyncMock(side_effect=connect.ConnectError("timeout", 503))
            with self.assertRaises(connect.ConnectError):
                await manager.activate(code)
            secrets.append(manager._request.await_args.args[2]["client_secret"])
            self.assertNotIn(code, self.file.read_text())
        self.assertEqual(len(secrets[0]), 43)
        self.assertEqual(*secrets)
        self.ha.call.assert_not_called()
        self.ha.rest.assert_not_called()

    async def test_pending_revoke_survives_restart(self):
        self.manager._state.update(enabled=True, access_token="test", http_mode="independent")
        self.manager._request = mock.AsyncMock(side_effect=connect.ConnectError("timeout", 503))
        with mock.patch.object(self.manager, "_schedule_revoke"):
            await self.manager.disable()
        restored = connect.ConnectManager(self.ha, str(self.file))
        self.assertTrue(restored.status()["revocation_pending"])
        self.assertFalse(restored.status()["enabled"])
        restored._request = mock.AsyncMock(return_value={"status": "revoked"})
        await restored.start()
        await restored._revoke_task
        self.assertFalse(restored.status()["revocation_pending"])
        self.assertFalse(self.file.exists())
        self.ha.call.assert_not_called()

    async def test_expired_lease_backoff(self):
        m = self.manager
        m._state.update(enabled=True, lease_payload={"expires_at": 1})
        m.refresh = mock.AsyncMock(side_effect=connect.ConnectError("timeout", 503))
        pauses = []
        async def sleep(seconds):
            pauses.append(seconds)
            m._stopping = True
        with mock.patch.object(connect.asyncio, "sleep", sleep):
            await m._lease_loop()
        self.assertGreater(pauses[0], 5)
        m.refresh.assert_awaited_once()

    async def test_legacy_external_url_respects_manual_overrides(self):
        for current, expected in [(connect.DEFAULT_SERVER, 1), ("https://other.example.net", 0)]:
            self.ha.call.reset_mock()
            self.ha.rest.return_value = {"external_url": current}
            self.manager._state.update(previous_external_url="https://frp.example.net")
            await self.manager._restore_external()
            self.assertEqual(self.ha.call.await_count, expected)


if __name__ == "__main__":
    unittest.main()
