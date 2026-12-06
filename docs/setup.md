# Setup

## Prerequisites

| Tool | Version | Needed for |
|---|---|---|
| Node.js | 20 or newer | Web app |
| Git | any recent | Version control |
| Python | 3.11 or newer | Backend and simulator (Phase 2 onward) |

**Windows + Python:** install from https://www.python.org/downloads/ and tick
**"Add python.exe to PATH"**. If `python` opens the Microsoft Store instead, turn off the
`python.exe` alias under *Settings → Apps → Advanced app settings → App execution aliases*.

## Configuration

```powershell
Copy-Item .env.example .env
```

One `.env` at the repo root is shared by the web app and the backend. With
`VITE_API_URL` empty, the web app runs on the demo files in `/data` and needs no backend.

## Web app

```powershell
cd apps/web
npm install
npm run dev
```

Open http://localhost:5173. Other commands:

| Command | What it does |
|---|---|
| `npm run build` | Type-check and build to `apps/web/dist` |
| `npm run build:api` | Same, but the built app reads from the backend |
| `npm run preview` | Serve the built app on port 4173 (needed to test install / offline mode) |
| `npm run lint` | ESLint |
| `npm test` | Alert-rule tests (shared cases, demo data story, identical to the Python rule) |

## Demo data

The time series in `data/` are generated (deterministically) by a script. Re-run it after
changing the generator, then run `npm test` in `apps/web`:

```powershell
node tools/demo-data/generate.mjs
```

## Backend

First time only, from the `backend/` folder:

```powershell
cd backend
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

Start it (from `backend/`):

```powershell
.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```

The first start creates `backend/agrimon.db` from `/data`. Open http://localhost:8000/docs
to try every endpoint. Tests: `.venv\Scripts\python -m pytest`. Fresh database:
`.venv\Scripts\python -m app.seed --reset`. More in [backend/README.md](../backend/README.md).

## Web app + backend together

Two terminals:

1. Backend as above (port 8000).
2. Web app in API mode:

```powershell
cd apps/web
npm run dev:api
```

`dev:api` reads `.env.api` (just `VITE_API_URL=http://localhost:8000`). The footer says
which data source is active. New reports are sent to the backend and lose their
"Pending sync" badge once stored.

| Mode | Command | Data from | Alerts computed by |
|---|---|---|---|
| File mode | `npm run dev` | `/data`, bundled into the app | the web app (TypeScript) |
| API mode | `npm run dev:api` | the backend | the backend (Python) |

Both modes use the same alert rule; `npm test` and `pytest` prove they give identical
results.

## Installable app and offline mode

The service worker (offline support, "Install app") only runs in a production build,
served from `localhost` or HTTPS. With the backend running:

```powershell
cd apps/web
npm run build:api
npm run preview
```

Open http://localhost:4173 (use `npm run build` instead of `build:api` for file mode).

**Test offline:**

1. Open the app once while online, then reload once, so the data is cached too.
2. In Chrome DevTools → *Network*, tick **Offline** (or stop both servers).
3. Reload: the app still opens on any page, with the last data.
4. Create a report: it shows **Pending sync** and the top bar shows **1 to send**.
5. Close the tab and open it again: the report is still there.
6. Untick *Offline* (or start the backend again): within ~15 s it is sent and the badge
   disappears.

**Install:** in Chrome/Edge an **Install app** button appears in the top bar. On Android
use it or the browser menu. On iPhone use Share → *Add to Home Screen*.

**On a real phone:** the service worker needs HTTPS (or `localhost`). Plain
`http://192.168.x.x` from your PC will load the app, but without offline mode or install.
Use Chrome's USB port forwarding (`chrome://inspect` → *Port forwarding*, so the phone
sees `localhost`), or put the built app on an HTTPS host.

## Real satellite data (Sentinel-2)

