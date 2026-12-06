"""Keeps every field's alert up to date, and remembers when it changed.

Recomputing all fields on every request is fine for 6 fields but not for thousands. So the
current alert of each field is stored (FieldStatus), together with the latest cloud-free
image and sensor reading the map needs, and only recomputed when that field's data
changes. When the data's "today" moves forward (a new day of readings or images), every
field is recomputed once, because "days since irrigation" and image age change for all.
"""

import json
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlmodel import Session, col, delete, func, select

from .alerts import SETTINGS, assess_field
from .models import AlertEvent, FarmField, FieldStatus, Irrigation, Meta, Observation, Reading

HISTORY_DAYS = 60


def now_iso() -> str:
    """Current time with milliseconds; used as the "what changed since" cursor."""
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def data_as_of(session: Session) -> str:
    """The data's "today": the latest date that has an image or a reading."""
    latest_obs = session.exec(select(func.max(Observation.date))).one()
    latest_reading = session.exec(select(func.max(Reading.timestamp))).one()
    dates = [d[:10] for d in (latest_obs, latest_reading) if d]
    return max(dates) if dates else datetime.now(UTC).date().isoformat()


def _field_data(session: Session, field_id: str) -> tuple[list[dict], list[dict], list[dict]]:
    observations = [o.model_dump() for o in session.exec(select(Observation).where(Observation.field_id == field_id).order_by(Observation.date))]
    readings = [r.model_dump() for r in session.exec(select(Reading).where(Reading.field_id == field_id).order_by(Reading.timestamp))]
    irrigation = [i.model_dump() for i in session.exec(select(Irrigation).where(Irrigation.field_id == field_id))]
    return observations, readings, irrigation


def _store_status(session: Session, field: FarmField, assessment: dict, observations: list[dict], readings: list[dict], as_of: str) -> None:
    clear = [o for o in observations if o["cloud_pct"] <= SETTINGS["MAX_CLOUD_PCT"] and o["date"] <= as_of]
    past_readings = [r for r in readings if r["timestamp"][:10] <= as_of]
    status = session.get(FieldStatus, field.id) or FieldStatus(field_id=field.id, level="", assessment_json="", latest_clear_json="", latest_reading_json="", updated_at="")
    previous = status.level
    status.level = assessment["level"]
    status.assessment_json = json.dumps(assessment)
    status.latest_clear_json = json.dumps({k: v for k, v in clear[-1].items() if k != "id"} if clear else None)
    status.latest_reading_json = json.dumps({k: v for k, v in past_readings[-1].items() if k != "id"} if past_readings else None)
    status.updated_at = now_iso()
    session.add(status)
    if previous and previous != assessment["level"]:
        session.add(
            AlertEvent(
                field_id=field.id, date=as_of, level=assessment["level"], previous=previous, assessment_json=json.dumps(assessment), created_at=now_iso()
            )
        )


def refresh_fields(session: Session, field_ids: list[str] | None = None) -> str:
    """Recomputes the given fields (all if None, or if the data's date moved). Returns as_of."""
    as_of = data_as_of(session)
    meta = session.get(Meta, "alerts_as_of")
    if meta is None or meta.value != as_of:
        field_ids = None  # a new day: every field's alert can change
        meta = meta or Meta(key="alerts_as_of", value=as_of)
        meta.value = as_of
        session.add(meta)

    query = select(FarmField)
    if field_ids is not None:
        query = query.where(col(FarmField.id).in_(field_ids))
    for field in session.exec(query).all():
        observations, readings, irrigation = _field_data(session, field.id)
        assessment = assess_field(field.model_dump(), observations, readings, irrigation, as_of)
        _store_status(session, field, assessment, observations, readings, as_of)
    session.commit()
    return as_of


def rebuild_history(session: Session, field_ids: list[str] | None = None) -> None:
    """Replays the alert rule for every day of the last HISTORY_DAYS to rebuild the stored
    alert changes (used after seeding and when a field is registered)."""
    as_of = data_as_of(session)
    query = select(FarmField)
    if field_ids is not None:
        query = query.where(col(FarmField.id).in_(field_ids))
    for field in session.exec(query).all():
        session.exec(delete(AlertEvent).where(AlertEvent.field_id == field.id))
        observations, readings, irrigation = _field_data(session, field.id)
        previous = None
        for i in range(HISTORY_DAYS, -1, -1):
            day = (date.fromisoformat(as_of) - timedelta(days=i)).isoformat()
            a = assess_field(field.model_dump(), observations, readings, irrigation, day)
            if previous is not None and a["level"] != previous:
                session.add(AlertEvent(field_id=field.id, date=day, level=a["level"], previous=previous, assessment_json=json.dumps(a), created_at=now_iso()))
            previous = a["level"]
        assessment = assess_field(field.model_dump(), observations, readings, irrigation, as_of)
        status = session.get(FieldStatus, field.id)
        if status:
            status.level = ""  # don't record the rebuild itself as a change
            session.add(status)
        _store_status(session, field, assessment, observations, readings, as_of)
    if field_ids is None:  # only a full rebuild may move the stored date; otherwise refresh_fields does it for all
        meta = session.get(Meta, "alerts_as_of") or Meta(key="alerts_as_of", value=as_of)
        meta.value = as_of
        session.add(meta)
    session.commit()


def field_summary(field: FarmField, status: FieldStatus | None, device: Any) -> dict[str, Any]:
    """What the map needs for one field: outline, alert, latest image and reading, detector."""
    return {
        "type": "Feature",
        "properties": field.model_dump(exclude={"boundary_json"}),
        "geometry": json.loads(field.boundary_json),
        "assessment": json.loads(status.assessment_json) if status else None,
        "latest_clear": json.loads(status.latest_clear_json) if status else None,
        "latest_reading": json.loads(status.latest_reading_json) if status else None,
        "device": device.model_dump() if device else None,
        "updated_at": status.updated_at if status else None,
    }


def event_dict(e: AlertEvent) -> dict[str, Any]:
    return {"field_id": e.field_id, "date": e.date, "level": e.level, "previous": e.previous, "assessment": json.loads(e.assessment_json), "created_at": e.created_at}
