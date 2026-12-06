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
    database_path: Path
    cors_origins: list[str]
    ingest_token: str
    uploads_dir: Path
    brand_name: str
    admin_token: str | None
    cdse_client_id: str | None
    cdse_client_secret: str | None
    satellite_update_hours: float
    satellite_start: str


def get_settings() -> Settings:
    load_dotenv()
    db = Path(os.environ.get("DATABASE_PATH", "backend/agrimon.db"))
    uploads = Path(os.environ.get("UPLOADS_DIR", "backend/uploads"))
    origins = os.environ.get("CORS_ORIGINS", "http://localhost:5173,http://localhost:4173")
    brand = json.loads((REPO_ROOT / "brand.config.json").read_text(encoding="utf-8"))
    return Settings(
        database_path=db if db.is_absolute() else REPO_ROOT / db,
        cors_origins=[o.strip() for o in origins.split(",") if o.strip()],
        ingest_token=os.environ.get("INGEST_TOKEN", "change-me"),
        uploads_dir=uploads if uploads.is_absolute() else REPO_ROOT / uploads,
        brand_name=brand["name"],
        admin_token=os.environ.get("ADMIN_TOKEN") or None,
        cdse_client_id=os.environ.get("CDSE_CLIENT_ID") or None,
        cdse_client_secret=os.environ.get("CDSE_CLIENT_SECRET") or None,
        # How often the backend fetches new Sentinel-2 images by itself (0 = never; use the command instead).
        satellite_update_hours=float(os.environ.get("SATELLITE_UPDATE_HOURS", "12")),
        # How far back a field's satellite history goes (the paper analysed 2023-2025).
        satellite_start=os.environ.get("SATELLITE_START", "2023-01-01"),
    )
