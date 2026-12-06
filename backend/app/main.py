"""The API. Run from the backend/ folder:

    .venv\\Scripts\\python -m uvicorn app.main:app --reload --port 8000

Interactive docs: http://localhost:8000/docs
"""

import asyncio
import json
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse, Response
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, func, select

from .alerts import assess_field, explain_en
from .config import get_settings
from . import satellite
from .accounts import router as accounts_router
from .auth import current_user, optional_user
from .db import get_engine, get_session, init_db
import math
import secrets

from .models import AlertEvent, Device, FarmField, FieldStatus, Irrigation, Observation, Reading, Report, ReportPhoto, User
from .monitoring import event_dict, field_summary, now_iso, rebuild_history, refresh_fields
from .schemas import UZ_LAT, UZ_LON, DeviceIn, FieldIn, IngestIn, IrrigationIn, ReportIn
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


def update_satellite(field_ids: list[str] | None = None) -> None:
    """Fetches new Sentinel-2 images (all fields, or the given ones). Runs outside requests."""
    if not satellite.configured():
        return
    with Session(get_engine()) as session:
        satellite.update_fields(session, field_ids)


async def satellite_timer() -> None:
    """Every SATELLITE_UPDATE_HOURS: fetch new images for every field (first run a minute after start)."""
    await asyncio.sleep(60)
    while True:
        try:
            await asyncio.to_thread(update_satellite)
        except Exception as e:  # never let the timer die
            print(f"[satellite] update failed: {e}")
        await asyncio.sleep(settings.satellite_update_hours * 3600)


@asynccontextmanager
async def lifespan(_: FastAPI):
    engine = init_db(settings.database_url)
    with Session(engine) as session:
        if seed(session) or session.exec(select(FieldStatus)).first() is None:  # seeds an empty database
            rebuild_history(session)  # stored alerts + their history for the seeded fields
    timer = None
    if satellite.configured() and settings.satellite_update_hours > 0:
        timer = asyncio.create_task(satellite_timer())
    yield
    if timer:
        timer.cancel()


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
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["*"],
)
app.include_router(accounts_router)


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
    """Current assessment of every field (docs/data-format.md#alert-rule), with an English
    reason and recommendation. Stored and kept up to date by app/monitoring.py."""
    result = []
    for status in session.exec(select(FieldStatus).order_by(FieldStatus.field_id)).all():
        assessment = json.loads(status.assessment_json)
        assessment["reason"], assessment["recommendation"] = explain_en(assessment)
        result.append(assessment)
    return result


@app.get("/api/alerts/history", tags=["alerts"])
def alert_history(
    session: SessionDep,
    since: Annotated[str | None, Query(description="Only changes recorded after this cursor (from /api/summary)")] = None,
) -> list[dict[str, Any]]:
    """Alert level changes of all fields in the last 60 days of data, newest first."""
    query = select(AlertEvent).order_by(col(AlertEvent.date).desc(), col(AlertEvent.id).desc())
    if since:
        query = query.where(AlertEvent.created_at > since)
    return [event_dict(e) for e in session.exec(query).all()]


@app.get("/api/summary", tags=["fields"])
def summary(
    session: SessionDep,
    since: Annotated[str | None, Query(description="Only fields that changed after this cursor")] = None,
) -> dict[str, Any]:
    """Everything the map needs, light enough for thousands of fields: outline, current
    alert, latest image and reading, detector. Pass the returned `cursor` as `since` next
    time to get only what changed (used for live updates)."""
    cursor = now_iso()
    statuses = {s.field_id: s for s in session.exec(select(FieldStatus)).all()}
    devices = {d.field_id: d for d in session.exec(select(Device)).all()}
    changed = [fid for fid, st in statuses.items() if since is None or st.updated_at > since]
    fields = session.exec(select(FarmField).where(col(FarmField.id).in_(changed)).order_by(FarmField.id)).all() if changed else []
    meta_as_of = max((json.loads(st.assessment_json)["as_of"] for st in statuses.values()), default=None)
    return {
        "as_of": meta_as_of,
        "cursor": cursor,
        "fields": [field_summary(f, statuses.get(f.id), devices.get(f.id)) for f in fields],
        "devices": [d.model_dump() for d in devices.values()] if since is None or changed else None,
    }


