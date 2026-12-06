# firmware/detector-node — ESP32 detector firmware

PlatformIO project (Arduino framework, C++). Hardware, wiring and tests:
[hardware/detector-node](../../hardware/detector-node/README.md).

## State machine

Each wake-up runs once through the states, then the ESP32 deep-sleeps for 10 minutes:

```mermaid
stateDiagram-v2
    [*] --> BOOT
    BOOT --> CALIBRATE: BOOT button pressed<br/>within 3 s of power-up
    BOOT --> MEASURE
    CALIBRATE --> MEASURE
    MEASURE --> STORE: values valid
    MEASURE --> ERROR_RECOVERY: sensor missing / out of range (after 1 retry)
    STORE --> UPLOAD: hourly, or 24 readings waiting
    STORE --> SLEEP
    UPLOAD --> SLEEP: all delivered
    UPLOAD --> ERROR_RECOVERY: no Wi-Fi / server / refused
    ERROR_RECOVERY --> SLEEP: readings stay in flash
    ERROR_RECOVERY --> [*]: 5 failures in a row → restart
    SLEEP --> BOOT: timer wake-up
```

| File | What it does |
|---|---|
| `src/main.cpp` | The state machine above |
| `src/sensors.cpp` | Soil moisture (capacitive, powered only while measuring), DS18B20, SHT31, battery %; calibration in flash |
| `src/buffer.cpp` | Offline buffer in flash (LittleFS, one JSON line per reading, max 2000, oldest dropped first) |
| `src/uploader.cpp` | Wi-Fi, clock (NTP), batches of 50 to `POST /api/ingest` |
| `include/logic.h` | Pure calculations: calibration formula, battery curve, validity check, timestamp format |
| `include/config.h` | Pins, intervals, limits |
| `include/secrets.example.h` | Template for Wi-Fi, API URL, token and device id |

## Same payload as the simulator

```json
{
  "device_id": "DET-02",
  "firmware_version": "0.1.0",
  "readings": [
    { "timestamp": "2026-10-01T06:00:00Z", "soil_moisture": 14.2, "soil_temp": 18.4,
      "air_temp": 24.1, "humidity": 41, "battery_pct": 87, "rssi": -71 }
  ]
}
```

`rssi` is the Wi-Fi signal of the last connection (readings are taken with Wi-Fi off).

## Build and flash

1. Install [VS Code + the PlatformIO extension](https://platformio.org/install/ide), or
   use the command line below.
2. Copy `include/secrets.example.h` to `include/secrets.h` and fill it in (git-ignored).
   `DEVICE_ID` must exist in the backend (`DET-01`…`DET-03` in the demo).
3. From this folder:

```powershell
..\.venv\Scripts\python -m platformio run                  # build
..\.venv\Scripts\python -m platformio run -t upload        # flash over USB
..\.venv\Scripts\python -m platformio device monitor       # serial log, 115200 baud
```

(`firmware/.venv` holds PlatformIO Core: `py -3.12 -m venv .venv` then
`.venv\Scripts\python -m pip install platformio`, from `firmware/`. On this PC Windows
blocks the generated `pio.exe`, so use `python -m platformio`.)

## Design notes (for judges)

- **No data loss.** Readings go to flash before any network use, so they survive deep
  sleep, Wi-Fi outages and an empty battery. The server ignores duplicates, so re-sending
  after a lost reply is safe.
- **Battery.** Wi-Fi is the most expensive part, so it measures every 10 min but connects
  about once an hour. Below 15% battery it measures 4× less often and only connects when
  the buffer is half full.
- **Correct timestamps without a real-time-clock chip.** The ESP32's clock keeps running
  in deep sleep. Before the first NTP sync, readings are stored as "seconds since power-up"
  and re-timed after the sync. After a power loss that can't be done, so those untimed
  readings are dropped and counted in the log.
- **Bad readings are never sent.** A missing sensor or an impossible value (same limits as
  the backend) triggers one retry, then ERROR_RECOVERY, instead of storing junk.
- **Self-healing.** A watchdog resets a stuck cycle (90 s), and 5 failed cycles in a row
  cause a clean restart.
- **HTTPS** works with the server's root certificate in `secrets.h`. Without one, the
  firmware refuses https rather than sending the token unverified. Plain http is meant
  for a local network only.

## Limits

- Soil calibration converts the sensor's raw value to % VWC with two points (dry and
  saturated field soil). It's approximate until checked against gravimetric samples
  (test plan 3.3).
- **Not yet compile-checked or run on real hardware.** The ESP32 toolchain download
  (~5–6 GB) was postponed until there is a detector to flash, so expect to fix a few
  compile errors on the first `platformio run`. After that, pin the exact platform and
  library versions in `platformio.ini`. Every test in the test plan is still open.
