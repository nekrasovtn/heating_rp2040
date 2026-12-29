"""Bundle the same application as the HA add-on, without user configuration."""
from pathlib import Path
import json
import shutil
import sys

app = Path(__file__).resolve().parents[1] / "boilernaya/app"
sys.path.insert(0, str(app))
import server

out = Path(sys.argv[1])
out.mkdir(exist_ok=True, parents=True)
for name in server.DOM_PUBLIC:
    if name != "worker.js":
        shutil.copyfile(app / "dom" / name, out / name)
car = Path(__file__).with_name("li9")
shutil.copytree(car / "assets", out, dirs_exist_ok=True)
bundle = server.dom_bundle(android=True)
assert bundle.endswith(b"})();")
style = json.dumps((car / "card.css").read_text(encoding="utf-8"), ensure_ascii=False)
(out / "house.js").write_bytes(b"\n".join([
    bundle[:-5], f"const LI9_STYLE = {style};".encode(),
    (car / "vehicle.js").read_bytes(), (car / "card.js").read_bytes(), b"})();",
]))
index = out / "index.html"
index.write_text(index.read_text().replace("?v=__VERSION__", ""))
shutil.copyfile(Path(__file__).with_name("notices.js"), out / "notices.js")
shutil.copyfile(Path(__file__).with_name("splash.html"), out / "splash.html")
shutil.copyfile(app / "dom" / "art.js", out / "welcome-art.js")
shutil.copyfile(Path(__file__).with_name("session.js"), out / "session.js")
index.write_text(index.read_text().replace("<head>", '<head><script src="session.js"></script>'))
