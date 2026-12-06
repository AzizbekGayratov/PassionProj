# Test plan

Tick each step and note the values. Serial logs: `pio device monitor` (115200 baud).

## 1. Bench (USB power)

| # | Test | Pass when |
|---|---|---|
| 1.1 | Flash the firmware with `secrets.h` filled in | Log shows `[boot] power-up … device DET-0x` |
| 1.2 | Soil sensor in air, then in a glass of water | Raw value clearly drops in water (≥ 1000 counts lower) |
| 1.3 | DS18B20 in hand, then in cold water | Temperature rises, then falls within ~1 min |
| 1.4 | SHT31: breathe on it | Humidity rises clearly, then recovers |
| 1.5 | Unplug the SHT31, wait for a wake-up | `[error] sensor reading out of range or missing`, 5 LED blinks, no reading stored |
| 1.6 | Backend running, detector registered | `[upload] HTTP 200 {"stored":…}`; the web app shows the new reading and **Live** |
| 1.7 | Wrong `INGEST_TOKEN` | `server refused: check INGEST_TOKEN…`; readings stay buffered |

## 2. Offline buffering

| # | Test | Pass when |
|---|---|---|
| 2.1 | Stop the backend for 3–4 wake-ups | `[store] N reading(s) waiting` keeps growing; LED error blinks |
| 2.2 | Start the backend again | Next upload sends all of them in one batch; the web app fills the gap |
| 2.3 | Upload the same batch twice (reset the board right after an upload) | The backend reports them as `skipped`; no duplicates in the charts |
| 2.4 | Power up with Wi-Fi off, measure 2–3 times, then enable Wi-Fi | `clock set; earlier readings re-timed`; timestamps in the app are correct |
| 2.5 | Pull the battery while readings are buffered, reconnect | Readings still there (flash). Untimed ones from before the power loss are removed and counted in the log |

## 3. Calibration

| # | Test | Pass when |
|---|---|---|
| 3.1 | Press BOOT within 3 s after power-up; follow the log with dry, then saturated **field soil** | `[calibrate] saved`, 3 slow blinks |
| 3.2 | Reboot | No "not calibrated" warning; readings use the new values |
| 3.3 | Gravimetric check: take a soil sample next to the sensor, weigh, oven-dry at 105 °C for 24 h, weigh again | Sensor % VWC within ±3–5 points of the lab value (adjust `SOIL_DRY_VWC` / `SOIL_WET_VWC` if not) |

## 4. Power

| # | Test | Pass when |
|---|---|---|
| 4.1 | Multimeter in series with the battery during deep sleep | DevKitC ≈ 8–12 mA (expected); a low-power board < 0.1 mA |
| 4.2 | Run 48 h on battery + panel outdoors | Battery % is stable or rising in the daytime; no missed hours in the app |
| 4.3 | Discharge below 15% (or lower `LOW_BATTERY_PCT` to test) | Wake-ups every 40 min instead of 10; Wi-Fi only when the buffer is half full |

## 5. Field (1–2 weeks)

| # | Test | Pass when |
|---|---|---|
| 5.1 | Compare with the farmer's irrigation dates | Every irrigation shows as a jump; the backend records `sensor_inferred` irrigation |
| 5.2 | Box inspection after rain / irrigation | No water or condensation inside |
| 5.3 | Compare soil moisture with a second sensor or gravimetric samples | Same trend; offset within calibration error |
| 5.4 | Compare with satellite NDMI for the field | Soil drying ahead of NDMI drops is visible. That's the paper's "validation with ground sensors" |
