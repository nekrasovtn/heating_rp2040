"""Repack only the reviewed DOM 1 data. Do not execute code from the input zip."""
import argparse
from hashlib import sha256
from pathlib import Path
import json
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

HERE = Path(__file__).resolve().parent
OLD = "3ff4f3c9bc61b62e6316999bbdf8439a20404102a74655eddf61de6d784b451c"
NEW = "d38ca7d2ff7d34f74f65efce04344d1f57576756f21250536ca59d1a52c9c134"
BASE = "9ca5fbc24272337a7ef8c124b307d4ea358342cb9286e942fc5672475cefa5c4"
APK = "21e922ce6b7a1a26da29cdd6fcc74b84eb05794f9f08d5099fbc54a6e6e31b45"


def response(source, methods, *, quick2=False):
    # The APK hash above pins all original sections. Retain the runtime
    # all-or-nothing guards across future APK updates, including CSS changes.
    def section(name, start, end, edits):
        first = source.index(start)
        last = source.index(end, first)
        part = source[first:last]
        for old, new in edits:
            if part.count(old) != (2 if old == "transition:transform .18s ease" else 1):
                raise ValueError(f"{name}: ambiguous edit {old}")
        methods.append([name, start, end, sha256(part.encode()).hexdigest(), edits])

    enter, dim, leave = (100, 90, 60) if quick2 else (145, 120, 77.5)
    def duration(ms):
        return f"{ms/1000:g}".lstrip("0") + "s"

    transitions = [
        ("animation:enter .29s", "animation:enter " + duration(enter)),
        ("animation:dim .24s", "animation:dim " + duration(dim)),
        ("animation:undim .155s", "animation:undim " + duration(leave)),
        ("animation:arrive .32s", "animation:arrive .16s"),
        ("28ms", "14ms"),
        ("animation:pop .35s", "animation:pop .175s"),
        ("animation:more-in .28s", "animation:more-in .14s"),
        ("animation-delay:.045s", "animation-delay:.0225s"),
        ("animation-delay:.09s", "animation-delay:.045s"),
        ("animation:pl-enter .26s", "animation:pl-enter .13s"),
        ("transition:background-color .22s,transform .17s,color .2s,opacity .2s",
         "transition:background-color .11s,transform .085s,color .1s,opacity .1s"),
        ("transition:background .15s", "transition:background .075s"),
        ("transition:color .22s,background .22s", "transition:color .11s,background .11s"),
        ("transition:transform .18s,background-color .2s", "transition:transform .09s,background-color .1s"),
        ("transition:transform .18s ease", "transition:transform .09s ease"),
        ("transition:width .24s", "transition:width .12s"),
        ("transition:y .24s", "transition:y .12s"),
        ("animation:trace .72s", "animation:trace .36s"),
    ]
    script = (HERE / "quick.js").read_text()
    hooks = "panelResponse(this);"
    if quick2:
        transitions.append(("@keyframes enter{from{opacity:.2;transform:translateY(45px)}",
                            "@keyframes enter{from{opacity:.5;transform:translateY(20px)}"))
        script += "\n" + (HERE / "quick2.js").read_text()
        hooks += "panelImmediate(this);"
    section("Transitions", 'const STYLE = "', '\n', transitions)
    start = "class DomApplication extends HTMLElement {"
    section("Response", start, "  set model(h){", [
        (start, script + "\n" + start),
        ("this.room=ALL;", hooks + "this.room=ALL;"),
        ("  disconnectedCallback(){", "  disconnectedCallback(){this.panelRelease?.();"),
    ])
    section("Exit", "  dismiss(exit=false){", "  showSheet(kind,title,html){",
            [("duration:155,easing:", f"duration:{leave},easing:")])
    dialog = next(row for row in methods if row[0] == "Dialog")
    dialog[4].append(["duration:290,easing:", f"duration:{enter},easing:"])
    methods.sort(key=lambda row: source.index(row[1]))
    pos = 0
    for name, start, end, digest, edits in methods:
        first = source.index(start, pos)
        pos = source.index(end, first)
        part = source[first:pos]
        if sha256(part.encode()).hexdigest() != digest:
            raise ValueError(name)
        for old, new in edits:
            if old not in part:
                raise ValueError(name)
            part = part.replace(old, new)
    return json.dumps(methods, ensure_ascii=False, indent=2).encode()


def build(base, apk, output):
    if sha256(base.read_bytes()).hexdigest() != BASE or sha256(apk.read_bytes()).hexdigest() != APK:
        raise ValueError("Expected DOM 1 from 53302e9 and APK 0.6.30 from 39b81a7")
    with ZipFile(base) as bundle:
        files = {f: bundle.read(f) for f in ("LICENSE", "NOTICE", "methods.json")}
    with ZipFile(apk) as bundle:
        source = bundle.read("assets/house.js").decode()
    methods = json.loads(files["methods.json"])
    pos = 0
    for method in methods:
        name, start, end, digest, edits = method
        i = source.index(start, pos)
        pos = source.index(end, i)
        part = source[i:pos]
        if name == "Dialog" and digest == OLD:
            method[3] = NEW
        if sha256(part.encode()).hexdigest() != method[3]:
            raise ValueError("Unexpected change in " + name)
        for old, new in edits:
            if old not in part:
                raise ValueError("Unmatched edit in " + name)
            part = part.replace(old, new)
    files["methods30.json"] = json.dumps(methods, ensure_ascii=False, indent=2).encode()
    files["quick30.json"] = response(source, methods)
    files["quick2-30.json"] = response(source, json.loads(files["methods30.json"]), quick2=True)
    files["__main__.py"] = (HERE / "probe.py").read_bytes()
    files["scanout.py"] = (HERE / "scanout.py").read_bytes()
    with ZipFile(output, "w") as archive:
        for name, body in files.items():
            archive.writestr(ZipInfo(name), body, compress_type=ZIP_DEFLATED)
    print(sha256(output.read_bytes()).hexdigest(), output.name)


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("base", type=Path)
    cli.add_argument("apk", type=Path)
    cli.add_argument("--output", type=Path, default=HERE / "panel-check.pyz")
    args = cli.parse_args()
    build(args.base, args.apk, args.output)
