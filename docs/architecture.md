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

## Built to grow: summaries and details

The map, home page and alert feed only need a **summary** per field: outline, current
alert, latest image and reading, detector. A field's full history is loaded as a
**detail** only when its page opens.

- **API mode:** the backend stores each field's current alert and its alert history
  (`backend/app/monitoring.py`) and recomputes a field only when its data changes (a
  reading, an irrigation report, a new image), or all fields once per new data day.
  Live updates ask `GET /api/summary?since=<cursor>` for *changed* fields only.
- **File mode:** the same summaries and details are computed in the browser from the
  bundled files.

**Real-world inputs** come through the API: farmers report irrigation
(`POST /api/irrigation`, also queued offline on the phone), fields are registered by drawing
them on the map (`POST /api/fields`, anywhere in Uzbekistan), and installed detectors are
linked to fields (`POST /api/devices`, admin token). A real detector's readings are real
data; the honesty rule below keeps demo readings out of alerts on fields with real
satellite data.

**Weather** (daily rain and crop water demand, ET₀) comes from Open-Meteo straight from the
browser: free, no account, works on Netlify too. It is modelled on a ~10 km grid and
labelled so.

### Accounts

Farmers, agronomists and water users can create an account (`backend/app/auth.py`,
`accounts.py`; web: Sign in, Sign up and Profile pages).

- **Passwords** are hashed with scrypt and a random salt per user, using only the Python
  standard library. A sign-in for an unknown email does the same work as a wrong password,
  so it doesn't reveal which emails have accounts. Failed sign-ins are rate-limited.
- **Sessions** are random tokens. The phone keeps the token, and the server stores only its
  SHA-256 hash, with a 30-day expiry. The token is sent as a Bearer header, which works
  when the web app (Netlify) and the API are on different domains.
- **What needs an account:** registering a field (it gets an owner). Community reports and
  irrigation reports still work without one (offline farmers), and are linked to the user
  when signed in.
- **Profile:** name, role, village, phone, app language (the app switches to it), password
  change (signs out other devices), my fields, my reports, delete account (the data stays,
  anonymised, so monitoring history isn't lost).

### Next: national coverage

The plan for all of Uzbekistan (not built yet):

1. **National map layer:** NDVI and "NDMI vs. normal" image tiles for all cropland (ESA
   WorldCover mask), rendered by the satellite provider (Copernicus Data Space or Google
   Earth Engine). No per-field computing on our side.
2. **Any field on demand:** draw or click a field anywhere. The backend fetches its
   Sentinel-2 history (also 2023–2025, for a same-time-of-year baseline), caches it and runs
   the alert rule.
3. **Registered fields:** a scheduled job adds each new Sentinel-2 image for them. Full
   alerts with farmer irrigation reports and real detectors.

The method was validated on Kashkadarya (the paper). Elsewhere it runs unvalidated, and the
app should say so.

## The alert engine

The rule ([docs/data-format.md → Alert rule](data-format.md#alert-rule)) is written twice:
in TypeScript (`apps/web/src/data/alerts.ts`), so file mode works with no backend, and in
Python (`backend/app/alerts.py`), for the API. In API mode the app shows the backend's
result. To stop the two from drifting apart:

0. **Honesty rule:** on a field with real satellite data, demo sensor readings and demo
   irrigation dates are ignored, so an alert never mixes real and invented data (shared
   test cases 10, 11 and 13). Outside the growing season (`GROWING_SEASON_MONTHS`,
   March–October) no alerts are given at all (case 12).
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

## Live sensors

```mermaid
flowchart LR
    SIM["Simulator / ESP32<br/>one reading per device"] -->|"POST /api/ingest<br/>(batch, token)"| API["Backend<br/>stores reading (source = device's source)<br/>soil jump ≥ 6 % → irrigation event"]
    WEB["Web app (API mode)<br/>every 5 s while visible"] -->|"GET readings?since=newest,<br/>devices, irrigation, alerts"| API
    API --> WEB
```

- The web app only asks for readings newer than the newest it has, plus the small lists
  (devices, irrigation, alerts), then recomputes the pages (~40 ms). It doesn't poll while
  the tab is hidden or the phone is offline. A **Live** chip shows while readings arrive.
- Polling every 5 s is simpler than WebSockets and plenty for sensors that report every
  few minutes. Switching later wouldn't change the rest of the app.
- **Demo clock:** the simulator continues each device from its last stored reading, one
  demo hour per tick, so live data carries on from the demo season (30 Sep 2026) instead
  of jumping to today's date.
- **Irrigation from the sensor:** a soil-moisture rise of 6 percentage points or more
  between two readings is stored as an irrigation event (`source: sensor_inferred`).
  That's how a field can drop from *Inspection recommended* to *Watch* live, with no
  farmer input.
