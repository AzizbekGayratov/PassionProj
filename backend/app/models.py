"""Database tables. They mirror docs/data-format.md; change both together.

Dates and timestamps are stored as ISO 8601 text (UTC), exactly as they appear in the
/data files and in the API, so there is no time-zone conversion anywhere in the backend.
"""

from sqlmodel import Field, SQLModel, UniqueConstraint


class FarmField(SQLModel, table=True):
    __tablename__ = "field"

    id: str = Field(primary_key=True)  # e.g. "SHA-003"
    name: str | None = None
    crop: str
    area_ha: float
    village: str
    refill_point_pct: float
    source: str
    boundary_json: str  # GeoJSON Polygon geometry, as text
    owner_id: str | None = Field(default=None, index=True)  # the user who registered it (None = demo/seed data)


class Observation(SQLModel, table=True):
    """One Sentinel-2 (or demo) image for one field."""

    __table_args__ = (UniqueConstraint("field_id", "date"),)

    id: int | None = Field(default=None, primary_key=True)
    field_id: str = Field(foreign_key="field.id", index=True)
    date: str  # YYYY-MM-DD
    ndvi: float
    ndmi: float
    cloud_pct: float
    source: str


class Reading(SQLModel, table=True):
    """One ground-sensor measurement. (device, timestamp) is unique, so a detector that
    re-sends its offline buffer does not create duplicates."""

    __table_args__ = (UniqueConstraint("device_id", "timestamp"),)

    id: int | None = Field(default=None, primary_key=True)
    device_id: str = Field(index=True)
    field_id: str = Field(foreign_key="field.id", index=True)
    timestamp: str  # ISO 8601 UTC, e.g. 2026-07-14T06:00:00Z
    soil_moisture: float
    soil_temp: float
    air_temp: float
    humidity: float
    battery_pct: float
    rssi: float
    source: str


class Irrigation(SQLModel, table=True):
    __table_args__ = (UniqueConstraint("field_id", "date"),)

    id: int | None = Field(default=None, primary_key=True)
    field_id: str = Field(foreign_key="field.id", index=True)
    date: str
    source: str
    reported_by: str | None = None  # user id, if a signed-in user reported it


class Device(SQLModel, table=True):
    id: str = Field(primary_key=True)  # e.g. "DET-02"
    field_id: str = Field(foreign_key="field.id")
    lat: float
    lon: float
    status: str  # online | offline | low_battery
    last_seen: str
    firmware_version: str
    source: str


class Report(SQLModel, table=True):
    id: str = Field(primary_key=True)  # created on the phone, so a re-sent report is not duplicated
    category: str
    title: str
    description: str
    lat: float
    lon: float
    urgency: str
    photo: str | None = None  # URL path, e.g. /api/photos/R-0009
    status: str
    created_at: str
    source: str
    user_id: str | None = Field(default=None, index=True)  # who sent it, if signed in


class FieldStatus(SQLModel, table=True):
    """The current alert of a field, stored so the map doesn't recompute every field on every
    request. Updated by app/monitoring.py whenever the field's data changes."""

    __tablename__ = "field_status"

    field_id: str = Field(primary_key=True, foreign_key="field.id")
    level: str
    assessment_json: str
    latest_clear_json: str  # latest cloud-free observation, or "null"
    latest_reading_json: str  # latest sensor reading, or "null"
    updated_at: str = Field(index=True)  # ISO time with milliseconds; lets the app ask "what changed since…"


class AlertEvent(SQLModel, table=True):
    """A change of a field's alert level, e.g. ok → inspect on 18 Sep."""

    __tablename__ = "alert_event"

    id: int | None = Field(default=None, primary_key=True)
    field_id: str = Field(foreign_key="field.id", index=True)
    date: str = Field(index=True)  # the data date the change happened on
    level: str
    previous: str
    assessment_json: str
    created_at: str = Field(index=True)


class Meta(SQLModel, table=True):
    """Small key/value store, e.g. the date the alerts were last computed for."""

    key: str = Field(primary_key=True)
    value: str


class User(SQLModel, table=True):
    """An account: a farmer, an agronomist or a water user. The password itself is never
    stored, only a salted scrypt hash of it (see app/auth.py)."""

    __tablename__ = "user"

    id: str = Field(primary_key=True)  # e.g. "U-3f9a1c2b"
    email: str = Field(unique=True, index=True)  # stored lower-case
    name: str
    role: str  # farmer | agronomist | water_user | admin
    village: str = ""
    phone: str = ""
    lang: str = "en"  # en | uz
    password_hash: str
    created_at: str


class UserSession(SQLModel, table=True):
    """A signed-in device. The app holds a random token; we store only its SHA-256 hash,
    so a leaked database doesn't leak working sessions."""

    __tablename__ = "user_session"

    token_hash: str = Field(primary_key=True)
    user_id: str = Field(foreign_key="user.id", index=True)
    created_at: str
    expires_at: str


class ReportPhoto(SQLModel, table=True):
    """A report's photo, stored in the database (phones shrink photos to ~100-300 kB first).
    Hosting platforms' free disks are wiped on restart; the database is kept."""

    __tablename__ = "report_photo"

    report_id: str = Field(primary_key=True, foreign_key="report.id")
    content_type: str
    data: bytes
