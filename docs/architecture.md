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

## Offline-first

```mermaid
sequenceDiagram
    participant U as Farmer
    participant App as Web app
    participant IDB as IndexedDB (phone)
    participant API as Backend
    U->>App: Save report (maybe offline)
    App->>IDB: store report + shrunk photo (sync_state = pending)
    App-->>U: shows "Pending sync"
    loop on app open, back online, app in front, every 15 s while pending
        App->>API: POST /api/reports (same id every time)
        alt stored
            API-->>App: 201 + stored report
            App->>IDB: mark synced, drop photo blob
        else refused (4xx)
            App->>IDB: mark failed + reason (no more retries)
        else no connection / 5xx
            App->>App: keep pending, try later
        end
    end
```

**The app itself** (`vite-plugin-pwa`, config in `apps/web/vite.config.ts`):

- The service worker stores the app shell on install: HTML, JS (which in file mode
  includes the demo data), CSS and icons. The app opens with no network at all, on any
  page URL.
- API reads use *network first*: fresh data when online, the last copy when offline.
- Recently viewed satellite tiles, report photos and the font are cached as you use them.
  There is no bulk tile download (Esri's terms don't allow it), so an area you never
  looked at stays blank offline. The field shapes and all data still show.
- New versions install themselves (`registerType: 'autoUpdate'`).
- The service worker only runs in a build (`npm run build` + `npm run preview`), and only
  on `localhost` or HTTPS.

**Reports** (`src/data/outbox.ts`, `src/data/sync.ts`):

- A new report is written to IndexedDB **before** any network request, so closing the
  page or losing signal can't lose it. The photo is shrunk first (≤ 1280 px JPEG).
- Sync is safe to repeat: the phone creates the report id, and the backend keeps one
  copy per id.
- The app asks the browser for persistent storage, so the phone doesn't clear it when
  low on space.
- iPhones have no Background Sync, so sending happens while the app is open. That is
  also why the app retries on open and when it is brought to the front.
- Once the server's list contains a sent report, the phone's copy is deleted.
- File mode has no server, so reports stay on the phone (still saved, still listed).

## Live sensors (Phase 4)

The simulator (and later the ESP32) posts readings to `/api/ingest`. The web app polls
the API every few seconds in API mode, so the map and the field page update live.
