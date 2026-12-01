"""Builds the "golden" alert results for the demo season: every field, every day of the last
60 days. Saved to data/demo/alert-golden.json and checked by BOTH test suites, so the
Python and TypeScript alert rules provably give identical numbers.

    python -m tests.golden    # regenerate after changing the demo data or the rule
"""

import csv
import json
from datetime import date, timedelta
from pathlib import Path

from app.alerts import assess_field
from app.config import DATA_DIR

GOLDEN_PATH = DATA_DIR / "demo" / "alert-golden.json"
HISTORY_DAYS = 60
KEYS = ("image_date", "ndmi_z", "ndmi_pct_drop", "baseline_count", "soil_moisture", "days_since_irrigation")


def _csv(path: Path) -> list[dict]:
    rows = list(csv.DictReader(path.open(encoding="utf-8", newline="")))
    for row in rows:
        for key, value in row.items():
            try:
                row[key] = float(value)
            except ValueError:
                pass
    return rows


def build_golden() -> list[dict]:
    fields = [f["properties"] for f in json.loads((DATA_DIR / "fields.geojson").read_text(encoding="utf-8"))["features"]]
    obs = _csv(DATA_DIR / "timeseries" / "observations.csv")
    readings = _csv(DATA_DIR / "timeseries" / "readings.csv")
    irrigation = _csv(DATA_DIR / "timeseries" / "irrigation.csv")
    as_of = max([o["date"] for o in obs] + [r["timestamp"][:10] for r in readings])

    rows = []
    for f in fields:
        for i in range(HISTORY_DAYS, -1, -1):
            day = (date.fromisoformat(as_of) - timedelta(days=i)).isoformat()
            a = assess_field(
                f,
                [o for o in obs if o["field_id"] == f["id"]],
                [r for r in readings if r["field_id"] == f["id"]],
                [e for e in irrigation if e["field_id"] == f["id"]],
                day,
            )
            rows.append({"field_id": f["id"], "as_of": day, "level": a["level"], **{k: a["evidence"][k] for k in KEYS}})
    return rows


if __name__ == "__main__":
    GOLDEN_PATH.write_text(json.dumps(build_golden(), separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {GOLDEN_PATH}")
