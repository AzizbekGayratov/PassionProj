"""Real Sentinel-2 data for every field, from the Copernicus Data Space Ecosystem (CDSE).

    python -m app.satellite                 # update all fields (only new images)
    python -m app.satellite --field SHA-003 # one field
    python -m app.satellite --check         # only test the CDSE login

How it works: for each field we ask CDSE's Statistical API for the field's average NDVI
and NDMI on every Sentinel-2 image (Level-2A, atmospherically corrected), using the
field outline. CDSE computes the averages on its side, so nothing big is downloaded and
no image-processing library is needed: just HTTP and JSON.

Clouds: the Scene Classification layer (SCL) marks every pixel as clear, cloud, cloud
shadow, cirrus or snow. The averages use clear pixels only, and the cloud percentage of
the field is stored with each image, so the alert rule can ignore cloudy images (> 20%).

When a field gets real images, its demo images are deleted: one field never mixes real
and invented satellite data. Needs CDSE_CLIENT_ID / CDSE_CLIENT_SECRET in the root .env
(OAuth client from https://shapps.dataspace.copernicus.eu/dashboard/ → User settings).
"""

import argparse
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlmodel import Session, delete, func, select

from .config import get_settings
from .models import FarmField, Observation

TOKEN_URL = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
STATISTICS_URL = "https://sh.dataspace.copernicus.eu/api/v1/statistics"
SOURCE = "Sentinel-2"
RESOLUTION_DEG = 0.0001  # ~10 m, Sentinel-2's native resolution for the red and near-infrared bands

# Runs on CDSE for every pixel of the field. SCL classes 3 = cloud shadow, 8/9 = cloud,
# 10 = cirrus, 11 = snow. "weighted" holds index × clear and the clear flag itself, so
# mean(index × clear) / mean(clear) = the average over clear pixels only.
EVALSCRIPT = """//VERSION=3
function setup() {
  return {
    input: [{ bands: ["B04", "B08", "B11", "SCL", "dataMask"] }],
    output: [
      { id: "weighted", bands: 3, sampleType: "FLOAT32" },
      { id: "all", bands: 2, sampleType: "FLOAT32" },
      { id: "dataMask", bands: 1 }
    ]
  };
}
function evaluatePixel(s) {
  const clear = [3, 8, 9, 10, 11].includes(s.SCL) ? 0 : 1;
  const ndvi = (s.B08 - s.B04) / (s.B08 + s.B04);
  const ndmi = (s.B08 - s.B11) / (s.B08 + s.B11);
  return { weighted: [ndvi * clear, ndmi * clear, clear], all: [ndvi, ndmi], dataMask: [s.dataMask] };
}"""


class SatelliteError(Exception):
    pass


# ---------------------------------------------------------------- CDSE access

_token: dict[str, Any] = {"value": None, "expires": 0.0}


def configured() -> bool:
    s = get_settings()
    return bool(s.cdse_client_id and s.cdse_client_secret)


def _get_token() -> str:
    """OAuth "client credentials" login; the token is reused until shortly before it expires."""
    if _token["value"] and time.time() < _token["expires"] - 60:
        return _token["value"]
    s = get_settings()
    if not configured():
        raise SatelliteError("CDSE_CLIENT_ID / CDSE_CLIENT_SECRET are not set in .env")
    body = urllib.parse.urlencode({"grant_type": "client_credentials", "client_id": s.cdse_client_id, "client_secret": s.cdse_client_secret}).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(TOKEN_URL, data=body, method="POST"), timeout=30) as r:
            answer = json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise SatelliteError(f"CDSE login failed (HTTP {e.code}): check the client id and secret") from e
    _token.update(value=answer["access_token"], expires=time.time() + answer["expires_in"])
    return _token["value"]


def _statistics(geometry: dict, start: date, end: date) -> dict:
    body = {
        "input": {
            "bounds": {"geometry": geometry, "properties": {"crs": "http://www.opengis.net/def/crs/OGC/1.3/CRS84"}},
            "data": [{"type": "sentinel-2-l2a"}],
        },
        "aggregation": {
            "timeRange": {"from": f"{start.isoformat()}T00:00:00Z", "to": f"{end.isoformat()}T23:59:59Z"},
            "aggregationInterval": {"of": "P1D"},  # one result per day that has an image
            "evalscript": EVALSCRIPT,
            "resx": RESOLUTION_DEG,
            "resy": RESOLUTION_DEG,
        },
        "calculations": {"default": {}},
    }
    request = urllib.request.Request(
        STATISTICS_URL,
        data=json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {_get_token()}", "Content-Type": "application/json"},
        method="POST",
    )
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=120) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code == 429 or e.code >= 500:  # rate limit or server hiccup: wait and retry
                time.sleep(5 * (attempt + 1))
                continue
            raise SatelliteError(f"CDSE statistics failed (HTTP {e.code}): {e.read().decode()[:300]}") from e
    raise SatelliteError("CDSE statistics: too many retries")


