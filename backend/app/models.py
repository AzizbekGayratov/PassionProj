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
    photo: str | None = None  # URL path, e.g. /uploads/R-0009.jpg
    status: str
    created_at: str
    source: str
