# Data formats

All data lives in `/data`. The web app (demo mode) and the backend both read these files.
This document is the contract: if a file follows it, the app can show it.

General rules:

- Timestamps are ISO 8601 in **UTC** (`2026-07-14T06:00:00Z`). Dates are `YYYY-MM-DD`.
  The app shows them in Tashkent time (UTC+5).
- Coordinates in GeoJSON are `[longitude, latitude]` (GeoJSON order). Elsewhere we use
  separate `lat` / `lon` fields.
- Every record has a `source`. Anything that is not real measured data has
  `source: "demo"` and is labelled **Demo data** in the UI.
- Text the UI shows (categories, statuses, crops) is stored as a **key**
  (`blocked_canal`), never as English text. The translations file turns keys into
  English or Uzbek.

---

## Field — `data/fields.geojson`

A GeoJSON `FeatureCollection`. One `Feature` per field, geometry type `Polygon`.

| Property | Type | Example | Notes |
|---|---|---|---|
| `id` | string | `"SHA-001"` | `SHA-` + 3 digits |
| `name` | string | `"Field 1"` | Display name (proper names are not translated) |
| `crop` | key | `"cotton"` | `cotton`, `wheat`, `maize`, `vegetables`, `orchard`, `alfalfa`, `other` |
| `area_ha` | number | `14.2` | Hectares |
| `village` | string | `"Qutchi"` | Nearest village or mahalla |
| `refill_point_pct` | number | `22` | Soil moisture (% VWC) at which this field's soil normally needs irrigation. It depends on the soil, so it is set per field. |
| `source` | string | `"demo"` | `"demo"` or `"survey"` |

The centroid is **not stored**. It is computed from the polygon when needed.

---

## Satellite observation — `data/timeseries/observations.csv`

One row per field per Sentinel-2 image.

```csv
field_id,date,ndvi,ndmi,cloud_pct,source
SHA-001,2026-06-02,0.61,0.24,3,demo
```

| Column | Type | Range | Notes |
|---|---|---|---|
| `field_id` | string | | Matches a field `id` |
| `date` | date | | Image acquisition date |
| `ndvi` | number | −1…1 | Field mean of (B8 − B4) / (B8 + B4) |
| `ndmi` | number | −1…1 | Field mean of (B8 − B11) / (B8 + B11) |
| `cloud_pct` | number | 0…100 | Cloud/shadow cover over the field |
| `source` | string | | `"Sentinel-2"` or `"demo"` |

---

## Ground reading — `data/timeseries/readings.csv`

One row per sensor measurement.

```csv
device_id,field_id,timestamp,soil_moisture,soil_temp,air_temp,humidity,battery_pct,rssi,source
DET-01,SHA-001,2026-07-14T06:00:00Z,18.4,24.1,31.2,38,87,-71,demo
```

| Column | Unit | Notes |
|---|---|---|
| `soil_moisture` | % volumetric water content | |
| `soil_temp`, `air_temp` | °C | |
| `humidity` | % relative humidity | |
| `battery_pct` | % | |
| `rssi` | dBm | Signal strength |

---

## Irrigation event — `data/timeseries/irrigation.csv`

Not in the original data model. It was added because both the alert rule and the charts
need irrigation dates.

```csv
field_id,date,source
SHA-001,2026-06-20,demo
```

`source`: `farmer_report`, `sensor_inferred` (soil moisture jump), or `demo`.

The backend adds `sensor_inferred` events itself: a soil-moisture rise of 6 percentage
points or more between two readings of the same detector counts as an irrigation on that
(UTC) date.

---

## Device — `data/demo/detectors.json`

```json
[
  {
    "id": "DET-01",
    "field_id": "SHA-001",
    "lat": 39.05,
    "lon": 66.83,
    "status": "online",
    "last_seen": "2026-09-28T06:00:00Z",
    "firmware_version": "0.1.0",
    "source": "demo"
  }
]
```

`status`: `online`, `offline`, `low_battery`.

---

## Community report — `data/demo/reports.json`

