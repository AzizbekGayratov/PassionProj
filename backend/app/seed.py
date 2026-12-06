"""Fills an empty database from the files in /data (the single source of truth).

    python -m app.seed          # seed only if the database is empty
    python -m app.seed --reset  # delete everything and seed again
"""

import csv
import json
import sys
from pathlib import Path

from sqlmodel import Session, SQLModel, delete, select

from .config import DATA_DIR, get_settings
from .db import init_db
from .monitoring import rebuild_history
from .models import AlertEvent, Device, FarmField, FieldStatus, Irrigation, Meta, Observation, Reading, Report, ReportPhoto


def _read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def seed(session: Session, data_dir: Path = DATA_DIR) -> bool:
    """Seeds the database if it has no fields yet. Returns True if it seeded."""
    if session.exec(select(FarmField)).first() is not None:
        return False

    geojson = json.loads((data_dir / "fields.geojson").read_text(encoding="utf-8"))
    for feature in geojson["features"]:
        p = feature["properties"]
        session.add(
            FarmField(
                id=p["id"],
                name=p.get("name"),
                crop=p["crop"],
                area_ha=p["area_ha"],
                village=p["village"],
                refill_point_pct=p["refill_point_pct"],
                source=p["source"],
                boundary_json=json.dumps(feature["geometry"]),
            )
        )
    session.flush()  # fields must exist before rows that reference them

    for row in _read_csv(data_dir / "timeseries" / "observations.csv"):
        session.add(Observation.model_validate(row))  # model_validate converts "0.61" → 0.61
    for row in _read_csv(data_dir / "timeseries" / "readings.csv"):
        session.add(Reading.model_validate(row))
    for row in _read_csv(data_dir / "timeseries" / "irrigation.csv"):
        session.add(Irrigation.model_validate(row))
    for item in json.loads((data_dir / "demo" / "detectors.json").read_text(encoding="utf-8")):
        session.add(Device.model_validate(item))
    for item in json.loads((data_dir / "demo" / "reports.json").read_text(encoding="utf-8")):
        item.pop("sync_state", None)  # a stored report is synced by definition
        session.add(Report.model_validate(item))

    session.commit()
    return True


def reset(session: Session) -> None:
    for table in (AlertEvent, FieldStatus, Meta, Reading, Observation, Irrigation, Device, ReportPhoto, Report, FarmField):
        session.exec(delete(table))
    session.commit()


if __name__ == "__main__":
    engine = init_db(get_settings().database_url)
    SQLModel.metadata.create_all(engine)
    with Session(engine) as s:
        if "--reset" in sys.argv:
            reset(s)
        if seed(s):
            rebuild_history(s)
            print("Seeded from /data.")
        else:
            print("Database already has data; use --reset to reseed.")
