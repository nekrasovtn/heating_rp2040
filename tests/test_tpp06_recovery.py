from __future__ import annotations

import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
MODULE = ROOT / "boilernaya" / "app" / "tpp06_recovery.py"
SPEC = importlib.util.spec_from_file_location("tpp06_recovery", MODULE)
recovery = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(recovery)

MAC = "00:33:7a:52:ac:e3"
HOST = "192.0.2.188"


def valid_state(**changes):
    state = {
        "KERNEL": "4.4.192V2.4", "ARCH": "armv5tejl", "MAC": MAC,
        "BOOT": "12345678-1234-4abc-8abc-1234567890ab", "UI": "650", "ESP": "",
        "ACTIVE": "tuya", "MODE": "tuya", "POLICY": "persistent", "ASSOC": "1",
        "API": "0", "ADB": "1", "RESCUE": "1", "JOB": "0123456789abcdef",
        "COMMITTED": "87654321-4321-4abc-8abc-1234567890ab", "CONFIRMED": "yes",
        "DISARMED": "1", "EXPIRED": "no", "LAUNCHER": "a" * 32,
        "BOOTSCRIPT": "a" * 32, "SUPERVISOR": "b" * 32,
        "ESPHOME": "c" * 32, "STOCK": "d" * 32,
    }
    state.update(changes)
    return state


class FakeSession:
    def __init__(self, state):
        self.state = state
        self.commands = []
        self.connected = 0

    def connect(self):
        self.connected += 1

    def shell(self, command, timeout=35):
        self.commands.append(command)
        if command == recovery.SNAPSHOT_COMMAND:
            return "".join(f"TPP06_{key}={value}\n" for key, value in self.state.items())
        return "TPP06_REBOOT=requested\n"


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.session = FakeSession(valid_state())
        self.authkey = "private-test-authkey"
        self.reader_calls = []

        def reader(host):
            self.reader_calls.append(host)
            return {"auzkey": self.authkey}

        self.panel = recovery.Recovery(
            HOST, MAC, self.tmp.name, adb="adb-test", configuration_reader=reader,
            session_class=lambda host, password, adb: self._check_password(password),
        )

    def _check_password(self, password):
        self.assertEqual(password, hashlib.md5(self.authkey.encode()).hexdigest()[-8:])
        return self.session

    def tearDown(self):
        self.tmp.cleanup()

    def test_product_test_frame_has_checksum(self):
        frame = recovery._frame(4)
        self.assertEqual(frame[:4], b"\x55\xaa\x00\x04")
        self.assertEqual(sum(frame[:-1]) & 255, frame[-1])

    def test_duplicate_diagnostic_fields_are_rejected(self):
        with self.assertRaises(recovery.RecoveryError):
            recovery._fields("TPP06_MODE=tuya\nTPP06_MODE=esphome\n")

    def test_restore_selects_esphome_and_reboots_only_once(self):
        result = self.panel.restore()
        self.assertEqual(result["phase"], "reboot-requested")
        mutation = self.session.commands[-1]
        self.assertIn("printf 'esphome", mutation)
        self.assertIn("/sbin/reboot", mutation)
        self.assertEqual(mutation.count("/sbin/reboot"), 1)
        record = json.loads(self.panel.journal.read_text(encoding="utf-8"))
        self.assertEqual(record["phase"], "reboot-requested")
        self.assertNotIn(self.authkey, json.dumps(record))

        with self.assertRaisesRegex(recovery.RecoveryError, "уже была запрошена"):
            self.panel.restore()
        self.assertEqual(sum("/sbin/reboot" in command for command in self.session.commands), 1)

    def test_running_panel_never_receives_another_reboot(self):
        self.session.state = valid_state(
            UI="", ESP="701", ACTIVE="esphome-healthy", MODE="esphome", API="1",
        )
        result = self.panel.restore()
        self.assertTrue(result["running"])
        self.assertEqual(result["phase"], "restored-persistent")
        self.assertFalse(any("/sbin/reboot" in command for command in self.session.commands))

    def test_changed_launcher_blocks_mutation(self):
        self.session.state["LAUNCHER"] = "f" * 32
        result = self.panel.status()
        self.assertFalse(result["recoverable"])
        self.assertIn("launcher", result["reason"])
        with self.assertRaises(recovery.RecoveryError):
            self.panel.restore()
        self.assertFalse(any("/sbin/reboot" in command for command in self.session.commands))

    def test_missing_commit_or_unsafe_guard_blocks_mutation(self):
        for key, value in (("COMMITTED", ""), ("DISARMED", "0"), ("EXPIRED", "yes"), ("POLICY", "one-shot")):
            with self.subTest(key=key):
                self.session.state = valid_state(**{key: value})
                self.assertFalse(self.panel.status()["recoverable"])
                with self.assertRaises(recovery.RecoveryError):
                    self.panel.restore()
        self.assertFalse(any("/sbin/reboot" in command for command in self.session.commands))

    def test_mac_mismatch_stops_before_any_write(self):
        self.session.state["MAC"] = "00:00:00:00:00:01"
        with self.assertRaisesRegex(recovery.RecoveryError, "MAC"):
            self.panel.status()
        self.assertFalse(any("/sbin/reboot" in command for command in self.session.commands))

    def test_reboot_request_is_reconciled_without_repeating_it(self):
        self.panel.restore()
        self.session.state = valid_state(
            UI="", ESP="701", ACTIVE="esphome-healthy", MODE="esphome", API="1",
            BOOT="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        )
        result = self.panel.status()
        self.assertTrue(result["running"])
        self.assertEqual(json.loads(self.panel.journal.read_text(encoding="utf-8"))["phase"], "restored-persistent")
        self.assertEqual(sum("/sbin/reboot" in command for command in self.session.commands), 1)


if __name__ == "__main__":
    unittest.main()
