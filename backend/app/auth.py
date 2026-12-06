"""Accounts and sign-in, using only the Python standard library.

Passwords: hashed with scrypt (memory-hard, so guessing is slow even on GPUs) and a random
16-byte salt per user. Stored as "scrypt$n$r$p$salt$hash" so the settings can change later.

Sessions: signing in creates a random 256-bit token. The app sends it as
"Authorization: Bearer <token>"; the database keeps only the token's SHA-256 hash and an
expiry date. Signing out deletes it.

Sign-in attempts are limited per email address (EMAIL_ATTEMPTS per 15 minutes), so a
password can't be guessed by trying thousands of times.
"""

import hashlib
import hmac
import secrets
import time
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import Depends, Header, HTTPException
from sqlmodel import Session, delete, select

from .db import get_session
from .models import User, UserSession

SCRYPT_N, SCRYPT_R, SCRYPT_P = 2**14, 8, 1
SESSION_DAYS = 30
EMAIL_ATTEMPTS = 5
ATTEMPT_WINDOW_S = 15 * 60


def _now() -> datetime:
    return datetime.now(UTC)


def _iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


# ---------------------------------------------------------------- passwords


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=SCRYPT_N, r=SCRYPT_R, p=SCRYPT_P, dklen=32)
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, n, r, p, salt, digest = stored.split("$")
        candidate = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=int(n), r=int(r), p=int(p), dklen=32)
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(candidate.hex(), digest)  # constant time: no timing hints


# A fixed hash used when the email doesn't exist, so "no such user" takes as long as
# "wrong password" and an attacker can't tell which emails have accounts.
_DUMMY_HASH = hash_password(secrets.token_hex(8))


# ---------------------------------------------------------------- sign-in attempts

_attempts: dict[str, list[float]] = {}


def check_rate_limit(email: str) -> None:
    now = time.monotonic()
    recent = [t for t in _attempts.get(email, []) if now - t < ATTEMPT_WINDOW_S]
    _attempts[email] = recent
    if len(recent) >= EMAIL_ATTEMPTS:
        raise HTTPException(429, "too many sign-in attempts; try again in 15 minutes")


def record_failure(email: str) -> None:
    _attempts.setdefault(email, []).append(time.monotonic())


def clear_failures(email: str) -> None:
    _attempts.pop(email, None)


def authenticate(session: Session, email: str, password: str) -> User | None:
    user = session.exec(select(User).where(User.email == email)).first()
    if user is None:
        verify_password(password, _DUMMY_HASH)  # same work as a real check
        return None
    return user if verify_password(password, user.password_hash) else None


# ---------------------------------------------------------------- sessions


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_session(session: Session, user: User) -> str:
    token = secrets.token_urlsafe(32)
    now = _now()
    session.add(UserSession(token_hash=_token_hash(token), user_id=user.id, created_at=_iso(now), expires_at=_iso(now + timedelta(days=SESSION_DAYS))))
    session.commit()
    session.refresh(user)  # committing "expires" the loaded user; reload it for the response
    return token


def end_session(session: Session, token: str) -> None:
    session.exec(delete(UserSession).where(UserSession.token_hash == _token_hash(token)))
    session.commit()


def end_other_sessions(session: Session, user: User, keep_token: str) -> None:
    session.exec(delete(UserSession).where(UserSession.user_id == user.id, UserSession.token_hash != _token_hash(keep_token)))
    session.commit()


def _bearer(authorization: str | None) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip() or None
    return None


def _user_for_token(session: Session, token: str | None) -> User | None:
    if not token:
        return None
    s = session.get(UserSession, _token_hash(token))
    if s is None or s.expires_at < _iso(_now()):
        return None
    return session.get(User, s.user_id)


# ---------------------------------------------------------------- FastAPI dependencies


def optional_user(session: Annotated[Session, Depends(get_session)], authorization: Annotated[str | None, Header()] = None) -> User | None:
    """The signed-in user, or None (for endpoints that also work without an account)."""
    return _user_for_token(session, _bearer(authorization))


def current_user(session: Annotated[Session, Depends(get_session)], authorization: Annotated[str | None, Header()] = None) -> User:
    """The signed-in user; 401 if not signed in."""
    user = _user_for_token(session, _bearer(authorization))
    if user is None:
        raise HTTPException(401, "please sign in")
    return user


def current_token(authorization: Annotated[str | None, Header()] = None) -> str:
    token = _bearer(authorization)
    if not token:
        raise HTTPException(401, "please sign in")
    return token


def public_user(user: User) -> dict:
    """What the API shows about a user (never the password hash)."""
    return user.model_dump(exclude={"password_hash"})


def new_user_id() -> str:
    return f"U-{secrets.token_hex(4)}"


def now_iso() -> str:
    return _iso(_now())
