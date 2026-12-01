"""The API. Run from the backend/ folder:

    .venv\\Scripts\\python -m uvicorn app.main:app --reload --port 8000

Interactive docs: http://localhost:8000/docs
"""

import json
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, func, select

from .alerts import assess_field, explain_en
from .config import get_settings
from .db import get_session, init_db
from .models import Device, FarmField, Irrigation, Observation, Reading, Report
from .schemas import IngestIn, ReportIn
from .seed import seed

settings = get_settings()
SessionDep = Annotated[Session, Depends(get_session)]
MAX_PHOTO_BYTES = 5 * 1024 * 1024
LOW_BATTERY_PCT = 20
# A soil-moisture rise this big between two readings means the field was irrigated.
IRRIGATION_JUMP_PCT = 6.0


def iso_utc(value: datetime) -> str:
    """Normalises a timestamp to the format used everywhere: 2026-07-14T06:00:00Z."""
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


@asynccontextmanager
async def lifespan(_: FastAPI):
    engine = init_db(settings.database_path)
    with Session(engine) as session:
        seed(session)  # only seeds an empty database
    yield


app = FastAPI(
    title=f"{settings.brand_name} API",
    version="0.2.0",
    description="Fields, satellite observations, ground-sensor readings, alerts and community reports. "
    "Values with source = demo are generated demo data, not measurements.",
    lifespan=lifespan,
)
# CORS: the origins in CORS_ORIGINS, plus any localhost port (handy during development).
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)
settings.uploads_dir.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.uploads_dir), name="uploads")


# ---------------------------------------------------------------- read endpoints


@app.get("/", include_in_schema=False)
def root() -> RedirectResponse:
    return RedirectResponse("/docs")


@app.get("/api/health", tags=["meta"])
def health(session: SessionDep) -> dict[str, Any]:
    return {"status": "ok", "fields": len(session.exec(select(FarmField.id)).all())}


@app.get("/api/fields", tags=["fields"])
def list_fields(session: SessionDep) -> dict[str, Any]:
    """All fields as a GeoJSON FeatureCollection, the same format as data/fields.geojson."""
    features = []
    for f in session.exec(select(FarmField).order_by(FarmField.id)).all():
        properties = f.model_dump(exclude={"boundary_json"})
        features.append({"type": "Feature", "properties": properties, "geometry": json.loads(f.boundary_json)})
    return {"type": "FeatureCollection", "features": features}


@app.get("/api/observations", tags=["fields"])
def list_observations(session: SessionDep, field_id: str | None = None) -> list[dict[str, Any]]:
    query = select(Observation).order_by(Observation.field_id, Observation.date)
    if field_id:
        query = query.where(Observation.field_id == field_id)
    return [o.model_dump(exclude={"id"}) for o in session.exec(query).all()]


@app.get("/api/readings", tags=["sensors"])
def list_readings(
    session: SessionDep,
    field_id: str | None = None,
    since: Annotated[str | None, Query(description="Only readings after this ISO timestamp")] = None,
) -> list[dict[str, Any]]:
    query = select(Reading).order_by(Reading.field_id, Reading.timestamp)
    if field_id:
        query = query.where(Reading.field_id == field_id)
    if since:
        query = query.where(Reading.timestamp > since)
    return [r.model_dump(exclude={"id"}) for r in session.exec(query).all()]


@app.get("/api/irrigation", tags=["fields"])
def list_irrigation(session: SessionDep, field_id: str | None = None) -> list[dict[str, Any]]:
    query = select(Irrigation).order_by(Irrigation.field_id, Irrigation.date)
    if field_id:
        query = query.where(Irrigation.field_id == field_id)
    return [i.model_dump(exclude={"id"}) for i in session.exec(query).all()]


@app.get("/api/devices", tags=["sensors"])
def list_devices(session: SessionDep) -> list[Device]:
    return list(session.exec(select(Device).order_by(Device.id)).all())


@app.get("/api/alerts", tags=["alerts"])
def list_alerts(session: SessionDep) -> list[dict[str, Any]]:
    """Current assessment of every field (docs/data-format.md#alert-rule), evaluated as of the
    latest date that has data. Includes an English reason and recommendation."""
    observations = [o.model_dump() for o in session.exec(select(Observation)).all()]
    readings = [r.model_dump() for r in session.exec(select(Reading)).all()]
    irrigation = [i.model_dump() for i in session.exec(select(Irrigation)).all()]
    dates = [o["date"] for o in observations] + [r["timestamp"][:10] for r in readings]
    as_of = max(dates) if dates else datetime.now(UTC).date().isoformat()

    result = []
    for f in session.exec(select(FarmField).order_by(FarmField.id)).all():
        assessment = assess_field(
            f.model_dump(),
            [o for o in observations if o["field_id"] == f.id],
            [r for r in readings if r["field_id"] == f.id],
            [i for i in irrigation if i["field_id"] == f.id],
            as_of,
        )
        assessment["reason"], assessment["recommendation"] = explain_en(assessment)
        result.append(assessment)
    return result


