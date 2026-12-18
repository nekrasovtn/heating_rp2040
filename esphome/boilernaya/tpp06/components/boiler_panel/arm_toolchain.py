"""Prepare the ARMv5TE compiler for ESPHome's host backend."""

import hashlib
import logging
import os
from pathlib import Path
import platform
import shlex
import shutil
import subprocess
import tarfile
import tempfile

from filelock import FileLock
import requests

from esphome.core import CORE, EsphomeError

_LOGGER = logging.getLogger(__name__)
OPENSSL_VERSION = "3.5.10"
OPENSSL_HASH = "809c73022dfbda5dc7c6c6908cb838d59cbbace61c02f4e6b5cbf0b3c456ca03"
TARGET = ("-march=armv5te", "-marm", "-mfloat-abi=soft")
PACKAGES = ("gcc-arm-linux-gnueabi", "g++-arm-linux-gnueabi", "binutils-arm-linux-gnueabi")
HOST_LIBRARIES = ("libbfd-", "libctf", "libopcodes-", "libsframe", "libisl", "libmpc",
                  "libmpfr", "libgmp", "libjansson", "libzstd")


def verified_archive(cache: Path, url: str, expected: str) -> Path:
    archive = cache / url.rsplit("/", 1)[-1]
    if archive.is_file():
        with archive.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() == expected:
                return archive
    _LOGGER.info("Downloading TPP06 build dependency %s", archive.name)
    temporary = archive.with_suffix(archive.suffix + ".part")
    try:
        with requests.get(url, stream=True, timeout=(15, 60)) as response:
            response.raise_for_status()
            with temporary.open("wb") as stream:
                for block in response.iter_content(chunk_size=1024 * 1024):
                    stream.write(block)
        with temporary.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
                raise EsphomeError(f"Checksum mismatch: {archive.name}")
        temporary.replace(archive)
        return archive
    finally:
        temporary.unlink(missing_ok=True)


def prepare_compiler(cache: Path) -> Path:
    prefix = cache / "gcc"
    marker = prefix / "usr/bin/arm-linux-gnueabi-g++"
    if marker.is_file():
        return prefix
    for tool in ("apt-get", "dpkg-deb"):
        if not shutil.which(tool):
            raise EsphomeError(f"TPP06 requires Debian ESPHome Device Builder with {tool}")
    _LOGGER.info("Downloading Debian ARM Linux EABI cross-compiler packages")
    with tempfile.TemporaryDirectory(prefix="apt-", dir=cache) as directory:
        work = Path(directory)
        for folder in ("lists/partial", "archives/partial"):
            (work / folder).mkdir(parents=True)
        status = work / "status"
        status.touch()
        apt = ["apt-get", "-o", "Debug::NoLocking=true", "-o", f"Dir::State::lists={work / 'lists'}",
               "-o", f"Dir::State::status={status}", "-o", f"Dir::Cache={work}",
               "-o", f"Dir::Cache::archives={work / 'archives'}", "-o", "Acquire::Retries=2",
               "-o", "Acquire::http::Timeout=30", "-o", "Acquire::https::Timeout=30"]
        # APT verifies Release signatures and package hashes. Download only
        # and unpack into the build cache, leaving system packages untouched.
        subprocess.run([*apt, "update"], check=True, timeout=180)
        subprocess.run([*apt, "install", "-y", "--download-only", "--no-install-recommends",
                        "--no-remove", *PACKAGES], check=True, timeout=360)
        staging = work / "gcc"
        staging.mkdir()
        for archive in sorted((work / "archives").glob("*.deb")):
            name = archive.name.split("_", 1)[0]
            if (name.endswith(("-arm-linux-gnueabi", "-armel-cross"))
                    or name.startswith(("binutils-common", "gcc-"))
                    or name.startswith(HOST_LIBRARIES)):
                subprocess.run(["dpkg-deb", "-x", str(archive), str(staging)], check=True, timeout=60)
        if not (staging / "usr/bin/arm-linux-gnueabi-g++").is_file():
            raise EsphomeError("Debian package cache did not contain the TPP06 cross-compiler")
        lib = staging / "host-libs"
        lib.mkdir()
        for library in (staging / "usr/lib").glob("*-linux-gnu/*.so*"):
            if library.name.startswith(HOST_LIBRARIES) and library.is_file():
                (lib / library.name).symlink_to(os.path.relpath(library, lib))
        staging.rename(prefix)
    return prefix


