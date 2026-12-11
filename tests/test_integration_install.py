import tempfile,pathlib,json,shutil,os
from unittest.mock import patch
DOMAIN="boilernaya"
import ast
server=pathlib.Path(__file__).resolve().parents[1]/"boilernaya"/"app"/"server.py"
tree=ast.parse(server.read_text(encoding="utf-8"))
helper=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=="_replace_integration")
exec(compile(ast.Module(body=[helper],type_ignores=[]),str(server),"exec"),globals())

with tempfile.TemporaryDirectory() as root:
    root=pathlib.Path(root)
    INTEG_DST=str(root/"custom_components"/"boilernaya")
    source=root/"source"
    source.mkdir()
    (source/"manifest.json").write_text(json.dumps({"domain":DOMAIN}))
    (source/"__init__.py").write_text("value=2\n")
    pathlib.Path(INTEG_DST).mkdir(parents=True)
    (pathlib.Path(INTEG_DST)/"manifest.json").write_text(json.dumps({"domain":DOMAIN}))
    (pathlib.Path(INTEG_DST)/"__init__.py").write_text("value=1\n")
    shutil.copytree(INTEG_DST,INTEG_DST+".old")
    _replace_integration(str(source))
    assert [p.name for p in (root/"custom_components").iterdir()]==["boilernaya"]
    assert list((root/".boilernaya-installs").glob("*/previous/manifest.json"))
    real_replace=os.replace
    def fail_install(src,dst):
        if pathlib.Path(src).name=="new": raise OSError("simulated failure")
        return real_replace(src,dst)
    (source/"__init__.py").write_text("value=3\n")
    try:
        with patch("os.replace",side_effect=fail_install): _replace_integration(str(source))
    except OSError: pass
    else: raise AssertionError("expected failure")
    assert (pathlib.Path(INTEG_DST)/"__init__.py").read_text()=="value=2\n"
    assert [p.name for p in (root/"custom_components").iterdir()]==["boilernaya"]
print("PASS: one integration scanned, legacy backup moved outside, install restored after failure")
