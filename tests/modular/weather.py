"""Run the real ESPHome lambdas, RP weather exchange and one-zone thermal model."""
from pathlib import Path
import re
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FW = ROOT / "firmware"
sys.path.insert(0, str(ROOT / "custom_components/boilernaya"))
import logic  # noqa: E402


def bridge():
    """Extract the shipped code, not a second implementation of the protocol."""
    yaml = (ROOT / "esphome/boilernaya/heating.yaml").read_text()

    def block(suffix):
        lines = suffix.splitlines()
        if lines[0].strip().startswith("'"):
            return lines[0].strip()[1:-1]
        assert lines[0].strip() == "|-"
        end = next(i for i, line in enumerate(lines[1:], 1) if line and not line.startswith("          "))
        return "\n".join(lines[1:end])

    sample = logic.forecast_frame(("test",), 6, 1800000000, 0, 1800000300, -6, 3, 5, -12)
    out = [f'const char* fromHA = "{sample}";', "#define id(v) v",
           "void acceptFrame(std::string x) {",
           block(yaml.split("    id: forecast_frame_text", 1)[1].split("      - lambda:", 1)[1]),
           "}", "uint16_t reg(int address) { switch(address) {"]
    for n in [0x46, 0x48, 0x4B, *range(0x52, 0x60)]:
        match = re.search(rf"      - address: 0x{n:04X}\n        value_type: \w+\n        read_lambda:", yaml)
        out.append(f"case {n}: {{ " + block(yaml[match.end():]) + " }")
    out.extend(["default: return 0;", "} }", "#undef id"])
    return "\n".join(out)


def run(gains=0):
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        (tmp / "weather_bridge.h").write_text(bridge())
        for folder in ["modular/logic_rp2040", "heating_rp2040"]:
            if gains and folder != "heating_rp2040":
                continue
            board = FW / folder
            sources = ["ha_link", "climate", "control"]
            if folder == "heating_rp2040":
                sources += ["sensors", "hw_config", "out_map", "io_board"]
            includes = [tmp, board, FW / "libraries/BoilernayaSensors/src", HERE / "shim",
                        HERE / "shim/dallas", FW / "modular/lib/BnModule/src"]
            subprocess.run(["g++", "-std=c++17", "-O2", "-DBOILERNAYA_BUS_TEST",
                            *([f"-DTEST_GAINS={int(gains)}"] if gains else []), "-ffunction-sections", "-fdata-sections", "-Wl,--gc-sections",
                            "-include", "cmath", *[f"-I{p}" for p in includes],
                            str(HERE / "test_weather.cpp"), *[str(board / f"{s}.cpp") for s in sources],
                            "-o", str(tmp / "weather")], check=True)
            if not gains:
                print(folder, flush=True)
            subprocess.run([tmp / "weather"], check=True)


if __name__ == "__main__":
    run(2 if "--chart" in sys.argv else int("--gains" in sys.argv))
