"""Fake ESP32 detectors: sends live DEMO readings to the backend.

    python tools/simulator/simulate.py                 # run until Ctrl+C (or q)
    python tools/simulator/simulate.py --irrigate DET-02
    python tools/simulator/simulate.py --once          # one tick, then stop

While it runs, press 1 / 2 / 3 to irrigate the field of DET-01 / DET-02 / DET-03.

Demo clock: the demo season's data ends on 30 Sep 2026, so the simulator does not use
today's date. Each detector continues from its own last reading in the database, one
demo hour per tick (default: a tick every 5 s). Real timestamps would leave the satellite
data months behind and every field would show "No recent clear image".

It sends exactly the payload the ESP32 firmware sends (docs/data-format.md → Ingest
payload). Readings it cannot deliver are kept and sent with the next batch, just as
the firmware buffers readings while offline. Only the Python standard library is used.
"""

import argparse
import json
import math
import os
import random
import sys
import time
import urllib.error
import urllib.request
from datetime import UTC, datetime, timedelta
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
FIRMWARE_VERSION = "0.1.0-sim"
WILTING = 10.0  # % soil moisture the soil dries towards
FULL = 34.0  # % right after irrigation
TASHKENT = timedelta(hours=5)


# ------------------------------------------------------------------ helpers


def read_token() -> str:
    """INGEST_TOKEN from the environment or the root .env (same default as the backend)."""
    if "INGEST_TOKEN" in os.environ:
        return os.environ["INGEST_TOKEN"]
    env = REPO_ROOT / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if line.strip().startswith("INGEST_TOKEN="):
                return line.split("=", 1)[1].strip()
    return "change-me"


def http_json(url: str, body: dict | None = None, token: str | None = None):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["X-Ingest-Token"] = token
    request = urllib.request.Request(url, data=data, headers=headers, method="POST" if body is not None else "GET")
    with urllib.request.urlopen(request, timeout=5) as response:
        return json.loads(response.read())


def parse_ts(iso: str) -> datetime:
    return datetime.fromisoformat(iso.replace("Z", "+00:00"))


def iso(dt: datetime) -> str:
    return dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


# ------------------------------------------------------------------ one detector


class Detector:
    """Continues one device's readings from where the database left off."""

    def __init__(self, device: dict, last: dict):
        self.id = device["id"]
        self.field_id = device["field_id"]
        self.clock = parse_ts(last["timestamp"])
        self.soil = float(last["soil_moisture"])
        self.battery = float(last["battery_pct"])
        self.buffer: list[dict] = []  # readings not delivered yet
        self.irrigate_next = False

    def next_reading(self, step: timedelta) -> dict:
        self.clock += step
        local_hour = (self.clock + TASHKENT).hour + (self.clock + TASHKENT).minute / 60
        day = math.sin((local_hour - 9) / 24 * 2 * math.pi)  # -1 at night … +1 mid-afternoon
        hours = step.total_seconds() / 3600

        if self.irrigate_next:
            self.soil = FULL - random.random()
            self.irrigate_next = False
        else:
            # Early autumn: about 5% of plant-available water per day, faster in daytime.
            rate = 0.05 / 24 * hours * (1 + 0.8 * day)
            self.soil = WILTING + (self.soil - WILTING) * math.exp(-rate)

        if self.id == "DET-03":
            self.battery = max(5.0, self.battery - 0.05 * hours)  # the demo's weak battery
        else:
            self.battery = min(98.0, max(60.0, self.battery + 0.3 * day * hours))  # solar charging

        return {
            "timestamp": iso(self.clock),
            "soil_moisture": round(self.soil + random.uniform(-0.15, 0.15), 1),
            "soil_temp": round(16 + 2.5 * day + random.uniform(-0.3, 0.3), 1),
            "air_temp": round(18 + 7 * day + random.uniform(-0.6, 0.6), 1),
            "humidity": round(min(95, max(15, 55 - 15 * day + random.uniform(-3, 3)))),
            "battery_pct": round(self.battery),
            "rssi": round(-72 + random.uniform(-6, 6)),
        }


