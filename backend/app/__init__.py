"""agrimon-api: FastAPI + SQLite backend for the monitoring platform."""

import os

# SQLAlchemy ships optional compiled speed-ups. Windows Smart App Control can block those
# DLLs ("DLL load failed while importing _util_cy"). The pure-Python fallback behaves the
# same and is plenty fast for this project, so we use it everywhere.
os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT_RUNTIME", "1")
