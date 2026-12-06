"""Request bodies, validated by Pydantic. Bad input is rejected with HTTP 422 and a clear
message before it reaches the database."""

import datetime as dt
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

Category = Literal["crop_issue", "water_stress", "blocked_canal", "equipment_malfunction", "other"]
Urgency = Literal["low", "medium", "high"]


class ReportIn(BaseModel):
    """A community report, sent by the web app (also when syncing an offline queue)."""

    # The id is made on the phone, so sending the same report twice is harmless.
    id: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    category: Category
    title: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=1000)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    urgency: Urgency
    created_at: datetime


class SensorReadingIn(BaseModel):
    timestamp: datetime
    soil_moisture: float = Field(ge=0, le=100, description="% volumetric water content")
    soil_temp: float = Field(ge=-40, le=85, description="°C")
    air_temp: float = Field(ge=-40, le=85, description="°C")
    humidity: float = Field(ge=0, le=100, description="% relative humidity")
    battery_pct: float = Field(ge=0, le=100)
    rssi: float = Field(ge=-140, le=0, description="dBm")


class IngestIn(BaseModel):
    """Payload from an ESP32 detector or the simulator (docs/data-format.md → Ingest payload).
    A live reading is a batch of one; a detector back online sends its whole buffer."""

    device_id: str = Field(min_length=1, max_length=32)
    firmware_version: str = Field(min_length=1, max_length=32)
    readings: list[SensorReadingIn] = Field(min_length=1, max_length=500)


Crop = Literal["wheat", "cotton", "maize", "vegetables", "orchard", "alfalfa", "other"]

# Uzbekistan's bounding box (with a small margin): fields outside it are refused.
UZ_LON = (55.9, 73.2)
UZ_LAT = (37.1, 45.6)


class PolygonIn(BaseModel):
    type: Literal["Polygon"]
    # GeoJSON order: [longitude, latitude]. One outer ring; holes are not supported.
    coordinates: list[list[tuple[float, float]]] = Field(min_length=1, max_length=1)


class FieldIn(BaseModel):
    """A field registered by a farmer or agronomist (drawn on the map)."""

    name: str = Field(min_length=1, max_length=80)
    crop: Crop
    village: str = Field(default="", max_length=80)
    boundary: PolygonIn
    # Soil moisture (% VWC) at which this soil needs irrigation. Default by crop if omitted.
    refill_point_pct: float | None = Field(default=None, ge=5, le=45)


class IrrigationIn(BaseModel):
    """An irrigation reported by a farmer (or water user association)."""

    field_id: str = Field(min_length=1, max_length=32)
    date: dt.date


class DeviceIn(BaseModel):
    """A real detector being installed on a field (admin only)."""

    id: str = Field(min_length=3, max_length=32, pattern=r"^[A-Za-z0-9_-]+$")
    field_id: str = Field(min_length=1, max_length=32)
    lat: float = Field(ge=UZ_LAT[0], le=UZ_LAT[1])
    lon: float = Field(ge=UZ_LON[0], le=UZ_LON[1])
