"""The application notice must survive packaging without replacing library notices."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
NAME = "BOILERNAYA-NOTICE.txt"


class LicenseDelivery(unittest.TestCase):
    def test_notice_copies(self):
        notice = (ROOT / "NOTICE").read_bytes()
        self.assertIn(b"Required Notice:", notice)
        self.assertIn(b"https://polyformproject.org/licenses/noncommercial/1.0.0", notice)
        for folder in ("custom_components/boilernaya", "boilernaya/app/integration", "boilernaya/app/dom"):
            self.assertEqual((ROOT / folder / NAME).read_bytes(), notice, folder)

    @unittest.skipUnless(shutil.which("node"), "node is required to prepare Android assets")
    def test_android_notice(self):
        with tempfile.TemporaryDirectory() as output:
            subprocess.run(["node", "android/prepare.js", output], cwd=ROOT, check=True)
            self.assertEqual((Path(output) / NAME).read_bytes(), (ROOT / "NOTICE").read_bytes())
            self.assertIn(NAME, (Path(output) / "house.js").read_text())
            self.assertIn(NAME, (ROOT / "android/src/HomeActivity.kt").read_text())
