"""Read the reviewed public baseline only. Never connect to a DSN from the shell."""
import csv
import hashlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
BASE = HERE.parents[1] / "cars.json"


def render(data):
    data = data.replace(b"\r\n", b"\n")
    cars = json.loads(data)
    # Only the managed display overlay is allowed to differ across releases.
    original = [{k: v for k, v in car.items() if k not in
                 ("catalogCaption", "catalogCover", "catalogVisible")} for car in cars]
    normalized = json.dumps(original, sort_keys=True, separators=(",", ":")).encode()
    if hashlib.sha256(normalized).hexdigest() != "3f97b1388977e8889e6f1d7fd33721a374d184c85f73124360b1764343a08103":
        raise ValueError("Baseline differs. Review source before initializing")
    if len({c["id"] for c in cars}) != 48 or len(cars) != 48:
        raise ValueError("Expected unique vehicle IDs")
    script = (HERE / "seed.sql").read_text(encoding="utf8")
    before, after = script.split("-- DATA\n")
    sys.stdout.write(before)
    csv.writer(sys.stdout, lineterminator="\n").writerow([json.dumps(cars, ensure_ascii=True)])
    sys.stdout.write(after)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf8", newline="\n")
    render(BASE.read_bytes())
