"""Maintainer utility. Use only a private key kept outside the repository."""
import base64
import json
from pathlib import Path
import runpy
import subprocess
import sys

root = Path(__file__).resolve().parent
key = Path(sys.argv[1]).resolve()
if key == root or root in key.parents:
    sys.exit("Храните закрытый ключ вне проекта")
script = root / "ha-panel.py"
app = runpy.run_path(str(script))
program = script.read_bytes()
signature = subprocess.run(["openssl", "dgst", "-sha256", "-sign", str(key)], input=program,
                           stdout=subprocess.PIPE, check=True).stdout
manifest = dict(version=app["VERSION"], sha256=app["digest"](program),
                signature=base64.b64encode(signature).decode("ascii"))
app["verify"](program, manifest)
(root / "update.json").write_text(json.dumps(manifest, indent=2) + "\n")
(root / "SHA256SUMS").write_text(manifest["sha256"] + "  ha-panel.py\n")
