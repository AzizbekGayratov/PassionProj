"""SQLite connection. One engine per process, created by init_db()."""

from collections.abc import Iterator
from pathlib import Path

from sqlalchemy import Engine
from sqlmodel import Session, SQLModel, create_engine

_engine: Engine | None = None


def init_db(database_path: Path) -> Engine:
    global _engine
    database_path.parent.mkdir(parents=True, exist_ok=True)
    # check_same_thread=False: FastAPI may use the connection from different threads.
    _engine = create_engine(f"sqlite:///{database_path}", connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(_engine)
    return _engine


def get_session() -> Iterator[Session]:
    """FastAPI dependency: one session per request."""
    if _engine is None:
        raise RuntimeError("init_db() has not been called")
    with Session(_engine) as session:
        yield session


def get_engine() -> Engine:
    """The engine, for work outside a request (e.g. the background satellite update)."""
    if _engine is None:
        raise RuntimeError("init_db() has not been called")
    return _engine