```json
[
  {
    "id": "R-0001",
    "category": "blocked_canal",
    "title": "Canal blocked near the bridge",
    "description": "Silt and reeds are stopping water.",
    "lat": 39.06,
    "lon": 66.82,
    "urgency": "medium",
    "photo": null,
    "status": "under_review",
    "created_at": "2026-07-10T09:30:00Z",
    "sync_state": "synced",
    "source": "demo"
  }
]
```

| Field | Values |
|---|---|
| `category` | `crop_issue`, `water_stress`, `blocked_canal`, `equipment_malfunction`, `other` |
| `urgency` | `low`, `medium`, `high` |
| `status` | `reported`, `under_review`, `field_verified`, `resolved` |
| `sync_state` | `synced`, `pending`, `failed` (only meaningful on the phone that created it) |
| `photo` | URL/path, or `null` |

---

## Ingest payload — `POST /api/ingest`

Sent by the ESP32 firmware and the simulator. **Both must send exactly this.**
A batch format lets a detector that was offline upload its buffered readings in one
request. A live reading is a batch of one.

Header: `X-Ingest-Token: <INGEST_TOKEN from .env>`

```json
{
  "device_id": "DET-01",
  "firmware_version": "0.1.0",
  "readings": [
    {
      "timestamp": "2026-07-14T06:00:00Z",
      "soil_moisture": 18.4,
      "soil_temp": 24.1,
      "air_temp": 31.2,
      "humidity": 38,
      "battery_pct": 87,
      "rssi": -71
    }
  ]
}
```

The server looks up `field_id` from the device registry. The detector does not need to
know which field it is in. Each stored reading gets the `source` of its device, so
readings from a demo detector (including the simulator) stay labelled demo data.

The response says what happened, so a detector can clear its buffer:

```json
{ "stored": 1, "skipped": 0, "irrigation_detected": ["2026-10-01"], "device_total": 857 }
```

---

## Alert rule

Each field is compared with **its own recent history**. There is no universal threshold
such as "NDVI < 0.3". All numbers below are settings, stored in
[`data/alert-settings.json`](../data/alert-settings.json) and read by both the web app and
the backend. They are per-deployment settings that
should be tuned to local data. They are not scientific constants.

| Setting | Default | Meaning |
|---|---|---|
| `MAX_CLOUD_PCT` | 20 | Ignore images cloudier than this |
| `BASELINE_DAYS` | 45 | Window for the field's own baseline |
| `MIN_BASELINE_OBS` | 4 | Clear images needed in that window |
| `MIN_STD` | 0.03 | Floor for the baseline's standard deviation, roughly the image-to-image noise of a field-mean NDMI, so a tiny wobble on a very flat baseline isn't magnified into an alert |
| `Z_THRESHOLD` | −1.5 | NDMI z-score that counts as an unusual drop |
| `SOIL_DAYS` | 3 | Days of sensor data averaged for "current" soil moisture |
| `IRRIGATION_WINDOW_DAYS` | 14 | "Recent irrigation" means within this many days (furrow irrigation here is typically every 8–14 days) |
| `STALE_DAYS` | 15 | Older than this, the latest clear image is too old to judge |
| `GROWING_SEASON_MONTHS` | 3–10 | Alerts only in these months; Nov–Feb fields are bare, dormant or snow-covered |

**Steps for one field on date D:**

1. Take the field's observations with `cloud_pct ≤ MAX_CLOUD_PCT`.
2. **Latest** = the most recent of these. If it is older than `STALE_DAYS`, the level is
   `no_data`.
3. **Baseline** = the clear observations in the `BASELINE_DAYS` before *latest*. If there
   are fewer than `MIN_BASELINE_OBS`, the level is `no_data`.
4. `z = (latest.ndmi − mean(baseline)) / max(std(baseline), MIN_STD)`, and
   `% drop = (mean − latest.ndmi) / |mean|`.
