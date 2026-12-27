"""Reproduce the 858 weekly traces or check an existing report for matched pairs."""
import csv
import io
import os
from pathlib import Path
import statistics
import subprocess
import sys

HERE = Path(__file__).resolve().parent
SCHEDULE = {1080: ("743", "744", "745", "746"), 367: ("745", "746"),
            733: ("745", "746"), 1103: ("745", "746")}


def simulate(tag, minute):
    env = {k: v for k, v in os.environ.items() if not k.startswith("BN_")}
    env["BN_START"] = str(minute)
    if minute != 1080:
        env.update(BN_MODE="1", BN_DAYS="6")
    command = ["weather.py", "--gains"] if tag == "746" else ["weather_history.py", tag]
    return subprocess.check_output([sys.executable, *command], cwd=HERE, env=env, text=True)


def report(run):
    result = []
    for minute, tags in SCHEDULE.items():
        for tag in tags:
            for row in csv.DictReader(io.StringIO(run(tag, minute))):
                result.append(dict(firmware=".".join(tag), start_min=str(minute), **row))
    return result


def verify(rows):
    assert len(rows) == 858
    groups = {}
    for row in rows:
        key = (int(row["start_min"]), row["firmware"].replace(".", ""))
        sample = tuple(row[k] for k in ("house", "control", "event", "days", "W", "minutes", "bias_C"))
        group = groups.setdefault(key, {})
        assert sample not in group
        group[sample] = row
    for minute, tags in SCHEDULE.items():
        reference = groups[minute, "745"]
        for tag in tags:
            group = groups[minute, tag]
            assert len(group) == (39 if minute != 1080 else 78 if tag in ("743", "744") else 234)
            assert group.keys() == {k for k in reference if tag >= "745" or k[1] == "FULL"}
            for k, row in group.items():
                if tag == "746" and k[2] == "baseline":
                    assert all(row[field] == reference[k][field] for field in row if field != "firmware")
            error = statistics.mean(float(r["MAE_C"]) for r in group.values())
            print(f"{minute:4} {tag} n={len(group)} MAE={error:.4f}", file=sys.stderr)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        with open(sys.argv[1]) as f:
            verify(list(csv.DictReader(f)))
    else:
        data = report(simulate)
        verify(data)
        writer = csv.DictWriter(sys.stdout, fieldnames=data[0].keys(), lineterminator="\n")
        writer.writeheader()
        writer.writerows(data)
