"""Settings: paths and values from the shared .env at the repo root."""

import json
import os
from dataclasses import dataclass
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = REPO_ROOT / "data"
BACKEND_DIR = REPO_ROOT / "backend"


def load_dotenv(path: Path = REPO_ROOT / ".env") -> None:
    """Tiny .env reader: KEY=value lines. Real environment variables win."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip())


@dataclass(frozen=True)
class Settings:
    database_url: str
    cors_origins: list[str]
    ingest_token: str
    brand_name: str
    admin_token: str | None
    cdse_client_id: str | None
    cdse_client_secret: str | None
    satellite_update_hours: float
    satellite_start: str


def database_url(url: str, sqlite_path: Path) -> str:
    """DATABASE_URL if set (Postgres, e.g. from Neon or Render), else the local SQLite file.
    Hosts hand out "postgres://…" or "postgresql://…"; SQLAlchemy needs the driver named."""
    url = url.strip()
    if not url:
        return f"sqlite:///{sqlite_path}"
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def get_settings() -> Settings:
    load_dotenv()
    db = Path(os.environ.get("DATABASE_PATH", "backend/agrimon.db"))
    origins = os.environ.get("CORS_ORIGINS", "http://localhost:5173,http://localhost:4173")
    brand = json.loads((REPO_ROOT / "brand.config.json").read_text(encoding="utf-8"))
    return Settings(
        database_url=database_url(os.environ.get("DATABASE_URL", ""), db if db.is_absolute() else REPO_ROOT / db),
        cors_origins=[o.strip() for o in origins.split(",") if o.strip()],
        ingest_token=os.environ.get("INGEST_TOKEN", "change-me"),
        brand_name=brand["name"],
        admin_token=os.environ.get("ADMIN_TOKEN") or None,
        cdse_client_id=os.environ.get("CDSE_CLIENT_ID") or None,
        cdse_client_secret=os.environ.get("CDSE_CLIENT_SECRET") or None,
        # How often the backend fetches new Sentinel-2 images by itself (0 = never; use the command instead).
        satellite_update_hours=float(os.environ.get("SATELLITE_UPDATE_HOURS", "12")),
        # How far back a field's satellite history goes (the paper analysed 2023-2025).
        satellite_start=os.environ.get("SATELLITE_START", "2023-01-01"),
    )