@app.get("/api/fields/{field_id}/detail", tags=["fields"])
def field_detail(field_id: str, session: SessionDep) -> dict[str, Any]:
    """One field's full data for its page: images, irrigation, daily soil moisture, the
    latest reading, the detector, the current alert and its alert history."""
    field = session.get(FarmField, field_id)
    if field is None:
        raise HTTPException(404, f"unknown field {field_id}")
    observations = session.exec(select(Observation).where(Observation.field_id == field_id).order_by(Observation.date)).all()
    irrigation = session.exec(select(Irrigation).where(Irrigation.field_id == field_id).order_by(Irrigation.date)).all()
    day = func.substr(Reading.timestamp, 1, 10)
    soil_daily = session.exec(
        select(day, func.avg(Reading.soil_moisture), func.min(Reading.source)).where(Reading.field_id == field_id).group_by(day).order_by(day)
    ).all()
    status = session.get(FieldStatus, field_id)
    events = session.exec(select(AlertEvent).where(AlertEvent.field_id == field_id).order_by(col(AlertEvent.date).desc())).all()
    device = session.exec(select(Device).where(Device.field_id == field_id)).first()
    return {
        **field_summary(field, status, device),
        "observations": [o.model_dump(exclude={"id"}) for o in observations],
        "irrigation": [i.model_dump(exclude={"id"}) for i in irrigation],
        "soil_daily": [{"date": d, "value": round(v, 2), "source": src} for d, v, src in soil_daily],
        "history": [event_dict(e) for e in events],
    }


@app.get("/api/reports", tags=["reports"])
def list_reports(session: SessionDep) -> list[dict[str, Any]]:
    reports = session.exec(select(Report).order_by(col(Report.created_at).desc())).all()
    return [{**r.model_dump(), "sync_state": "synced"} for r in reports]


# ---------------------------------------------------------------- write endpoints


@app.post("/api/reports", tags=["reports"], status_code=201)
async def create_report(
    session: SessionDep,
    report: Annotated[ReportIn, Form()],
    user: Annotated[User | None, Depends(optional_user)],
    photo: Annotated[UploadFile | None, File()] = None,
) -> dict[str, Any]:
    """Accepts a report as multipart/form-data (fields + optional photo).
    Sending the same id again returns the stored report instead of creating a duplicate."""
    existing = session.get(Report, report.id)
    if existing:
        return {**existing.model_dump(), "sync_state": "synced"}

    photo_row = None
    if photo is not None and photo.filename:
        if not (photo.content_type or "").startswith("image/"):
            raise HTTPException(422, "photo must be an image")
        content = await photo.read()
        if len(content) > MAX_PHOTO_BYTES:
            raise HTTPException(413, "photo is larger than 5 MB")
        photo_row = ReportPhoto(report_id=report.id, content_type=photo.content_type or "image/jpeg", data=content)
    photo_url = f"/api/photos/{report.id}" if photo_row else None

    row = Report(
        **report.model_dump(exclude={"created_at"}),
        created_at=iso_utc(report.created_at),
        photo=photo_url,
        status="reported",
        source="device",
        user_id=user.id if user else None,
    )
    session.add(row)
    session.flush()  # the report must exist before its photo
    if photo_row:
        session.add(photo_row)
    session.commit()
    session.refresh(row)
    return {**row.model_dump(), "sync_state": "synced"}


@app.get("/api/photos/{report_id}", tags=["reports"])
def report_photo(report_id: str, session: SessionDep) -> Response:
    photo = session.get(ReportPhoto, report_id)
    if photo is None:
        raise HTTPException(404, "no photo for this report")
    # A report's photo never changes, so phones and the offline cache may keep it.
    return Response(photo.data, media_type=photo.content_type, headers={"Cache-Control": "public, max-age=31536000, immutable"})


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
    if stored:
        refresh_fields(session, [device.field_id])

    total = session.exec(select(func.count()).select_from(Reading).where(Reading.device_id == device.id)).one()
    return {"stored": stored, "skipped": len(payload.readings) - stored, "irrigation_detected": irrigations, "device_total": total}


# ---------------------------------------------------------------- registering fields, irrigation, detectors

DEFAULT_REFILL_PCT = {"wheat": 20, "cotton": 22, "maize": 22, "vegetables": 24, "orchard": 20, "alfalfa": 22, "other": 22}
MAX_FIELD_HA = 2000


def _area_ha(ring: list[tuple[float, float]]) -> float:
    """Polygon area on a local flat projection (accurate enough for single fields)."""
    lat0 = math.radians(sum(p[1] for p in ring) / len(ring))
    pts = [(lon * 111_320 * math.cos(lat0), lat * 110_540) for lon, lat in ring]
    twice = sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]))
    return abs(twice) / 2 / 10_000


