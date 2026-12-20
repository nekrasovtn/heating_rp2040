"""Install and restore the phone app without a running Home Assistant."""
import hashlib
import xml.etree.ElementTree as ET
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

with patch.object(sys, "path", [str(Path(__file__).resolve().parents[1] / "boilernaya/app"), *sys.path]):
    import server


class DomInstall(unittest.IsolatedAsyncioTestCase):
    async def test_developer_android_build(self):
        with patch.object(server, "update_channel", return_value="beta"):
            self.assertIsNone(server.dom_status()["android"])
            with self.assertRaises(server.web.HTTPNotFound):
                await server.android_download(None)
        with patch.object(server, "update_channel", return_value="developer"):
            info = server.dom_status()["android"]
            response = await server.android_download(None)
            self.assertIn(info["version"], response.headers["Content-Disposition"])
            self.assertEqual(response.content_type, "application/vnd.android.package-archive")
            self.assertTrue(response.body.startswith(b"PK"))
            repo = Path(__file__).resolve().parents[1]
            update = json.loads((repo / "boilernaya/app/android/update.json").read_text())
            manifest = ET.parse(repo / "android/AndroidManifest.xml").getroot()
            self.assertEqual(update["versionCode"], int(manifest.attrib["{http://schemas.android.com/apk/res/android}versionCode"]))
            self.assertEqual(update["version"], info["version"])
            self.assertEqual(update["sha256"], hashlib.sha256(response.body).hexdigest())
            with patch.object(server, "ANDROID_SHA256", "invalid"):
                with self.assertRaises(server.web.HTTPServiceUnavailable):
                    await server.android_download(None)

    async def test_install_upgrade_and_restore(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            self.enterContext(patch.object(server, "BACKUP_DIR", str(root / "backups")))
            self.enterContext(patch.object(server, "CARDS_DIR", str(root / "www")))
            db = {}
            initial = {"systems": ["sensor.home"], "layout": {"title": "Дом", "widgets": []}}

            async def call(msg):
                kind = msg["type"]
                if kind == "frontend/get_system_data":
                    return {"value": db.get(msg["key"])}
                if kind == "frontend/set_system_data":
                    db[msg["key"]] = msg["value"]
                elif kind == "lovelace/config":
                    card = dict(initial, type="custom:boilernaya-home", dashboard="boilernaya-home")
                    return {"views": [{"cards": [card]}]}
                elif kind == "lovelace/resources":
                    return []
                else:
                    self.assertEqual(kind, "lovelace/resources/create")

            self.enterContext(patch.object(server.ha, "call", call))

            async def action(name, **kwargs):
                req = AsyncMock()
                req.json.return_value = {"action": name, **kwargs}
                res = await server.api_dom(req)
                self.assertEqual(res.status, 200, res.text)
                return json.loads(res.text)["data"]

            self.assertFalse(server.dom_status()["installed"])
            status = await action("install")
            self.assertTrue(status["installed"])
            self.assertEqual(db["boilernaya_dom"], initial)
            app = root / "www/dom"
            self.assertEqual(json.loads((app / "manifest.webmanifest").read_text())["display"], "standalone")
            for file in ("index.html", "worker.js"):
                self.assertNotIn("__VERSION__", (app / file).read_text())
            self.assertNotIn("lovelace/config", (app / "house.js").read_text())
            saved = (await action("backup"))["backups"][0]["id"]
            db["boilernaya_dom"] = {"layout": {"title": "Квартира", "widgets": []}}
            (app / "house.js").unlink()
            self.assertTrue((await action("install"))["installed"])
            self.assertEqual(db["boilernaya_dom"]["layout"]["title"], "Квартира")
            restored = await action("restore", backup=saved)
            self.assertEqual(db["boilernaya_dom"], initial)
            self.assertEqual(len(restored["backups"]), 2)
            previous = server.read_backup("dom", restored["backups"][0]["id"])
            self.assertEqual(previous["layout"]["title"], "Квартира")
