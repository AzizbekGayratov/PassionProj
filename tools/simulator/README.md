# tools/simulator — fake ESP32 detectors

`simulate.py` behaves like the three demo detectors (DET-01, DET-02, DET-03). Every few
seconds it sends each one's next reading to `POST /api/ingest`, using exactly the JSON
payload the ESP32 firmware sends (`docs/data-format.md` → *Ingest payload*). It only
uses the Python standard library, so it runs with any Python 3.11+, no virtual
environment needed.

## Run

Start the backend first, then from the repo root:

```powershell
python tools/simulator/simulate.py
```

While it runs, press **1 / 2 / 3** to irrigate the field of DET-01 / DET-02 / DET-03 on
the next tick, and **q** to quit. (On macOS/Linux, type the key and press Enter.)

| Option | Default | Meaning |
|---|---|---|
| `--interval` | `5` | Real seconds between ticks |
| `--step-minutes` | `60` | Demo minutes each tick moves the clock forward |
| `--irrigate DET-02` | — | Irrigate that device's field on the first tick (repeatable) |
| `--once` | — | Send one tick and stop |
| `--api` | `http://127.0.0.1:8000` | Backend URL (or set `API_URL`) |

The ingest token comes from `INGEST_TOKEN` in the environment or the root `.env`
(default `change-me`, the same as the backend's default).

## How it works

- **Demo clock.** The demo season ends on 30 Sep 2026. Each detector continues from its
  own last reading in the database, one demo hour per tick. It doesn't use today's date,
  because the satellite data would then be months old and every field would show
  "No recent clear image". After about 15 demo days (≈ 30 min at the defaults) the last
  satellite image does become too old; reset with
  `backend\.venv\Scripts\python -m app.seed --reset`.
- **Values.** Soil slowly dries towards ~10% (faster in the daytime). Temperatures and
  humidity follow a day/night cycle. DET-03's battery keeps running down (it is the
  "low battery" detector); the others charge in the daytime.
- **Irrigation.** Soil moisture jumps to ~33%. The backend notices the jump and records
  an irrigation event (`source: sensor_inferred`), which the alert rule uses.
- **Offline buffering.** If the backend can't be reached, readings are kept and sent
  together in the next batch, like the firmware does.
- **Labelled as demo.** Readings take the `source` of the device that sent them. The
  three detectors are demo devices, so the app keeps showing "Demo data".

## Demo moment

1. Open Field 3 in the web app (`npm run dev:api`): **Inspection recommended**, with soil
   moisture below the refill point. The top bar shows **Live** while readings arrive.
2. Press **2** in the simulator window.
3. Within ~5 s Field 3 changes to **Watch**: the field was just irrigated, so the
   satellite drop may have another cause. A new line appears under *Recent alert
   changes*.