# ---------------------------------------------------------------- parsing (pure, unit-tested)


def _mean(output: dict, band: str) -> float | None:
    value = output["bands"][band]["stats"].get("mean")
    return None if value is None or value != value else float(value)  # value != value catches NaN


def parse_statistics(stats: dict) -> list[dict[str, Any]]:
    """CDSE statistics → [{date, ndvi, ndmi, cloud_pct}], one per image date."""
    images = []
    for item in stats.get("data", []):
        outputs = item.get("outputs", {})
        if "weighted" not in outputs or "all" not in outputs:
            continue  # an interval CDSE couldn't process
        weighted, everything = outputs["weighted"], outputs["all"]
        clear_share = _mean(weighted, "B2")
        if clear_share is None:
            continue  # no data at all over the field
        if clear_share > 0:
            ndvi = _mean(weighted, "B0") / clear_share  # average over clear pixels only
            ndmi = _mean(weighted, "B1") / clear_share
        else:
            ndvi, ndmi = _mean(everything, "B0"), _mean(everything, "B1")  # fully cloudy: kept, but ignored by alerts
        if ndvi is None or ndmi is None:
            continue
        images.append(
            {
                "date": item["interval"]["from"][:10],
                "ndvi": round(ndvi, 3),
                "ndmi": round(ndmi, 3),
                "cloud_pct": round((1 - clear_share) * 100),
            }
        )
    return images


# ---------------------------------------------------------------- updating fields


def fetch_history(geometry: dict, start: date, end: date) -> list[dict[str, Any]]:
    """All images between start and end, asked one year at a time (keeps each request small)."""
    images: list[dict[str, Any]] = []
    chunk_start = start
    while chunk_start <= end:
        chunk_end = min(end, date(chunk_start.year, 12, 31))
        images += parse_statistics(_statistics(geometry, chunk_start, chunk_end))
        chunk_start = chunk_end + timedelta(days=1)
    return images


def update_field(session: Session, field: FarmField) -> int:
    """Adds the field's new Sentinel-2 images. Returns how many were added."""
    from .monitoring import rebuild_history  # imported here to avoid a circular import

    last = session.exec(select(func.max(Observation.date)).where(Observation.field_id == field.id, Observation.source == SOURCE)).one()
    start = date.fromisoformat(last) + timedelta(days=1) if last else date.fromisoformat(get_settings().satellite_start)
    end = datetime.now(UTC).date()
    if start > end:
        return 0
    images = fetch_history(json.loads(field.boundary_json), start, end)
    if images:
        # Real data replaces demo data on this field (never mixed).
        session.exec(delete(Observation).where(Observation.field_id == field.id, Observation.source != SOURCE))
        known = set(session.exec(select(Observation.date).where(Observation.field_id == field.id)).all())
        for image in images:
            if image["date"] not in known:
                session.add(Observation(field_id=field.id, source=SOURCE, **image))
        session.commit()
        rebuild_history(session, [field.id])
    return len(images)


def update_fields(session: Session, field_ids: list[str] | None = None, log=print) -> dict[str, int]:
    """Updates the given fields (all if None). One failing field doesn't stop the others."""
    query = select(FarmField).order_by(FarmField.id)
    fields = [f for f in session.exec(query).all() if field_ids is None or f.id in field_ids]
    added: dict[str, int] = {}
    for field in fields:
        try:
            added[field.id] = update_field(session, field)
            log(f"[satellite] {field.id}: {added[field.id]} new image(s)")
        except SatelliteError as e:
            session.rollback()
            log(f"[satellite] {field.id}: {e}")
    if any(added.values()):
        from .monitoring import refresh_fields

        refresh_fields(session)  # new images can move the data's date: every field's alert may change
    return added


if __name__ == "__main__":
    from .db import init_db

    parser = argparse.ArgumentParser(description="Fetch real Sentinel-2 NDVI/NDMI for the fields from CDSE.")
    parser.add_argument("--field", action="append", help="only this field id (repeatable)")
    parser.add_argument("--check", action="store_true", help="only test the CDSE login")
    args = parser.parse_args()
    if args.check:
        _get_token()
        print("CDSE login OK")
    else:
        engine = init_db(get_settings().database_path)
        with Session(engine) as s:
            result = update_fields(s, args.field)
        print(f"Done: {sum(result.values())} new image(s) for {len(result)} field(s).")
