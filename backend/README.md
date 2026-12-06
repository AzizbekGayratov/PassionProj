# backend — agrimon-api

FastAPI + SQLite. On first start it creates `backend/agrimon.db` and fills it from `/data`
(the single source of truth). It serves the same data as the web app's file mode, accepts
community reports and device readings, and computes alerts.

## Run

From this `backend/` folder (first time only: create the virtual environment):

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

Start the API (auto-reloads when you edit code):

```powershell
.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```

- Interactive docs: http://localhost:8000/docs (try every endpoint from the browser)
- Web app against this API: `npm run dev:api` in `apps/web`

Other commands:

| Command | What it does |
|---|---|
| `.venv\Scripts\python -m pytest` | Tests: API, shared alert cases, TS↔Python golden file |
| `.venv\Scripts\python -m app.seed --reset` | Wipe the database and reseed from `/data` |
| `.venv\Scripts\python -m tests.golden` | Rewrite `data/demo/alert-golden.json` after changing the data or the rule |

## Files

| File | What it does |
|---|---|
| `app/main.py` | The endpoints |
| `app/models.py` | Database tables (mirror `docs/data-format.md`) |
| `app/schemas.py` | Validation of incoming reports and device readings |
| `app/alerts.py` | The alert rule, a line-by-line port of `apps/web/src/data/alerts.ts` |
| `app/satellite.py` | Real Sentinel-2 NDVI/NDMI per field from Copernicus (Statistical API, cloud-masked with the SCL layer); `python -m app.satellite` |
| `app/auth.py` | Password hashing (scrypt), session tokens (only their hash is stored), sign-in rate limit, "current user" checks |
| `app/accounts.py` | Account and profile endpoints |
| `app/monitoring.py` | Stores each field's current alert and its alert history, and recomputes only fields whose data changed (or all, once per new data day) |
| `app/seed.py` | Loads `/data` into an empty database |
| `app/config.py` | Paths and settings from the root `.env` |
| `app/db.py` | SQLite connection |

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Status and field count |
| GET | `/api/fields` | Fields as GeoJSON (same format as `data/fields.geojson`) |
| GET | `/api/observations?field_id=` | Satellite observations |
| GET | `/api/readings?field_id=&since=` | Ground-sensor readings (`since` = only newer than an ISO timestamp) |
| GET | `/api/irrigation?field_id=` | Irrigation events |
| GET | `/api/devices` | Detectors with status and last-seen time |
| GET | `/api/alerts` | Current assessment per field, with an English reason and recommendation |
| GET | `/api/reports` | Community reports, newest first |
| POST | `/api/reports` | New report as `multipart/form-data` (fields + optional `photo` ≤ 5 MB). Re-sending the same `id` returns the stored report, so offline sync can safely retry |
| POST | `/api/ingest` | Device readings (header `X-Ingest-Token`). Already-stored (device, timestamp) pairs are skipped, so a detector can re-send its buffer. Readings take the device's `source`; a soil-moisture jump ≥ 6 points is stored as an irrigation event |
| GET | `/api/summary?since=` | Everything the map needs per field (outline, current alert, latest image and reading, detector). With `since` = the returned `cursor`: only fields that changed (live updates) |
| GET | `/api/fields/{id}/detail` | One field's page: images, irrigation, daily soil moisture, alert history |
| GET | `/api/alerts/history?since=` | Alert level changes (last 60 days of data), newest first |
| POST | `/api/fields` | **Signed in only.** Register a field drawn on the map (anywhere in Uzbekistan, 0.05–2000 ha, ≤ 200 corners). Id `UZ-xxxxxx`; area computed on the server |
| POST | `/api/irrigation` | Irrigation reported by a farmer (`field_id`, `date`). Same field + day is stored once, so offline retries are safe. Updates the alert immediately |
| POST | `/api/admin/satellite-update` | Fetch new Sentinel-2 images for all fields in the background (header `X-Admin-Token`); called every 12 h by the GitHub Action |
| GET | `/api/photos/{report_id}` | A report's photo (stored in the database) |
| POST | `/api/devices` | Link a newly installed detector to a field. Header `X-Admin-Token` (= `ADMIN_TOKEN`); off while `ADMIN_TOKEN` is empty. Real detectors have `source: device`, so their readings count as real data |
| POST | `/api/auth/register` | Create an account (name, email, password ≥ 8, role: farmer / agronomist / water_user, village, phone, language). Returns a session token |
| POST | `/api/auth/login` | Sign in → token. 5 failed tries per email per 15 min, then 429 |
| POST | `/api/auth/logout` | End this session |
| GET / PATCH | `/api/me` | Read / update your profile (`Authorization: Bearer <token>`) |
| POST | `/api/me/password` | Change password; signs out your other devices |
| DELETE | `/api/me` | Delete your account (password required); your fields and reports stay, anonymously |
| GET | `/api/me/fields`, `/api/me/reports` | Your registered fields and your reports |

## Notes

- **One alert rule, two languages.** Both versions read `data/alert-settings.json`, both
  pass `data/demo/alert-cases.json`, and both reproduce `data/demo/alert-golden.json`
  (every field, every day of the last 60 days of the demo season) exactly.
- **Windows "DLL load failed while importing _util_cy".** Smart App Control can block
  SQLAlchemy's optional compiled speed-ups. `app/__init__.py` switches SQLAlchemy to its
  pure-Python mode, which behaves the same.
- Dates are stored as ISO text in UTC, exactly as in `/data` and the API.