def load_detectors(api: str) -> list[Detector]:
    detectors = []
    for device in http_json(f"{api}/api/devices"):
        if device["source"] != "demo" or not device["last_seen"]:
            continue  # only the demo detectors are simulated; real ones send their own data
        since = iso(parse_ts(device["last_seen"]) - timedelta(seconds=1))
        readings = http_json(f"{api}/api/readings?field_id={device['field_id']}&since={since}")
        mine = [r for r in readings if r["device_id"] == device["id"]]
        if mine:
            detectors.append(Detector(device, mine[-1]))
        else:
            print(f"  {device['id']}: no readings yet, skipped")
    return detectors


# ------------------------------------------------------------------ keyboard (1/2/3, q)


def read_key() -> str | None:
    """A key pressed since the last tick, without waiting. Windows: any key. Others: key + Enter.
    Without a real terminal (e.g. started in the background) there is no keyboard to read."""
    if not sys.stdin.isatty():
        return None
    if os.name == "nt":
        import msvcrt

        return msvcrt.getwch() if msvcrt.kbhit() else None
    import select

    ready, _, _ = select.select([sys.stdin], [], [], 0)
    return sys.stdin.readline().strip()[:1] if ready else None


# ------------------------------------------------------------------ main loop


def tick(api: str, token: str, detectors: list[Detector], step: timedelta) -> None:
    for d in detectors:
        irrigating = d.irrigate_next
        d.buffer.append(d.next_reading(step))
        payload = {"device_id": d.id, "firmware_version": FIRMWARE_VERSION, "readings": d.buffer[-500:]}
        last = d.buffer[-1]
        local = (parse_ts(last["timestamp"]) + TASHKENT).strftime("%d %b %H:%M")
        try:
            result = http_json(f"{api}/api/ingest", payload, token)
            note = f"sent {result['stored']}" + (f" (+{len(d.buffer) - 1} buffered)" if len(d.buffer) > 1 else "")
            if result.get("irrigation_detected"):
                note += "  -> irrigation detected"
            d.buffer.clear()
        except urllib.error.HTTPError as e:
            note = f"refused: HTTP {e.code} {e.read().decode()[:120]}"
            d.buffer.clear()  # the server rejects it; resending won't help
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            note = f"backend unreachable, {len(d.buffer)} reading(s) buffered"
        flag = "  [irrigated]" if irrigating else ""
        print(f"{local} (Tashkent) {d.id} {d.field_id}  soil {last['soil_moisture']:>5}%  battery {last['battery_pct']:>3}%  {note}{flag}")


def main() -> None:
    # Windows consoles may use a non-UTF-8 code page; never crash on an unprintable character.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")
    parser = argparse.ArgumentParser(description="Send live demo readings like ESP32 detectors.")
    # 127.0.0.1, not "localhost": on Windows "localhost" tries IPv6 first and each request
    # then waits ~2 s before falling back to the IPv4 address uvicorn listens on.
    parser.add_argument("--api", default=os.environ.get("API_URL", "http://127.0.0.1:8000"))
    parser.add_argument("--interval", type=float, default=5.0, help="real seconds between ticks (default 5)")
    parser.add_argument("--step-minutes", type=float, default=60.0, help="demo minutes per tick (default 60)")
    parser.add_argument("--irrigate", action="append", default=[], metavar="DEVICE", help="irrigate this device's field on the first tick")
    parser.add_argument("--once", action="store_true", help="send one tick and stop")
    args = parser.parse_args()

    api = args.api.rstrip("/")
    token = read_token()
    step = timedelta(minutes=args.step_minutes)
    try:
        detectors = load_detectors(api)
    except (urllib.error.URLError, ConnectionError) as e:
        sys.exit(f"Cannot reach the backend at {api} ({e}). Start it first (see docs/setup.md).")
    if not detectors:
        sys.exit("No devices with readings found.")

    for d in detectors:
        d.irrigate_next = d.id in args.irrigate
    print(f"Simulating {', '.join(d.id for d in detectors)} -> {api}  (1 tick = {args.step_minutes:g} demo minutes, every {args.interval:g} s)")
    print("Keys: 1/2/3 = irrigate the field of DET-01/02/03, q = quit.  Readings are labelled demo data.\n")

    while True:
        tick(api, token, detectors, step)
        if args.once:
            return
        deadline = time.monotonic() + args.interval
        while time.monotonic() < deadline:
            key = read_key()
            if key == "q":
                return
            if key in ("1", "2", "3") and int(key) <= len(detectors):
                detectors[int(key) - 1].irrigate_next = True
                print(f"  -> {detectors[int(key) - 1].id}: irrigating on the next tick")
            time.sleep(0.1)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
