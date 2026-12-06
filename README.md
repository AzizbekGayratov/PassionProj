# QashqaSat

> Working name. The name used by the app lives only in [`brand.config.json`](brand.config.json).

A satellite + ground-sensor platform that helps farmers around Shahrisabz (Kashkadarya,
Uzbekistan) find fields with **possible agricultural water stress** early, so they can be
inspected before the damage is done.

It builds on a published study of Sentinel-2 NDMI / NDVI / NDWI over Kashkadarya cropland
(2023–2025), which found that NDMI consistently peaks before NDVI. This MVP carries out
that study's future work: anomaly-based detection per field, crop-specific views, and
validation with ground sensors.

- Paper: _link to be added_
- Hackathon: _to be added_

## How it works

1. **Satellite:** Sentinel-2 NDVI (vegetation) and NDMI (moisture) per field, processed
   in Google Earth Engine.
2. **Ground sensors:** low-cost ESP32 detectors measure soil moisture, soil and air
   temperature, and humidity.
3. **Alert rule:** each field is compared with **its own recent baseline**, not a
   universal threshold. An alert needs all of: an NDMI drop vs. baseline on a clear-sky
   image, low soil moisture, and no recent irrigation. Alerts say
   "Inspection recommended", never a diagnosis.
4. **App:** a map dashboard, field details with charts and the plain-language reason for
   each alert, and community reports that work offline. English and Uzbek.

See [docs/architecture.md](docs/architecture.md) for the diagram.

## Data honesty

- Anything that is not real measurement data is labelled **Demo data** in the app.
- No invented research results are shown.
- Satellite indices are affected by clouds, snow, planting and harvest; the app shows
  these limitations next to the charts.

## Repository layout

| Folder | What it is |
|---|---|
| `apps/web/` | React + Vite + TypeScript web app (desktop + mobile PWA) — `agrimon-web` |
| `backend/` | FastAPI + SQLite API — `agrimon-api` (Phase 2) |
| `data/` | Single source of truth: fields, time series, demo files |
| `analysis/earth-engine/` | Google Earth Engine scripts |
| `tools/simulator/` | Fake ESP32 detector that sends readings (Phase 4) |
| `firmware/detector-node/` | ESP32 firmware (Phase 5) |
| `hardware/detector-node/` | BOM, wiring, pin map (Phase 5) |
| `docs/` | Architecture, setup, data formats |

## Run it

Full instructions: [docs/setup.md](docs/setup.md).

```powershell
cd apps/web
npm install
npm run dev
```

Then open http://localhost:5173. With no backend configured, the app runs entirely on the
demo files in `data/`. `npm test` checks the alert rule.

With the backend (Python 3.11+; first-time setup in [backend/README.md](backend/README.md)):

```powershell
cd backend
.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```

```powershell
cd apps/web
npm run dev:api
```

API docs: http://localhost:8000/docs.

Putting it online (Netlify + Render + Neon, all free): [docs/deploy.md](docs/deploy.md).

## What's in the app

| Page | What it shows |
|---|---|
| Home | What the project does, season summary, how an alert is decided |
| Map | Satellite map with 6 fields coloured by alert status, NDVI or NDMI change; sensors; reports; filters; fields-by-status donut; selected-field card. Phones get a map/list switch and a layers sheet |
| Field | Status, metrics, the alert reason in plain language with the three checks, NDMI / soil moisture / NDVI charts with irrigation dates, sensor health, recent alert changes, limitations |
| Reports | Community reports with filters and a map, plus a "New report" form (map click or GPS, photo, urgency) |
| About | Mission, how it works, research basis, roadmap, data honesty, team |

Every page works in English and Uzbek (EN / UZ toggle in the top bar).

**Works offline and installs like an app.** Reports are saved on the phone first and sent
automatically when the connection is back ("Pending sync" → sent). The app opens without a
network and can be installed to the home screen. How to test it:
[docs/setup.md](docs/setup.md#installable-app-and-offline-mode).
The paper link is set in [`apps/web/src/config.ts`](apps/web/src/config.ts).

## Screenshots

_Added in Phase 6._

## Renaming the project

Edit `name` and `shortName` in [`brand.config.json`](brand.config.json). The web app,
page title and (later) PWA manifest and API title all read from it. Prose in this README
and in `docs/` mentions the name too and needs a find-and-replace.

## License

Code: [MIT](LICENSE).
