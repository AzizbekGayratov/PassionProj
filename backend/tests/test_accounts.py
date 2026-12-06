"""Accounts: sign up, sign in/out, profile, password change, delete, ownership."""

FIELD = {
    "name": "My plot",
    "crop": "wheat",
    "boundary": {"type": "Polygon", "coordinates": [[[66.910, 39.050], [66.913, 39.050], [66.913, 39.052], [66.910, 39.052], [66.910, 39.050]]]},
}


def _signup(client, email, password="a good password 1", **extra):
    response = client.post("/api/auth/register", json={"name": "Dilnoza", "email": email, "password": password, **extra})
    assert response.status_code == 201, response.text
    body = response.json()
    return body, {"Authorization": f"Bearer {body['token']}"}


def test_register_and_profile(client):
    body, headers = _signup(client, "Dilnoza@Example.com", role="agronomist", village="Kitob", lang="uz")
    user = body["user"]
    assert user["email"] == "dilnoza@example.com"  # stored lower-case
    assert user["role"] == "agronomist" and user["lang"] == "uz"
    assert "password_hash" not in user
    assert client.get("/api/me", headers=headers).json()["id"] == user["id"]
    assert client.get("/api/me").status_code == 401


def test_register_rejects_duplicates_and_bad_input(client):
    _signup(client, "twice@example.com")
    again = client.post("/api/auth/register", json={"name": "X", "email": "TWICE@example.com", "password": "a good password 1"})
    assert again.status_code == 409
    assert client.post("/api/auth/register", json={"name": "X", "email": "not-an-email", "password": "a good password 1"}).status_code == 422
    assert client.post("/api/auth/register", json={"name": "X", "email": "short@example.com", "password": "short"}).status_code == 422
    assert client.post("/api/auth/register", json={"name": "X", "email": "boss@example.com", "password": "a good password 1", "role": "admin"}).status_code == 422


def test_login_logout(client):
    _signup(client, "login@example.com", password="right password 1")
    assert client.post("/api/auth/login", json={"email": "login@example.com", "password": "wrong password"}).status_code == 401
    unknown = client.post("/api/auth/login", json={"email": "nobody@example.com", "password": "whatever 123"})
    assert unknown.status_code == 401 and unknown.json()["detail"] == "wrong email or password"  # same message
    ok = client.post("/api/auth/login", json={"email": "LOGIN@example.com", "password": "right password 1"})
    assert ok.status_code == 200
    headers = {"Authorization": f"Bearer {ok.json()['token']}"}
    assert client.get("/api/me", headers=headers).status_code == 200
    assert client.post("/api/auth/logout", headers=headers).status_code == 204
    assert client.get("/api/me", headers=headers).status_code == 401  # token no longer works


def test_login_is_rate_limited(client):
    _signup(client, "guess@example.com")
    for _ in range(5):
        client.post("/api/auth/login", json={"email": "guess@example.com", "password": "nope nope"})
    assert client.post("/api/auth/login", json={"email": "guess@example.com", "password": "a good password 1"}).status_code == 429


def test_update_profile(client):
    _, headers = _signup(client, "edit@example.com")
    updated = client.patch("/api/me", json={"name": "Dilnoza K.", "village": "Shahrisabz", "phone": "+998 90 000 00 00", "lang": "uz"}, headers=headers).json()
    assert updated["name"] == "Dilnoza K." and updated["village"] == "Shahrisabz" and updated["lang"] == "uz"
    assert client.patch("/api/me", json={"role": "admin"}, headers=headers).status_code == 422


def test_change_password_signs_out_other_devices(client):
    _, phone = _signup(client, "pw@example.com", password="old password 1")
    laptop = {"Authorization": "Bearer " + client.post("/api/auth/login", json={"email": "pw@example.com", "password": "old password 1"}).json()["token"]}
    wrong = client.post("/api/me/password", json={"current_password": "nope", "new_password": "new password 22"}, headers=phone)
    assert wrong.status_code == 403
    assert client.post("/api/me/password", json={"current_password": "old password 1", "new_password": "new password 22"}, headers=phone).status_code == 204
    assert client.get("/api/me", headers=phone).status_code == 200  # this device stays signed in
    assert client.get("/api/me", headers=laptop).status_code == 401  # the other one is signed out
    assert client.post("/api/auth/login", json={"email": "pw@example.com", "password": "new password 22"}).status_code == 200


def test_ownership_and_my_data(client):
    _, headers = _signup(client, "owner@example.com")
    field = client.post("/api/fields", json=FIELD, headers=headers).json()
    assert field["properties"]["owner_id"].startswith("U-")
    form = {"id": "T-owned-1", "category": "other", "title": "Mine", "lat": "39.05", "lon": "66.91", "urgency": "low", "created_at": "2026-09-30T08:00:00Z"}
    client.post("/api/reports", data=form, headers=headers)
    assert [f["properties"]["id"] for f in client.get("/api/me/fields", headers=headers).json()] == [field["properties"]["id"]]
    assert [r["id"] for r in client.get("/api/me/reports", headers=headers).json()] == ["T-owned-1"]


def test_delete_account_keeps_the_data_anonymously(client):
    _, headers = _signup(client, "leaver@example.com", password="leaving now 1")
    field_id = client.post("/api/fields", json={**FIELD, "name": "Left behind"}, headers=headers).json()["properties"]["id"]
    assert client.request("DELETE", "/api/me", json={"password": "wrong"}, headers=headers).status_code == 403
    assert client.request("DELETE", "/api/me", json={"password": "leaving now 1"}, headers=headers).status_code == 204
    assert client.get("/api/me", headers=headers).status_code == 401
    assert client.post("/api/auth/login", json={"email": "leaver@example.com", "password": "leaving now 1"}).status_code == 401
    detail = client.get(f"/api/fields/{field_id}/detail").json()
    assert detail["properties"]["owner_id"] is None  # the field stays, without an owner
