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
| **Demo mode** | `VITE_API_URL` is empty | Files in `/data`, bundled into the app at build time |
| **API mode** | `VITE_API_URL` is set | The FastAPI backend, which was seeded from the same `/data` files |

The pages don't know which mode is active. They call one small data layer
(`apps/web/src/data/`), and that layer reads either the files or the API.

## The alert engine

The rule ([docs/data-format.md → Alert rule](data-format.md#alert-rule)) is written twice:
in TypeScript, so demo mode works with no backend, and in Python, for the API. To stop
the two from drifting apart, both run the same test cases from
`data/demo/alert-cases.json` and must return the same levels.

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