1. Create a free account at [dataspace.copernicus.eu](https://dataspace.copernicus.eu).
2. In the [Sentinel Hub dashboard](https://shapps.dataspace.copernicus.eu/dashboard/) →
   *User settings* → *OAuth clients* → *Create*; copy the client id and secret.
3. Put them in the root `.env` (never commit it):

```
CDSE_CLIENT_ID=…
CDSE_CLIENT_SECRET=…
```

4. From `backend/`:

```powershell
.venv\Scripts\python -m app.satellite --check     # test the login
.venv\Scripts\python -m app.satellite             # fetch new images for every field
```

The first run fetches each field's history from `SATELLITE_START` (default 2023-01-01):
about 300 images per field, ~10 s per field. After that only new images are fetched. The
running backend also does this by itself every `SATELLITE_UPDATE_HOURS` (default 12) and
right after a field is registered. When a field gets real images its demo images are
removed, and demo sensor readings / demo irrigation no longer count for its alerts.

`python -m app.seed --reset` goes back to the demo data; run the satellite command again
afterwards.

## Deploy the web app to Netlify

`netlify.toml` at the repo root has everything Netlify needs: it builds `apps/web` with
`npm ci && npm run build`, serves `dist`, sends every path to the app (so `/field/SHA-003`
works on reload) and keeps the service worker uncached. Netlify gives the site HTTPS,
which phones need for offline mode and "Install app".

1. On [app.netlify.com](https://app.netlify.com): *Add new site → Import an existing project
   → GitHub* → choose this repository. The settings are read from `netlify.toml`.
2. Deploy. Without further settings the site runs in **file mode** (the bundled demo
   data, no server needed).
3. **API mode:** the Python backend can't run on Netlify. Host it elsewhere (e.g. Render
   or Railway, both with a free tier: start command
   `uvicorn app.main:app --host 0.0.0.0 --port $PORT` in `backend/`, and a persistent disk
   for the SQLite file). Then on Netlify set *Site configuration → Environment variables →
   `VITE_API_URL` = `https://your-backend…`* and redeploy. On the backend, add the Netlify
   address to `CORS_ORIGINS`.

## Troubleshooting (Windows)

- **"An Application Control policy has blocked this file … rollup.win32-x64-msvc.node"**
  during `npm run build`: Smart App Control blocks Rollup's native binary (used by the
  service-worker builder). `apps/web/package.json` therefore overrides `rollup` with
  `@rollup/wasm-node`, the official WebAssembly build with the same API. If you see it
  anyway, delete `apps/web/node_modules` and run `npm install` again.
- **"DLL load failed while importing _util_cy"** in the backend: same cause, handled in
  `backend/app/__init__.py` (SQLAlchemy runs in pure-Python mode).
- **`npm ci` fails with EPERM on a `.node` file:** a running dev server has it open. Stop
  `npm run dev` first.

## Live sensor simulator

With the backend running (port 8000) and the web app in API mode (`npm run dev:api`),
start the fake detectors in a third terminal, from the repo root:

```powershell
python tools/simulator/simulate.py
```

New readings arrive every 5 s (one demo hour each), and the web app shows **Live** and
updates the map and field pages without reloading. Press **2** to irrigate Field 3 and
watch its alert change from *Inspection recommended* to *Watch*. Options and details:
[tools/simulator/README.md](../tools/simulator/README.md). Reset to the clean demo
season: `backend\.venv\Scripts\python -m app.seed --reset`.

## Firmware (ESP32 detector)

Not needed for the demo: the simulator above stands in for the detectors. When you have
the hardware, see [firmware/detector-node/README.md](../firmware/detector-node/README.md)
(build and flash) and [hardware/detector-node](../hardware/detector-node/README.md)
(parts, wiring, tests). The firmware has not been compiled yet. The first build downloads
the ESP32 toolchain (~5–6 GB).

## App icons

The official logo is `apps/web/public/images/logo.jpg`. Every other size (the
transparent mark used in the app, app icons, maskable Android icon, iPhone icon, favicon) is
made from it:

```powershell
pip install pillow
python tools/icons/make_icons.py
```

Re-run it after replacing `logo.jpg`. Pillow is only needed for this one-off step, not by
the app.
