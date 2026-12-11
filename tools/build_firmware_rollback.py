#!/usr/bin/env python3
"""Build a checksummed rollback archive from one immutable repository revision."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import zipfile
from datetime import datetime, timezone
from pathlib import Path


COMPONENTS = {
    "classic": ("rp", "Контроллер RP2040 (классический)", {"firmware.uf2": "ota/firmware.uf2"}),
    "logic": ("rp", "Модуль логики RP2040", {"firmware.uf2": "ota/modular/firmware.uf2"}),
    "temps": ("rp", "Модуль температур RP2040", {"firmware.uf2": "ota/modular/temps/firmware.uf2"}),
    "ot": ("rp", "Модуль OpenTherm RP2040", {"firmware.uf2": "ota/modular/ot/firmware.uf2"}),
    "screen": ("s3", "Экран схемы ESP32-S3", {
        "bootloader.bin": "ota/modular/screen/bootloader.bin",
        "partitions.bin": "ota/modular/screen/partitions.bin",
        "boot_app0.bin": "ota/modular/screen/boot_app0.bin",
        "firmware.bin.gz": "ota/modular/screen/firmware.bin.gz",
    }),
    "thermo": ("s3", "Комнатный термостат ESP32-S3", {
        "bootloader.bin": "ota/modular/thermostat/bootloader.bin",
        "partitions.bin": "ota/modular/thermostat/partitions.bin",
        "boot_app0.bin": "ota/modular/thermostat/boot_app0.bin",
        "firmware.bin.gz": "ota/modular/thermostat/firmware.bin.gz",
    }),
}


def build(root: Path, source_ref: str, output_dir: Path) -> tuple[Path, Path]:
    root = root.resolve()
    config_path = root / "boilernaya/config.yaml"
    config = config_path.read_text(encoding="utf-8")
    match = re.search(r'(?m)^version:\s*["\']?([0-9][0-9A-Za-z.+-]*)', config)
    if not match:
        raise ValueError(f"Cannot determine app version from {config_path}")
    app_version = match.group(1)
    source_commit = subprocess.check_output(
        ["git", "rev-parse", "--verify", f"{source_ref}^{{commit}}"], text=True
    ).strip()

    payloads: dict[str, bytes] = {}
    manifest_components: dict[str, dict] = {}
    for key, (kind, title, files) in COMPONENTS.items():
        file_meta = {}
        for filename, relative_path in files.items():
            path = root / relative_path
            if not path.is_file():
                raise FileNotFoundError(f"Required firmware is missing: {path}")
            data = path.read_bytes()
            if not data or len(data) > 16 * 1024 * 1024:
                raise ValueError(f"Firmware file is empty or too large: {path}")
            archive_path = f"firmware/{key}/{filename}"
            payloads[archive_path] = data
            file_meta[filename] = {
                "size": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
            }
        manifest_components[key] = {"kind": kind, "title": title, "files": file_meta}

    app_root = root / "boilernaya/app"
    application_files: dict[str, dict] = {}
    for path in sorted(app_root.rglob("*")):
        if not path.is_file() or path.is_symlink() or "__pycache__" in path.parts or path.suffix == ".pyc":
            continue
        relative_path = path.relative_to(app_root).as_posix()
        data = path.read_bytes()
        if len(data) > 16 * 1024 * 1024:
            raise ValueError(f"Application file is too large: {path}")
        payloads["application/" + relative_path] = data
        application_files[relative_path] = {
            "size": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
        }
    if "server.py" not in application_files or len(application_files) > 200:
        raise ValueError("Application archive is missing server.py or contains too many files")

    manifest = {
        "format": "boilernaya-firmware-backup",
        "version": 1,
        "id": f"rollback-{app_version}",
        "app_version": app_version,
        "source_ref": source_ref,
        "source_commit": source_commit,
        "created": datetime.now(timezone.utc).isoformat(),
        "components": manifest_components,
        "application": {"files": application_files},
    }
    safe_version = re.sub(r"[^A-Za-z0-9._-]", "-", app_version)
    output_dir.mkdir(parents=True, exist_ok=True)
    archive = output_dir / f"boilernaya-rollback-{safe_version}.zip"
    manifest_file = output_dir / f"boilernaya-rollback-{safe_version}.manifest.json"
    manifest_json = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    manifest_file.write_text(manifest_json, encoding="utf-8")
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        z.writestr("manifest.json", manifest_json)
        for name, data in payloads.items():
            z.writestr(name, data)
    if archive.stat().st_size > 64 * 1024 * 1024:
        archive.unlink(missing_ok=True)
        manifest_file.unlink(missing_ok=True)
        raise ValueError("Rollback archive exceeds the 64 MiB limit")
    return archive, manifest_file


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True, help="Checkout/extraction of the source revision")
    parser.add_argument("--source-ref", required=True, help="Git tag or commit containing these firmware files")
    parser.add_argument("--output-dir", type=Path, default=Path("dist"))
    args = parser.parse_args()
    archive, manifest = build(args.root, args.source_ref, args.output_dir)
    print(f"Created {archive} and {manifest}")


if __name__ == "__main__":
    main()
