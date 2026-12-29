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
    async def test_android_build_in_new_home_and_all_channels(self):
        for channel in (None, "stable", "beta", "developer"):
            settings = {} if channel is None else {"channel": channel}
            with self.subTest(channel=channel), patch.object(server, "load_settings", return_value=settings):
                info = server.dom_status()["android"]
                response = await server.android_download(None)
                self.assertEqual(info["sha256"], hashlib.sha256(response.body).hexdigest())
                self.assertEqual(response.headers["Cache-Control"], "private, no-store")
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

    async def test_missing_android_build(self):
        with patch.object(server, "ANDROID_APK", "/missing/boilernaya/moy-dom.apk"):
            self.assertIsNone(server.dom_status()["android"])
            with self.assertRaises(server.web.HTTPNotFound):
                await server.android_download(None)

    async def test_li9_dashboard_assets_without_standalone(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(server, "CARDS_DIR", str(root)))
        self.enterContext(patch.object(server, "BACKUP_DIR", str(root / "backups")))
        register = self.enterContext(patch.object(server, "_install_resource", new_callable=AsyncMock))
        await server.install_home_resource()
        self.assertFalse(server.dom_status()["installed"])
        self.assertFalse((root / "dom/index.html").exists())
        bundle = (root / server.HOME_JS).read_bytes()
        url = "/local/boilernaya/" + server.HOME_JS
        register.assert_awaited_once_with(url + "?v=" + hashlib.sha256(bundle).hexdigest()[:16], url)
        self.assertIn(b'customElements.define("dom-li9"', bundle)
        self.assertIn(b'const standaloneInstalled = false;', bundle)
        for name in ("inter.woff2", "INTER-LICENSE.txt"):
            self.assertEqual((root / "dom" / name).read_bytes(), server._dom_file(name))
        for name in server.LI9_IMAGES:
            data = (root / "dom/li9" / name).read_bytes()
            self.assertEqual(data, server._dom_file("li9/assets/" + name))
            version = hashlib.sha256(data).hexdigest()[:16]
            self.assertIn(f"/local/boilernaya/dom/li9/{name}?v={version}".encode(), bundle)
        # A partial previous install is repaired even when no standalone app exists.
        cabin = root / "dom/li9/li9-cabin.png"
        cabin.write_bytes(b"old")
        await server.install_home_resource()
        self.assertEqual(cabin.read_bytes(), server._dom_file("li9/assets/li9-cabin.png"))
        server.deploy_dom()
        self.assertTrue(server.dom_status()["installed"])
        for name in ("house.js", "worker.js"):
            code = (root / "dom" / name).read_text()
            self.assertNotIn("__LI9_IMAGES__", code)
            for url in server._li9_urls().values():
                self.assertIn(url, code)

    async def test_home_only_without_integration(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(server, "CARDS_DIR", str(root)))
        self.enterContext(patch.object(server, "BACKUP_DIR", str(root / "backups")))
        settings, dashboards, data = {}, {}, {}
        self.enterContext(patch.object(server, "load_settings", return_value=settings))
        self.enterContext(patch.object(server, "save_settings"))
        self.enterContext(patch.object(server, "collect", side_effect=AssertionError("no integration required")))

        async def call(msg):
            kind, url = msg["type"], msg.get("url_path")
            if kind == "lovelace/dashboards/list":
                return [{"url_path": name} for name in dashboards]
            if kind == "lovelace/dashboards/create":
                self.assertNotIn(url, dashboards)
                dashboards[url] = None
            elif kind == "lovelace/config/save":
                self.assertIsNone(dashboards[url])
                dashboards[url] = msg["config"]
            elif kind == "lovelace/config":
                return dashboards[url]
            elif kind == "frontend/get_system_data":
                return {"value": data.get(msg["key"])}
            elif kind == "frontend/set_system_data":
                data[msg["key"]] = msg["value"]
            elif kind == "lovelace/resources":
                return []
            else:
                self.assertEqual(kind, "lovelace/resources/create")

        self.enterContext(patch.object(server.ha, "call", call))
        req = AsyncMock()
        req.json.return_value = {"action": "home_only"}
        dashboards["boilernaya-home"] = {"views": [{"title": "Другая панель"}]}
        self.assertEqual((await server.api_dom(req)).status, 400)
        self.assertEqual(data, {})
        dashboards.clear()
        result = await server.api_dom(req)
        self.assertEqual(result.status, 200, result.text)
        self.assertTrue(server.dom_status()["installed"])
        self.assertTrue(settings["home_only"])
        self.assertEqual(dashboards, {"boilernaya-home": server.home_dashboard({})})
        data[server.DOM_KEY]["layout"] = {"title": "Наш дом"}
        self.assertEqual((await server.api_dom(req)).status, 200)
        self.assertEqual(data[server.DOM_KEY]["layout"]["title"], "Наш дом")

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
            notice = app / "BOILERNAYA-NOTICE.txt"
            self.assertIn("Required Notice:", notice.read_text())
            notice.unlink()  # a pre-notice release is still installed
            self.assertTrue(server.dom_status()["installed"])
            server.deploy_dom()
            self.assertTrue(notice.exists())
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
