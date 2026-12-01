# backend — agrimon-api (Phase 2)

FastAPI + SQLite. Seeds itself from `/data`, serves the same data as the web app's demo
mode, accepts community reports and device readings, and computes alerts.

Planned endpoints:

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/fields` | Field list with boundaries and current status |
| GET | `/api/fields/{id}/observations` | Satellite observations for a field |
| GET | `/api/fields/{id}/readings` | Ground-sensor readings for a field |
| GET | `/api/devices` | Detectors and their last-seen status |
| GET | `/api/alerts` | Current alerts with reason + recommendation |
| GET | `/api/reports` | Community reports |
| POST | `/api/reports` | Submit a report (used by the offline sync queue) |
| POST | `/api/ingest` | Device reading from an ESP32 or the simulator |

Interactive docs at `/docs` once running. Requires Python 3.11+.
