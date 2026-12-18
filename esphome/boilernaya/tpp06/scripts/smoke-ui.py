#!/usr/bin/env python3
"""Exercise the actual LVGL simulator through its touch reader and save screenshots."""
from __future__ import annotations

import hashlib
import os
from pathlib import Path
import subprocess
import tempfile
import time

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = ROOT / "artifacts"


def main() -> None:
    ARTIFACTS.mkdir(exist_ok=True)
    binary = ARTIFACTS / "simulator"
    if not binary.is_file():
        raise SystemExit("Build the simulator first.")
    screenshots = ARTIFACTS / "screenshots"
    screenshots.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="tpp06-sim-") as directory:
        work = Path(directory)
        input_path = work / "touch"
        snapshot = work / "screen.ppm"
        environment = dict(os.environ, TPP06_SNAPSHOT=str(snapshot), TPP06_SIM_INPUT=str(input_path))
        hashes: dict[str, str] = {}
        with (ARTIFACTS / "smoke-simulator.log").open("w") as log:
            process = subprocess.Popen([str(binary)], cwd=work, env=environment,
                                       stdout=log, stderr=subprocess.STDOUT)
            try:
                def check_alive() -> None:
                    if process.poll() is not None:
                        raise RuntimeError(f"Simulator exited: {process.returncode}")

                def write_touch(x: int, y: int, pressed: int) -> None:
                    temporary = input_path.with_suffix(".tmp")
                    temporary.write_text(f"{x} {y} {pressed}\n", encoding="ascii")
                    temporary.replace(input_path)

                def tap(x: int, y: int) -> None:
                    check_alive()
                    write_touch(x, y, 1)
                    time.sleep(0.18)
                    write_touch(x, y, 0)
                    time.sleep(0.46)

                def capture(name: str) -> None:
                    check_alive()
                    time.sleep(0.3)
                    with Image.open(snapshot) as image:
                        assert image.size == (320, 480), image.size
                        image = image.convert("RGB")
                        assert len(image.getcolors(320*480) or []) > 20, "Blank screen"
                        image.save(screenshots / f"{name}.png")
                        hashes[name] = hashlib.sha256(image.tobytes()).hexdigest()

                for _ in range(100):
                    check_alive()
                    if snapshot.exists():
                        break
                    time.sleep(0.1)
                capture("01-summary-dark")
                tap(158, 75)
                capture("02-overview-dark")
                tap(262, 75)
                capture("03-large-dark")
                tap(295, 25)
                capture("04-settings-dark")
                tap(231, 95)
                capture("05-settings-light")
                tap(45, 445)
                capture("06-large-light")
                tap(58, 76)
                capture("07-summary-light")
                tap(120, 447)
                capture("08-zones-light")
                tap(99, 142)
                capture("09-thermostat-light")
                tap(252, 320)
                time.sleep(0.6)
                capture("10-thermostat-adjusted")
                tap(197, 445)
                capture("11-water-light")
                tap(276, 445)
                capture("12-vent-light")
                tap(80, 371)
                capture("13-vent-mode")
                tap(295, 25)
                tap(235, 382)
                capture("14-button-assignment")
                tap(280, 135)
                capture("15-button-assignment-updated")
                tap(44, 380)  # Virtual relay in the simulator only.
                capture("16-virtual-relay")
                tap(278, 46)
                tap(160, 330)
                tap(160, 330)  # 60 s -> 30 s -> 15 s
                tap(45, 447)
                time.sleep(16)
                capture("17-standby-clock")
                tap(160, 215)
                capture("18-wake")
                assert hashes["01-summary-dark"] != hashes["02-overview-dark"]
                assert hashes["02-overview-dark"] != hashes["03-large-dark"]
                assert hashes["04-settings-dark"] != hashes["05-settings-light"]
                assert hashes["09-thermostat-light"] != hashes["10-thermostat-adjusted"]
                assert hashes["14-button-assignment"] != hashes["15-button-assignment-updated"]
                assert hashes["17-standby-clock"] != hashes["18-wake"]
                time.sleep(1.3)
                assert (work / "simulator-settings.ini").exists()
                print("UI smoke completed:", len(hashes), "screenshots")
            finally:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


if __name__ == "__main__":
    main()
