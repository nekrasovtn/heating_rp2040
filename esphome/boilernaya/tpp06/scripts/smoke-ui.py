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
        settings = work / "simulator-settings.ini"
        settings.write_text("1 0 1 80 12 60 0 1 2 3\n", encoding="ascii")
        environment["ESPHOME_PREFDIR"] = str(work / "prefs")
        hashes: dict[str, str] = {}
        headers: dict[str, str] = {}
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

                def swipe(start: tuple[int, int], end: tuple[int, int]) -> None:
                    check_alive()
                    for i in range(7):
                        point = tuple(a + (b - a) * i // 6 for a, b in zip(start, end))
                        write_touch(*point, 1)
                        time.sleep(0.065)
                    write_touch(*end, 0)
                    time.sleep(0.37)

                def capture(name: str) -> None:
                    check_alive()
                    time.sleep(0.3)
                    with Image.open(snapshot) as image:
                        assert image.size == (320, 480), image.size
                        image = image.convert("RGB")
                        assert len(image.getcolors(320*480) or []) > 20, "Blank screen"
                        image.save(screenshots / f"{name}.png")
                        hashes[name] = hashlib.sha256(image.tobytes()).hexdigest()
                        headers[name] = hashlib.sha256(image.crop((8, 3, 210, 45)).tobytes()).hexdigest()

                for _ in range(100):
                    check_alive()
                    if snapshot.exists():
                        break
                    time.sleep(0.1)
                capture("01-summary")
                dashboards = ("02-home-temperatures", "03-weather", "04-boiler",
                              "05-vent", "06-water", "07-energy")
                for name in (*dashboards, "08-summary-wrap"):
                    swipe((278, 215), (55, 215))
                    capture(name)
                    if name == "05-vent":
                        tap(82, 401)
                        capture("05a-vent-mode")
                        assert hashes[name] != hashes["05a-vent-mode"]
                assert len({headers[name] for name in ("01-summary", *dashboards)}) == 7, "Dashboard pages repeat"
                assert headers["01-summary"] == headers["08-summary-wrap"]

                swipe((43, 210), (261, 210))
                capture("09-favorite-thermostat")
                # A swipe that starts on the setpoint control must never become a tap.
                swipe((268, 142), (39, 142))
                capture("10-back-to-summary")
                assert headers["01-summary"] == headers["10-back-to-summary"]
                log_path = ARTIFACTS / "smoke-simulator.log"
                assert "Simulated action climate.set_temperature" not in log_path.read_text()

                swipe((155, 456), (155, 135))
                capture("11-settings")
                tap(232, 333)  # Lock screen settings
                capture("11a-lock-settings")
                tap(160, 363)
                capture("11b-lock-outdoor-and-forecast")
                tap(160, 239)  # Wake over the lock action without invoking it.
                assert headers["11a-lock-settings"] != headers["11b-lock-outdoor-and-forecast"]
                tap(277, 96)  # Indoor history on the first card
                tap(160, 363)
                capture("11c-lock-changed-top")
                tap(160, 239)
                tap(42, 166)  # Humidity on the second card instead of the forecast
                tap(160, 363)
                capture("11d-lock-changed-bottom")
                with Image.open(screenshots / "11b-lock-outdoor-and-forecast.png") as original, \
                     Image.open(screenshots / "11c-lock-changed-top.png") as top, \
                     Image.open(screenshots / "11d-lock-changed-bottom.png") as bottom:
                    upper = (12, 120, 156, 233)
                    lower = (164, 120, 308, 233)
                    assert original.crop(upper).tobytes() != top.crop(upper).tobytes()
                    assert original.crop(lower).tobytes() == top.crop(lower).tobytes()
                    assert top.crop(upper).tobytes() == bottom.crop(upper).tobytes()
                    assert top.crop(lower).tobytes() != bottom.crop(lower).tobytes()
                tap(160, 239)
                tap(65, 451)   # Back to panel settings
                tap(277, 206)  # Bedroom as favorite
                tap(277, 132)  # House temperatures as home
                swipe((157, 35), (157, 250))
                capture("12-selected-home")
                assert headers["12-selected-home"] == headers["02-home-temperatures"]
                swipe((43, 212), (260, 212))
                capture("13-bedroom-thermostat")
                assert headers["09-favorite-thermostat"] != headers["13-bedroom-thermostat"]
                tap(267, 142)
                time.sleep(0.65)
                capture("14-adjusted-thermostat")
                assert hashes["13-bedroom-thermostat"] != hashes["14-adjusted-thermostat"]

                swipe((155, 20), (155, 235))
                capture("15-quick-center")
                tap(105, 63)
                capture("16-quick-toggle")
                tap(242, 445)
                capture("17-quick-settings")
                tap(42, 97)  # Custom HA entity in slot 1
                tap(57, 451)
                capture("18-custom-quick-slot")
                assert hashes["16-quick-toggle"] != hashes["18-custom-quick-slot"]
                swipe((155, 458), (155, 162))
                capture("19-return-to-thermostat")
                assert headers["13-bedroom-thermostat"] == headers["19-return-to-thermostat"]

                swipe((155, 456), (155, 149))
                tap(229, 66)   # Warm theme
                tap(77, 276)   # Display options
                tap(217, 336)  # Disable transitions
                tap(83, 336)   # Hide date
                capture("20b-display-options")
                tap(65, 451)
                capture("20-warm-settings")
                tap(232, 333)
                capture("20a-warm-lock-settings")
                tap(160, 363)
                capture("21-lock-indoor-and-humidity")
                tap(160, 239)
                capture("22-wake")
                assert headers["20a-warm-lock-settings"] == headers["22-wake"]
                time.sleep(1.3)
                saved = [int(value) for value in settings.read_text().split()]
                assert saved == [4, 1, 1, 80, 12, 60, 0, 1, 2, 3, 1, 1, 0, 0, 4, 6, 0, 7, 1, 2], saved
                actions = log_path.read_text()
                assert actions.count("Simulated action climate.set_temperature") == 1
                assert actions.count("Simulated action switch.toggle") == 1
                assert actions.count("Simulated action select.select_option") == 1
                print(f"UI smoke completed: {len(hashes)} screenshots")
            finally:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


if __name__ == "__main__":
    main()