def build_openssl(cache: Path, compiler: Path, environment: dict) -> Path:
    prefix = cache / f"openssl-{OPENSSL_VERSION}-armv5"
    if (prefix / "lib/libcrypto.a").is_file() and (prefix / "include/openssl/evp.h").is_file():
        return prefix
    for tool in ("perl", "make"):
        if not shutil.which(tool):
            raise EsphomeError(f"TPP06 cross-compilation requires {tool} in ESPHome Device Builder")
    archive_name = f"openssl-{OPENSSL_VERSION}.tar.gz"
    archive = verified_archive(
        cache, f"https://github.com/openssl/openssl/releases/download/openssl-{OPENSSL_VERSION}/{archive_name}",
        OPENSSL_HASH,
    )
    _LOGGER.info("Building static OpenSSL for TPP06 (first build only)")
    with tempfile.TemporaryDirectory(prefix="openssl-build-", dir=cache) as directory:
        work = Path(directory)
        with tarfile.open(archive, "r:*") as stream:
            stream.extractall(work, filter="data")
        source = work / f"openssl-{OPENSSL_VERSION}"
        # Pthread fallback avoids pulling ARMv7 libatomic objects into the ELF.
        config = ["perl", "Configure", "linux-armv4", "no-shared", "no-asm", "no-tests",
                  "no-apps", "no-docs", "no-dso", "no-engine", "no-legacy",
                  f"--cross-compile-prefix={compiler}", f"--prefix={prefix}", "--libdir=lib",
                  *TARGET, "-DBROKEN_CLANG_ATOMICS"]
        staging = work / "install"
        for command in (config, ["make", "-j4", "build_libs"],
                        ["make", "install_dev", f"DESTDIR={staging}"]):
            subprocess.run(command, cwd=source, env=environment, check=True, timeout=600)
        (staging / prefix.relative_to(prefix.anchor)).rename(prefix)
    return prefix


def configure_arm_toolchain() -> None:
    if platform.system() != "Linux":
        raise EsphomeError("TPP06 automatic builds require Linux ESPHome Device Builder")
    cache = CORE.config_dir / ".esphome" / "tpp06-toolchain" / f"gcc-{platform.machine()}-v1"
    cache.mkdir(parents=True, exist_ok=True)
    try:
        with FileLock(str(cache / "prepare.lock"), timeout=900):
            root = prepare_compiler(cache)
            compiler = root / "usr/bin/arm-linux-gnueabi-"
            library_path = str(root / "host-libs")
            if old_path := os.environ.get("LD_LIBRARY_PATH"):
                library_path += os.pathsep + old_path
            environment = {**os.environ, "LD_LIBRARY_PATH": library_path}
            for variable in ("CC", "CXX", "AR", "RANLIB", "CROSS_COMPILE"):
                environment.pop(variable, None)
            prefix = build_openssl(cache, compiler, environment)
    except (OSError, requests.RequestException, subprocess.SubprocessError, tarfile.TarError, TimeoutError) as err:
        raise EsphomeError(f"TPP06 ARM toolchain preparation failed: {err}") from err

    # ESPHome's host Ninja backend obtains compiler commands from this process.
    os.environ.update({
        "LD_LIBRARY_PATH": library_path,
        "CC": shlex.join((f"{compiler}gcc", *TARGET, f"-I{prefix / 'include'}")),
        "CXX": shlex.join((f"{compiler}g++", *TARGET, "-static", "-s",
                            f"-I{prefix / 'include'}", f"-L{prefix / 'lib'}")),
        "AR": shlex.quote(f"{compiler}ar"),
        "OBJDUMP": shlex.quote(f"{compiler}objdump"),
        "READELF": shlex.quote(f"{compiler}readelf"),
        "ESPHOME_CCACHE_ENABLE": "0",
    })
    _LOGGER.info("TPP06 compiler: ARMv5TE soft-float (static Linux)")
