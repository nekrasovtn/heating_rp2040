"""Publish a signed UTF-8 application bundle, optionally package the one-time installer."""

import argparse
import ast
import json
import subprocess
import zipfile
from pathlib import Path

import worker
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parent
SERVER = PROJECT / "server"
UNIT = "boilernaya-connect-updater.service"


def tracked_files():
    names = subprocess.check_output(["git", "ls-files", "-z", "app"], cwd=SERVER).decode().split("\0")
    return {name[4:]: (SERVER / name).read_text() for name in names if name}


def sign(files, key, channel, serial, version, notes, schema):
    body = dict(
        product="boilernaya-connect-v1",
        channel=channel,
        serial=serial,
        version=version,
        notes=notes,
        compat=schema,
        files=files,
    )
    signature = key.sign(worker.encode(body)).hex()
    return worker.encode(dict(release=body, signature=signature)) + b"\n"


def bootstrap(path, release):
    # First install also brings two known VPS baselines up to the shared schema.
    infra = [
        "infra/nginx/connect-" + n
        for n in ("tls.conf", "runtime.conf", "homes.conf", "wildcard.conf.example")
    ]
    extra = {
        p: (PROJECT / p).read_text()
        for p in infra
        + ["infra/scripts/backup.sh", "infra/scripts/restore.sh", "server/migrations/003_subscriptions.sql"]
    }
    known = {}
    for ref in ("4554b8d82fee55009bc6d5e389984d80b8017e72", "a009ce9dab03a6012a6c235ef04aa31e12542299"):
        output = subprocess.check_output(
            [
                "git",
                "ls-tree",
                "-r",
                ref,
                "server/app",
                "server/migrations",
                "infra/nginx",
                "infra/scripts",
                "infra/docker-compose.yml",
                "server/requirements.lock",
            ],
            cwd=PROJECT,
        )
        for line in output.decode().splitlines():
            blob, name = line.split("\t")
            value = subprocess.check_output(["git", "cat-file", "blob", blob.split()[-1]], cwd=PROJECT)
            known.setdefault(name, []).append(worker.digest(value))
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as z:
        z.write(HERE / "install.py", "__main__.py")
        for name in ["worker.py", "ingress.py", "release.pub", UNIT]:
            z.write(HERE / name, name)
        z.writestr("release.json", release)
        z.writestr("bootstrap.json", worker.encode(dict(known=known, extra=extra)))
    print(worker.digest(path.read_bytes()), path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--key", type=Path, required=True)
    parser.add_argument("--channel", choices=worker.CHANNELS, required=True)
    parser.add_argument("--serial", type=int, required=True)
    parser.add_argument("--notes", required=True)
    parser.add_argument("--installer", type=Path)
    args = parser.parse_args()
    if args.key.stat().st_mode & 0o077 or args.key.resolve().is_relative_to(PROJECT.parent):
        parser.error("Keep the signing key outside Git, mode 0600")
    key = Ed25519PrivateKey.from_private_bytes(args.key.read_bytes())
    public = bytes.fromhex((HERE / "release.pub").read_text())
    worker.require(key.public_key().public_bytes_raw() == public, "Wrong signing key")
    files = tracked_files()
    version = ast.literal_eval(files["__init__.py"].split("__version__ = ")[1].splitlines()[0])
    schema = worker.compat(SERVER)
    release = sign(files, key, args.channel, args.serial, version, args.notes, schema)
    meta, _ = worker.verify(release, public, args.channel, schema)
    out = PROJECT / "releases" / f"{args.channel}.json"
    if out.exists() and out.read_bytes() != release:
        worker.require(json.loads(out.read_bytes())["release"]["serial"] < args.serial, "Increase --serial")
    out.write_bytes(release)
    print(meta["version"], meta["id"])
    if args.installer:
        bootstrap(args.installer, release)


if __name__ == "__main__":
    main()
