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
    if hashlib.sha256(data).hexdigest() != "54b721f3b47804f20bd07cf8354a365a227080ed396da48017b79a551f196071":
        raise ValueError("Baseline differs. Review source before initializing")
    cars = json.loads(data)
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
