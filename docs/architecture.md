# Architecture

## Overview

```mermaid
flowchart LR
    S2["Sentinel-2 imagery"] --> GEE["Google Earth Engine scripts<br/>(analysis/earth-engine)"]
    GEE -->|CSV export| DATA[("data/<br/>fields.geojson<br/>timeseries/*.csv<br/>demo/*.json")]

    ESP["ESP32 detector<br/>(firmware/)"] -->|"POST /api/ingest"| API
    SIM["Simulator<br/>(tools/simulator)"] -->|"same JSON payload"| API

    DATA -->|seed on start| API["FastAPI + SQLite<br/>(backend/)<br/>alert engine"]
    DATA -->|"demo mode<br/>(no VITE_API_URL)"| WEB
    API -->|"REST JSON<br/>(VITE_API_URL set)"| WEB["Web app / PWA<br/>(apps/web)<br/>alert engine"]
    WEB -->|"POST /api/reports<br/>queued in IndexedDB when offline"| API
```

## Two ways to run the web app

| Mode | When | Data comes from |
|---|---|---|
| **File mode** (`npm run dev`) | `VITE_API_URL` is empty | Files in `/data`, bundled into the app at build time |
| **API mode** (`npm run dev:api`) | `VITE_API_URL` is set | The FastAPI backend, which seeded its SQLite database from the same `/data` files |

The pages don't know which mode is active. They call one small data layer
(`apps/web/src/data/source.ts`), and that layer reads either the files
(`demoSource.ts`) or the API (`apiSource.ts`). The API returns the same formats as the
files, so both paths share the parsing code.

"Demo data" labels depend on the data itself (`source: "demo"`), not on the mode: the API
serves the demo data too, and it stays labelled.

## The alert engine

The rule ([docs/data-format.md → Alert rule](data-format.md#alert-rule)) is written twice:
in TypeScript (`apps/web/src/data/alerts.ts`), so file mode works with no backend, and in
Python (`backend/app/alerts.py`), for the API. In API mode the app shows the backend's
result. To stop the two from drifting apart:

1. Both read their settings from `data/alert-settings.json`.
2. Both pass the hand-made cases in `data/demo/alert-cases.json`.
3. Both reproduce `data/demo/alert-golden.json`: the Python results for every field on
   every day of the last 60 days of the demo season (366 assessments), compared exactly,
   evidence included. Python's extra-precise `sum()` and its "banker's" `round()` were
   replaced by plain summation and JavaScript-style rounding to get there.

## Offline (Phase 3)

- A service worker caches the app shell and the data files, so the app opens without a
  network connection.
- New community reports are written to IndexedDB **before** any network request and show
  a "Pending sync" badge. They are sent when the app opens, when the browser fires
  `online`, and on a timer, then marked "Synced".
- Satellite map tiles are only available offline if they were already loaded. The field
  shapes and data still show.

## Live sensors (Phase 4)

The simulator (and later the ESP32) posts readings to `/api/ingest`. The web app polls
the API every few seconds in API mode, so the map and the field page update live.
