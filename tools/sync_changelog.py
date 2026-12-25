"""Publish the app's Markdown release notes in the channel feed used by installed clients."""
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def releases():
    text = (ROOT / "boilernaya/CHANGELOG.md").read_text(encoding="utf-8")
    config = (ROOT / "boilernaya/config.yaml").read_text(encoding="utf-8")
    version = re.search(r'^version:\s*"?([\d.]+)', config, re.M).group(1)
    sections = re.split(r"^## ", text, flags=re.M)[1:]
    notes = []
    for section in sections:
        header, *lines = section.strip().splitlines()
        # Older notes were maintained independently, with extra details in JSON.
        if header.startswith("0.29.62 "):
            break
        number, date = header.split(" — ")
        items = [line[2:].strip() for line in lines if line.startswith("- ")]
        if not items or any(line and not line.startswith("- ") for line in lines):
            raise SystemExit(f"Use a bullet list for {header}")
        if notes and tuple(map(int, number.split("."))) >= tuple(map(int, notes[-1]["version"].split("."))):
            raise SystemExit(f"Duplicate or out-of-order release: {number}")
        notes.append({"version": number, "date": date, "items": items})
    if not notes or notes[0]["version"] != version:
        raise SystemExit(f"Add release notes for {version} to boilernaya/CHANGELOG.md")
    return notes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    path = ROOT / "changelog.json"
    feed = json.loads(path.read_text(encoding="utf-8"))
    old = feed["app"]
    existing = {e["version"]: e for e in old}
    notes = [{**existing.get(e["version"], {}), **e} for e in releases()]
    legacy = old[old.index(existing["0.29.62"]):]
    if old == notes + legacy:
        return
    if args.check:
        raise SystemExit("Run python3 tools/sync_changelog.py and commit changelog.json")
    feed["app"] = notes + legacy
    path.write_text(json.dumps(feed, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
