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
| `npm run preview` | Serve the built app (needed to test the PWA / offline mode) |
| `npm run lint` | ESLint |
| `npm test` | Alert-rule tests (shared test cases + the demo data story) |

## Demo data

The time series in `data/` are generated (deterministically) by a script. Re-run it after
changing the generator, then run `npm test` in `apps/web`:

```powershell
node tools/demo-data/generate.mjs
```

## Backend (Phase 2)

_To be added._

## Simulator (Phase 4)

_To be added._

## Firmware (Phase 5)

_To be added._
