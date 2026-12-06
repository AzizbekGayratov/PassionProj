"""Test setup: every test run uses a fresh temporary SQLite database."""

import os
import sys
import tempfile
from pathlib import Path

import pytest

_tmp = Path(tempfile.mkdtemp(prefix="agrimon-test-"))
os.environ["DATABASE_PATH"] = str(_tmp / "test.db")
os.environ["DATABASE_URL"] = ""  # always the temporary SQLite file, never a real database
os.environ["INGEST_TOKEN"] = "test-token"
# Tests never call Copernicus: no satellite credentials, no satellite timer.
os.environ["CDSE_CLIENT_ID"] = ""
os.environ["CDSE_CLIENT_SECRET"] = ""
os.environ["SATELLITE_UPDATE_HOURS"] = "0"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture(scope="session")
def auth(client):
    """Authorization header of a signed-in test user."""
    body = {"name": "Test Farmer", "email": "farmer@example.com", "password": "correct horse 42"}
    token = client.post("/api/auth/register", json=body).json()["token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c:
        yield c
