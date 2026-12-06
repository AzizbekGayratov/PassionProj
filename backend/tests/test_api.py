"""The HTTP API, using a temporary database seeded from /data."""

from datetime import UTC, datetime

TOKEN = {"X-Ingest-Token": "test-token"}


def report_form(**overrides):
    form = {
        "id": "T-report-1",
        "category": "blocked_canal",
        "title": "Test canal",
        "description": "Silt",
        "lat": "39.033",
        "lon": "66.89",
        "urgency": "high",
        "created_at": "2026-09-30T08:00:00Z",
    }
    return {**form, **overrides}


def test_health_and_seeded_data(client):
    health = client.get("/api/health").json()
    assert health["status"] == "ok" and health["fields"] >= 6  # 6 demo fields (+ any registered by other tests)
    fields = client.get("/api/fields").json()
    assert fields["type"] == "FeatureCollection"
    assert fields["features"][0]["geometry"]["type"] == "Polygon"
    assert len(client.get("/api/observations", params={"field_id": "SHA-003"}).json()) == 43
    assert len(client.get("/api/devices").json()) == 3
    assert len(client.get("/api/reports").json()) >= 8


def test_alerts_have_reason(client):
    alerts = {a["field_id"]: a for a in client.get("/api/alerts").json()}
    assert alerts["SHA-003"]["level"] == "inspect"
    assert "below the refill point" in alerts["SHA-003"]["reason"]
    assert alerts["SHA-005"]["level"] == "watch"


def test_create_report_is_idempotent(client):
    first = client.post("/api/reports", data=report_form())
    assert first.status_code == 201
    assert first.json()["sync_state"] == "synced"
    again = client.post("/api/reports", data=report_form(title="Changed title"))
    assert again.json()["title"] == "Test canal"  # the stored report, not a duplicate
    ids = [r["id"] for r in client.get("/api/reports").json()]
    assert ids.count("T-report-1") == 1


def test_create_report_with_photo(client):
    files = {"photo": ("canal.jpg", b"\xff\xd8\xff fake jpeg", "image/jpeg")}
    response = client.post("/api/reports", data=report_form(id="T-report-photo"), files=files)
    assert response.status_code == 201
    url = response.json()["photo"]
    assert url == "/api/photos/T-report-photo"
    photo = client.get(url)
    assert photo.content.startswith(b"\xff\xd8\xff") and photo.headers["content-type"] == "image/jpeg"
    assert client.get("/api/photos/nope").status_code == 404


def test_create_report_rejects_bad_input(client):
    assert client.post("/api/reports", data=report_form(id="T-bad-1", category="drought")).status_code == 422
    assert client.post("/api/reports", data=report_form(id="T-bad-2", lat="123")).status_code == 422
    assert client.post("/api/reports", data=report_form(id="T-bad-3", title="")).status_code == 422


def _reading(timestamp: str, **overrides):
    reading = {"timestamp": timestamp, "soil_moisture": 18.2, "soil_temp": 19.5, "air_temp": 24.1, "humidity": 41, "battery_pct": 88, "rssi": -70}
    return {**reading, **overrides}


def test_ingest_requires_token(client):
    payload = {"device_id": "DET-01", "firmware_version": "0.1.0", "readings": [_reading("2026-10-01T06:00:00Z")]}
    assert client.post("/api/ingest", json=payload).status_code == 401
    assert client.post("/api/ingest", json=payload, headers={"X-Ingest-Token": "wrong"}).status_code == 401


def test_ingest_stores_and_skips_duplicates(client):
    now = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    payload = {"device_id": "DET-02", "firmware_version": "0.1.1", "readings": [_reading(now), _reading("2026-10-01T00:00:00Z", battery_pct=12)]}
    first = client.post("/api/ingest", json=payload, headers=TOKEN).json()
    assert first["stored"] == 2 and first["skipped"] == 0
    second = client.post("/api/ingest", json=payload, headers=TOKEN).json()
    assert second["stored"] == 0 and second["skipped"] == 2

    device = next(d for d in client.get("/api/devices").json() if d["id"] == "DET-02")
    assert device["last_seen"] == now
    assert device["firmware_version"] == "0.1.1"
    assert device["status"] == "online"  # battery of the LATEST reading (88%) counts

    new = client.get("/api/readings", params={"field_id": "SHA-003", "since": "2026-09-30T23:59:59Z"}).json()
    assert {r["timestamp"] for r in new} == {now, "2026-10-01T00:00:00Z"}
    assert all(r["source"] == "demo" for r in new)  # DET-02 is a demo device, so its readings stay demo


def test_ingest_detects_irrigation_from_soil_jump(client):
    headers = TOKEN
    dry = {"device_id": "DET-01", "firmware_version": "0.1.0", "readings": [_reading("2026-10-05T06:00:00Z", soil_moisture=17.0)]}
    assert client.post("/api/ingest", json=dry, headers=headers).json()["irrigation_detected"] == []
    small_rise = {"device_id": "DET-01", "firmware_version": "0.1.0", "readings": [_reading("2026-10-05T07:00:00Z", soil_moisture=19.5)]}
    assert client.post("/api/ingest", json=small_rise, headers=headers).json()["irrigation_detected"] == []
    watered = {"device_id": "DET-01", "firmware_version": "0.1.0", "readings": [_reading("2026-10-05T08:00:00Z", soil_moisture=32.0)]}
    assert client.post("/api/ingest", json=watered, headers=headers).json()["irrigation_detected"] == ["2026-10-05"]

    events = client.get("/api/irrigation", params={"field_id": "SHA-002"}).json()
    assert any(e["date"] == "2026-10-05" and e["source"] == "sensor_inferred" for e in events)


def test_ingest_validates_payload(client):
    bad = {"device_id": "DET-01", "firmware_version": "0.1.0", "readings": [_reading("2026-10-02T06:00:00Z", soil_moisture=140)]}
    assert client.post("/api/ingest", json=bad, headers=TOKEN).status_code == 422
    unknown = {"device_id": "DET-99", "firmware_version": "0.1.0", "readings": [_reading("2026-10-02T06:00:00Z")]}
    assert client.post("/api/ingest", json=unknown, headers=TOKEN).status_code == 404