5. **Satellite anomaly** = `z ≤ Z_THRESHOLD`.
6. **Soil low** = mean soil moisture over the last `SOIL_DAYS` is below the field's
   `refill_point_pct`. This is unknown if the field has no detector.
7. **Irrigated recently** = an irrigation event within `IRRIGATION_WINDOW_DAYS`.

**Level:**

| Level | Condition | Shown as |
|---|---|---|
| `inspect` | satellite anomaly **and** soil low **and not** irrigated recently | Inspection recommended |
| `watch` | satellite anomaly, but no sensor, soil not low, or irrigated recently; **or** soil low and not irrigated, without a satellite anomaly | Watch |
| `ok` | none of the above | No anomaly |
| `no_data` | outside `GROWING_SEASON_MONTHS`, or step 2 or 3 failed | Not assessed |

**Alert record** (produced by the engine, not stored in `/data`):

```json
{
  "field_id": "SHA-004",
  "created_at": "2026-08-12T00:00:00Z",
  "level": "inspect",
  "evidence": {
    "ndmi_latest": 0.11,
    "ndmi_baseline_mean": 0.22,
    "ndmi_z": -2.4,
    "ndmi_pct_drop": 50,
    "image_date": "2026-08-10",
    "cloud_pct": 4,
    "soil_moisture": 16.8,
    "refill_point_pct": 22,
    "days_since_irrigation": 19
  },
  "reason": "NDMI is 50% below this field's last 45 days, soil moisture is 16.8% (refill point 22%), and there has been no irrigation for 19 days.",
  "recommendation": "Inspection recommended: check the field and the irrigation schedule."
}
```

The web app builds `reason` and `recommendation` from `evidence` in the current
language. The English `reason` string is only there for API users.

### Known limitation

NDMI naturally falls after its seasonal peak, which comes before the NDVI peak. A short
rolling baseline can therefore read normal late-season decline as an anomaly. Requiring
the soil-moisture and irrigation checks reduces false alerts. A better baseline would
compare against the same time of year in 2023–2025, using the existing GEE analysis.

### Status display

Status is never shown by colour alone: it always has colour, an icon and a text label.

| Level | Colour | Icon |
|---|---|---|
| `ok` | green `#3DDC84` | check |
| `watch` | yellow `#F4C430` | eye |
| `inspect` | orange `#E8590C` | warning triangle |
| `no_data` | grey | cloud |

Red `#D64545` is reserved for **high-urgency community reports**.

---

## Test cases — `data/demo/alert-cases.json`

Small hand-made inputs with the expected `level`. The TypeScript and Python versions of
the alert rule must both pass them.

Run them with `npm test` in `apps/web` (Phase 2 adds the same check for the backend).

---

## Demo data generator — `tools/demo-data/generate.mjs`

All demo files in `data/` except `demo/detectors.json`, `demo/reports.json` and
`demo/alert-cases.json` are written by this script:

```powershell
node tools/demo-data/generate.mjs
```

It is deterministic (same output every run). It simulates, per field and per day, soil
moisture (irrigation, spring rain, faster drying in summer), a water-stress build-up when
soil is below the refill point, and crop-specific NDVI/NDMI curves with NDMI running about
12 days ahead of NDVI. Every 5 days it writes a "Sentinel-2" observation with a cloud
percentage. The story it produces (checked by `npm test`):

| Field | Crop | Sensor | 30 Sep 2026 |
|---|---|---|---|
| SHA-001 | Wheat (harvested in June) | — | No anomaly |
| SHA-002 | Cotton | DET-01 | No anomaly |
| SHA-003 | Maize, no irrigation after 3 Sep (blocked canal reported 10 Sep) | DET-02 | **Inspection recommended** |
| SHA-004 | Cotton | — | No anomaly |
| SHA-005 | Vegetables, no irrigation after 7 Sep | — | **Watch** (no sensor to confirm) |
| SHA-006 | Orchard | DET-03 (low battery) | No anomaly |

To use real data, replace `fields.geojson` with your field boundaries and
`timeseries/observations.csv` with your Earth Engine export (`source` = `Sentinel-2`).