@app.post("/api/fields", tags=["fields"], status_code=201)
def register_field(payload: FieldIn, session: SessionDep, background: BackgroundTasks, user: Annotated[User, Depends(current_user)]) -> dict[str, Any]:
    """Registers a field drawn on the map (anywhere in Uzbekistan). Its Sentinel-2 history
    (from SATELLITE_START) is fetched right after, in the background; until then it is
    "Not assessed"."""
    ring = [tuple(p) for p in payload.boundary.coordinates[0]]
    if len(ring) > 1 and ring[0] == ring[-1]:
        ring = ring[:-1]  # GeoJSON repeats the first point; we store it closed below
    if not 3 <= len(ring) <= 200:
        raise HTTPException(422, "a field needs between 3 and 200 corner points")
    if not all(UZ_LON[0] <= lon <= UZ_LON[1] and UZ_LAT[0] <= lat <= UZ_LAT[1] for lon, lat in ring):
        raise HTTPException(422, "the field must be inside Uzbekistan")
    area = _area_ha(ring)
    if not 0.05 <= area <= MAX_FIELD_HA:
        raise HTTPException(422, f"field area {area:.2f} ha is outside 0.05–{MAX_FIELD_HA} ha")

    field = FarmField(
        id=f"UZ-{secrets.token_hex(3).upper()}",
        name=payload.name,
        crop=payload.crop,
        area_ha=round(area, 1),
        village=payload.village,
        refill_point_pct=payload.refill_point_pct or DEFAULT_REFILL_PCT[payload.crop],
        source="registered",
        owner_id=user.id,
        boundary_json=json.dumps({"type": "Polygon", "coordinates": [[list(p) for p in ring + [ring[0]]]]}),
    )
    session.add(field)
    session.commit()
    rebuild_history(session, [field.id])
    background.add_task(update_satellite, [field.id])
    return field_summary(field, session.get(FieldStatus, field.id), None)


@app.post("/api/irrigation", tags=["fields"], status_code=201)
def report_irrigation(payload: IrrigationIn, session: SessionDep, user: Annotated[User | None, Depends(optional_user)]) -> dict[str, Any]:
    """An irrigation reported by a farmer. Reporting the same field and date twice is
    harmless (the offline queue may retry). The field's alert is updated right away."""
    if session.get(FarmField, payload.field_id) is None:
        raise HTTPException(404, f"unknown field {payload.field_id}")
    day = payload.date.isoformat()
    if day > (datetime.now(UTC).date().isoformat()):
        raise HTTPException(422, "irrigation date is in the future")
    existing = session.exec(select(Irrigation).where(Irrigation.field_id == payload.field_id, Irrigation.date == day)).first()
    if existing is None:
        session.add(Irrigation(field_id=payload.field_id, date=day, source="farmer_report", reported_by=user.id if user else None))
        session.commit()
        refresh_fields(session, [payload.field_id])
    status = session.get(FieldStatus, payload.field_id)
    return {"field_id": payload.field_id, "date": day, "source": existing.source if existing else "farmer_report", "assessment": json.loads(status.assessment_json) if status else None}


@app.post("/api/devices", tags=["sensors"], status_code=201)
def register_device(payload: DeviceIn, session: SessionDep, x_admin_token: Annotated[str | None, Header()] = None) -> dict[str, Any]:
    """Links a newly installed detector to a field. Needs the X-Admin-Token header
    (ADMIN_TOKEN in .env); the endpoint is off while ADMIN_TOKEN is not set."""
    if not settings.admin_token:
        raise HTTPException(503, "device registration is disabled: set ADMIN_TOKEN in .env")
    if x_admin_token != settings.admin_token:
        raise HTTPException(401, "missing or wrong X-Admin-Token")
    if session.get(FarmField, payload.field_id) is None:
        raise HTTPException(404, f"unknown field {payload.field_id}")
    if session.get(Device, payload.id) is not None:
        raise HTTPException(409, f"device {payload.id} already exists")
    if session.exec(select(Device).where(Device.field_id == payload.field_id)).first() is not None:
        raise HTTPException(409, "this field already has a detector")
    device = Device(id=payload.id, field_id=payload.field_id, lat=payload.lat, lon=payload.lon, status="offline", last_seen="", firmware_version="", source="device")
    session.add(device)
    session.commit()
    session.refresh(device)
    result = device.model_dump()
    refresh_fields(session, [payload.field_id])
    return result


@app.post("/api/admin/satellite-update", tags=["admin"], status_code=202)
def trigger_satellite_update(background: BackgroundTasks, x_admin_token: Annotated[str | None, Header()] = None) -> dict[str, Any]:
    """Starts fetching new Sentinel-2 images for every field (in the background). Called by
    the scheduled GitHub Action (.github/workflows/satellite-update.yml), because free hosting
    puts the server to sleep and its own timer can't be relied on. Needs X-Admin-Token."""
    if not settings.admin_token:
        raise HTTPException(503, "disabled: set ADMIN_TOKEN")
    if x_admin_token != settings.admin_token:
        raise HTTPException(401, "missing or wrong X-Admin-Token")
    if not satellite.configured():
        return {"started": False, "reason": "CDSE_CLIENT_ID / CDSE_CLIENT_SECRET are not set"}
    background.add_task(update_satellite)
    return {"started": True}