@app.get("/api/reports", tags=["reports"])
def list_reports(session: SessionDep) -> list[dict[str, Any]]:
    reports = session.exec(select(Report).order_by(col(Report.created_at).desc())).all()
    return [{**r.model_dump(), "sync_state": "synced"} for r in reports]


# ---------------------------------------------------------------- write endpoints


@app.post("/api/reports", tags=["reports"], status_code=201)
async def create_report(
    session: SessionDep,
    report: Annotated[ReportIn, Form()],
    photo: Annotated[UploadFile | None, File()] = None,
) -> dict[str, Any]:
    """Accepts a report as multipart/form-data (fields + optional photo).
    Sending the same id again returns the stored report instead of creating a duplicate."""
    existing = session.get(Report, report.id)
    if existing:
        return {**existing.model_dump(), "sync_state": "synced"}

    photo_url = None
    if photo is not None and photo.filename:
        if not (photo.content_type or "").startswith("image/"):
            raise HTTPException(422, "photo must be an image")
        content = await photo.read()
        if len(content) > MAX_PHOTO_BYTES:
            raise HTTPException(413, "photo is larger than 5 MB")
        suffix = {"image/png": ".png", "image/webp": ".webp"}.get(photo.content_type or "", ".jpg")
        (settings.uploads_dir / f"{report.id}{suffix}").write_bytes(content)
        photo_url = f"/uploads/{report.id}{suffix}"

    row = Report(
        **report.model_dump(exclude={"created_at"}),
        created_at=iso_utc(report.created_at),
        photo=photo_url,
        status="reported",
        source="device",
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return {**row.model_dump(), "sync_state": "synced"}


@app.post("/api/ingest", tags=["sensors"])
def ingest(
    session: SessionDep,
    payload: IngestIn,
    x_ingest_token: Annotated[str | None, Header()] = None,
) -> dict[str, Any]:
    """Readings from a detector or the simulator. Requires the X-Ingest-Token header.
    Readings already stored (same device + timestamp) are skipped, so re-sending is safe.

    - A reading gets the device's `source`: readings from a demo device stay "demo".
    - A soil-moisture jump of IRRIGATION_JUMP_PCT or more since the previous reading is
      recorded as an irrigation event (source "sensor_inferred"), which the alert rule uses."""
    if x_ingest_token != settings.ingest_token:
        raise HTTPException(401, "missing or wrong X-Ingest-Token")
    device = session.get(Device, payload.device_id)
    if device is None:
        raise HTTPException(404, f"unknown device {payload.device_id}; register it first")

    stored = 0
    irrigations: list[str] = []
    for r in sorted(payload.readings, key=lambda r: r.timestamp):
        timestamp = iso_utc(r.timestamp)
        previous = session.exec(
            select(Reading)
            .where(Reading.device_id == device.id, Reading.timestamp < timestamp)
            .order_by(col(Reading.timestamp).desc())
        ).first()
        row = Reading(
            **r.model_dump(exclude={"timestamp"}),
            timestamp=timestamp,
            device_id=device.id,
            field_id=device.field_id,
            source=device.source,
        )
        try:
            with session.begin_nested():  # savepoint: one duplicate doesn't undo the others
                session.add(row)
            stored += 1
        except IntegrityError:
            continue  # already have this (device, timestamp)

        if previous and r.soil_moisture - previous.soil_moisture >= IRRIGATION_JUMP_PCT:
            try:
                with session.begin_nested():
                    session.add(Irrigation(field_id=device.field_id, date=timestamp[:10], source="sensor_inferred"))
                irrigations.append(timestamp[:10])
            except IntegrityError:
                pass  # this field already has an irrigation on that date

    latest = max(payload.readings, key=lambda r: r.timestamp)
    if iso_utc(latest.timestamp) >= device.last_seen:  # an old buffered batch doesn't change the status
        device.last_seen = iso_utc(latest.timestamp)
        device.status = "low_battery" if latest.battery_pct < LOW_BATTERY_PCT else "online"
    device.firmware_version = payload.firmware_version
    session.add(device)
    session.commit()

    total = session.exec(select(func.count()).select_from(Reading).where(Reading.device_id == device.id)).one()
    return {"stored": stored, "skipped": len(payload.readings) - stored, "irrigation_detected": irrigations, "device_total": total}
