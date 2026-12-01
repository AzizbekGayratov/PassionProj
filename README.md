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

Then open http://localhost:5173.

## Screenshots

_Added in Phase 6._

## Renaming the project

Edit `name` and `shortName` in [`brand.config.json`](brand.config.json). The web app,
page title and (later) PWA manifest and API title all read from it. Prose in this README
and in `docs/` mentions the name too and needs a find-and-replace.

## License

Code: [MIT](LICENSE).
