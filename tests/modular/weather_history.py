"""Reproduce earlier releases with their real controllers, not a legacy mode flag."""
from pathlib import Path
import subprocess
import tempfile
import sys

import weather

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
MAIN = """
int main() {
  bus.gateway = gateway;
  for (House m : {House{"light",1.5,1800},House{"medium",3,5400},House{"heavy",6,10800}}) {
    auto r = simulate(m,2,3,INPUT);
    printf("%s,FULL,3,%.4f,%.2f,%.2f,%.2f,%u,%.2f,%.3f\\n",
           m.name,r.mae,r.outside,r.over,r.under,r.starts,r.on,r.shift);
  }
}
"""


def compare(revision, protocol, gains=False, response=False):
    with tempfile.TemporaryDirectory() as folder:
        tmp = Path(folder)
        archive = subprocess.check_output(
            ["git", "archive", revision, "firmware/heating_rp2040", "firmware/libraries"], cwd=ROOT)
        subprocess.run(["tar", "-xf", "-", "-C", tmp], input=archive, check=True)
        board = tmp / "firmware/heating_rp2040"
        # Exclude tests for optional features not present in the selected commit.
        base = (HERE / "test_weather.cpp").read_text().split("static uint16_t config[4]")[0]
        model = (HERE / "weather_model.h").read_text().split("static void simulateWeather()")[0]
        if not response:
            model = model.replace("s.response.group = group;", "").replace("s.response.recommended()", "0")
        main = MAIN.replace("INPUT", protocol)
        if gains:
            events = (HERE / "heat_events.h").read_text().replace("2,3,Normal", "2,3,"+protocol)
            if not response:
                events = events.replace("mode < 3", "mode < 1")
            main = events+"\nint main(){bus.gateway=gateway;simulateGains(false);}"
        (tmp / "benchmark.cpp").write_text(base + model + main)
        (tmp / "weather_bridge.h").write_text(weather.bridge())
        includes = [tmp, board, tmp / "firmware/libraries/BoilernayaSensors/src", HERE / "shim", HERE / "shim/dallas"]
        sources = ["ha_link", "climate", "control", "sensors", "hw_config", "out_map", "io_board"]
        subprocess.run(["g++", "-std=c++17", "-O2", "-DBOILERNAYA_BUS_TEST",
                        "-ffunction-sections", "-fdata-sections", "-Wl,--gc-sections", "-include", "cmath",
                        *[f"-I{p}" for p in includes], str(tmp / "benchmark.cpp"),
                        *[str(board / f"{s}.cpp") for s in sources], "-o", str(tmp / "run")], check=True)
        if not gains:
            print(revision, flush=True)
        subprocess.run([tmp / "run"], check=True)


if __name__ == "__main__":
    if len(sys.argv)>1:
        tag = sys.argv[1]
        compare({"743":"1d6d7c6","744":"279d8b0","745":"3997cdf"}[tag],
                "Old" if tag=="743" else "Normal", True, tag=="745")
        sys.exit()
    compare("1d6d7c6", "Old")
    compare("279d8b0", "Normal")
