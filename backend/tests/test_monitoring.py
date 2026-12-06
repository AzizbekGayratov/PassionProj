"""Stored alerts, the map summary, field detail and the registration endpoints."""

FIELD = {
    "name": "North plot",
    "crop": "cotton",
    "village": "Test",
    # ~12 ha near Shahrisabz, [lon, lat]
    "boundary": {"type": "Polygon", "coordinates": [[[66.900, 39.040], [66.904, 39.040], [66.904, 39.0428], [66.900, 39.0428], [66.900, 39.040]]]},
}


def test_summary_has_every_field_with_its_alert(client):
    body = client.get("/api/summary").json()
    assert body["cursor"] and body["as_of"]
    by_id = {f["properties"]["id"]: f for f in body["fields"]}
    assert by_id["SHA-003"]["assessment"]["level"] in ("inspect", "watch", "no_data")
    assert by_id["SHA-002"]["device"]["id"] == "DET-01"
    assert by_id["SHA-001"]["latest_clear"]["date"] <= body["as_of"]


def test_summary_since_cursor_returns_only_changes(client):
    cursor = client.get("/api/summary").json()["cursor"]
    assert client.get("/api/summary", params={"since": cursor}).json()["fields"] == []


def test_field_detail(client):
    detail = client.get("/api/fields/SHA-003/detail").json()
    assert detail["properties"]["crop"] == "maize"
    assert len(detail["observations"]) == 43
    assert detail["soil_daily"][0] == {"date": "2026-03-01", "value": detail["soil_daily"][0]["value"], "source": "demo"}
    assert any(e["level"] == "inspect" for e in detail["history"])
    assert client.get("/api/fields/NOPE/detail").status_code == 404


def test_register_field_anywhere_in_uzbekistan(client, auth):
    assert client.post("/api/fields", json=FIELD).status_code == 401  # needs an account
    created = client.post("/api/fields", json=FIELD, headers=auth)
    assert created.status_code == 201
    f = created.json()
    assert f["properties"]["id"].startswith("UZ-")
    assert 10 < f["properties"]["area_ha"] < 14
    assert f["properties"]["refill_point_pct"] == 22  # cotton default
    assert f["assessment"]["level"] == "no_data"  # no satellite images yet
    assert any(x["properties"]["id"] == f["properties"]["id"] for x in client.get("/api/summary").json()["fields"])


def test_register_field_rejects_bad_shapes(client, auth):
    outside = {**FIELD, "boundary": {"type": "Polygon", "coordinates": [[[30.0, 50.0], [30.1, 50.0], [30.1, 50.1]]]}}
    assert client.post("/api/fields", json=outside, headers=auth).status_code == 422
    line = {**FIELD, "boundary": {"type": "Polygon", "coordinates": [[[66.9, 39.04], [66.91, 39.04]]]}}
    assert client.post("/api/fields", json=line, headers=auth).status_code == 422
    huge = {**FIELD, "boundary": {"type": "Polygon", "coordinates": [[[66.0, 39.0], [67.0, 39.0], [67.0, 40.0], [66.0, 40.0]]]}}
    assert client.post("/api/fields", json=huge, headers=auth).status_code == 422
    assert client.post("/api/fields", json={**FIELD, "crop": "rice"}, headers=auth).status_code == 422


def test_reported_irrigation_updates_the_alert(client):
    as_of = client.get("/api/summary").json()["as_of"]
    first = client.post("/api/irrigation", json={"field_id": "SHA-005", "date": as_of})
    assert first.status_code == 201
    assert first.json()["assessment"]["evidence"]["days_since_irrigation"] == 0
    again = client.post("/api/irrigation", json={"field_id": "SHA-005", "date": as_of})  # an offline retry
    assert again.status_code == 201
    dates = [i["date"] for i in client.get("/api/irrigation", params={"field_id": "SHA-005"}).json()]
    assert dates.count(as_of) == 1
    assert client.post("/api/irrigation", json={"field_id": "SHA-005", "date": "2099-01-01"}).status_code == 422
    assert client.post("/api/irrigation", json={"field_id": "NOPE", "date": as_of}).status_code == 404


def test_register_device_needs_admin_token(client, auth, monkeypatch):
    from app import main

    field_id = client.post("/api/fields", json={**FIELD, "name": "Detector plot"}, headers=auth).json()["properties"]["id"]
    device = {"id": "DET-REAL-1", "field_id": field_id, "lat": 39.041, "lon": 66.902}

    monkeypatch.setattr(main, "settings", main.settings.__class__(**{**main.settings.__dict__, "admin_token": None}))
    assert client.post("/api/devices", json=device).status_code == 503  # off until ADMIN_TOKEN is set

    monkeypatch.setattr(main, "settings", main.settings.__class__(**{**main.settings.__dict__, "admin_token": "admin-secret"}))
    assert client.post("/api/devices", json=device, headers={"X-Admin-Token": "wrong"}).status_code == 401
    created = client.post("/api/devices", json=device, headers={"X-Admin-Token": "admin-secret"})
    assert created.status_code == 201
    assert created.json()["source"] == "device"  # a real detector: its readings are real data
    assert client.post("/api/devices", json=device, headers={"X-Admin-Token": "admin-secret"}).status_code == 409


def test_satellite_update_endpoint_needs_admin_token(client, monkeypatch):
    from app import main

    monkeypatch.setattr(main, "settings", main.settings.__class__(**{**main.settings.__dict__, "admin_token": "admin-secret"}))
    assert client.post("/api/admin/satellite-update").status_code == 401
    answer = client.post("/api/admin/satellite-update", headers={"X-Admin-Token": "admin-secret"})
    assert answer.status_code == 202
    assert answer.json()["started"] is False  # tests have no Copernicus credentials


def test_database_url_from_hosting_platforms():
    from pathlib import Path

    from app.config import database_url

    local = Path("/tmp/x.db")
    assert database_url("", local) == f"sqlite:///{local}"
    assert database_url("postgres://u:p@host/db?sslmode=require", Path("x")) == "postgresql+psycopg://u:p@host/db?sslmode=require"
    assert database_url("postgresql://u:p@host/db", Path("x")) == "postgresql+psycopg://u:p@host/db"
