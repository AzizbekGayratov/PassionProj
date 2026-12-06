"""Account endpoints: sign up, sign in/out, profile, password, delete account, my data."""

from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlmodel import Session, col, delete, select

from .auth import (
    authenticate,
    check_rate_limit,
    clear_failures,
    create_session,
    current_token,
    current_user,
    end_other_sessions,
    end_session,
    hash_password,
    new_user_id,
    now_iso,
    public_user,
    record_failure,
    verify_password,
)
from .db import get_session
from .models import Device, FarmField, FieldStatus, Irrigation, Report, User, UserSession
from .monitoring import field_summary

router = APIRouter(tags=["accounts"])
SessionDep = Annotated[Session, Depends(get_session)]
UserDep = Annotated[User, Depends(current_user)]

EMAIL = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
Role = Literal["farmer", "agronomist", "water_user"]  # "admin" is never self-chosen
Lang = Literal["en", "uz"]


class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(max_length=120, pattern=EMAIL)
    password: str = Field(min_length=8, max_length=128)
    role: Role = "farmer"
    village: str = Field(default="", max_length=80)
    phone: str = Field(default="", max_length=30)
    lang: Lang = "en"


class LoginIn(BaseModel):
    email: str = Field(max_length=120)
    password: str = Field(max_length=128)


class ProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    role: Role | None = None
    village: str | None = Field(default=None, max_length=80)
    phone: str | None = Field(default=None, max_length=30)
    lang: Lang | None = None


class PasswordChange(BaseModel):
    current_password: str = Field(max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class PasswordConfirm(BaseModel):
    password: str = Field(max_length=128)


# ---------------------------------------------------------------- sign up / in / out


@router.post("/api/auth/register", status_code=201)
def register(payload: RegisterIn, session: SessionDep) -> dict[str, Any]:
    """Creates an account and signs it in."""
    email = payload.email.strip().lower()
    if session.exec(select(User).where(User.email == email)).first():
        raise HTTPException(409, "an account with this email already exists")
    user = User(
        id=new_user_id(),
        email=email,
        name=payload.name.strip(),
        role=payload.role,
        village=payload.village.strip(),
        phone=payload.phone.strip(),
        lang=payload.lang,
        password_hash=hash_password(payload.password),
        created_at=now_iso(),
    )
    session.add(user)
    session.commit()
    return {"token": create_session(session, user), "user": public_user(user)}


@router.post("/api/auth/login")
def login(payload: LoginIn, session: SessionDep) -> dict[str, Any]:
    """Signs in. The error never says whether the email or the password was wrong."""
    email = payload.email.strip().lower()
    check_rate_limit(email)
    user = authenticate(session, email, payload.password)
    if user is None:
        record_failure(email)
        raise HTTPException(401, "wrong email or password")
    clear_failures(email)
    return {"token": create_session(session, user), "user": public_user(user)}


@router.post("/api/auth/logout", status_code=204)
def logout(session: SessionDep, token: Annotated[str, Depends(current_token)]) -> Response:
    end_session(session, token)
    return Response(status_code=204)


# ---------------------------------------------------------------- profile


@router.get("/api/me")
def me(user: UserDep) -> dict[str, Any]:
    return public_user(user)


@router.patch("/api/me")
def update_me(payload: ProfileUpdate, user: UserDep, session: SessionDep) -> dict[str, Any]:
    for key, value in payload.model_dump(exclude_none=True).items():
        setattr(user, key, value.strip() if isinstance(value, str) else value)
    session.add(user)
    session.commit()
    session.refresh(user)
    return public_user(user)


@router.post("/api/me/password", status_code=204)
def change_password(payload: PasswordChange, user: UserDep, session: SessionDep, token: Annotated[str, Depends(current_token)]) -> Response:
    """Changes the password and signs out every other device."""
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(403, "current password is wrong")
    user.password_hash = hash_password(payload.new_password)
    session.add(user)
    session.commit()
    end_other_sessions(session, user, token)
    return Response(status_code=204)


@router.delete("/api/me", status_code=204)
def delete_me(payload: PasswordConfirm, user: UserDep, session: SessionDep) -> Response:
    """Deletes the account (password required). Fields, reports and irrigation reports stay,
    as anonymous data, so the monitoring history isn't lost."""
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(403, "password is wrong")
    for field in session.exec(select(FarmField).where(FarmField.owner_id == user.id)).all():
        field.owner_id = None
        session.add(field)
    for report in session.exec(select(Report).where(Report.user_id == user.id)).all():
        report.user_id = None
        session.add(report)
    for event in session.exec(select(Irrigation).where(Irrigation.reported_by == user.id)).all():
        event.reported_by = None
        session.add(event)
    session.exec(delete(UserSession).where(UserSession.user_id == user.id))
    session.delete(user)
    session.commit()
    return Response(status_code=204)


# ---------------------------------------------------------------- my data


@router.get("/api/me/fields")
def my_fields(user: UserDep, session: SessionDep) -> list[dict[str, Any]]:
    fields = session.exec(select(FarmField).where(FarmField.owner_id == user.id).order_by(FarmField.id)).all()
    devices = {d.field_id: d for d in session.exec(select(Device).where(col(Device.field_id).in_([f.id for f in fields]))).all()}
    return [field_summary(f, session.get(FieldStatus, f.id), devices.get(f.id)) for f in fields]


@router.get("/api/me/reports")
def my_reports(user: UserDep, session: SessionDep) -> list[dict[str, Any]]:
    reports = session.exec(select(Report).where(Report.user_id == user.id).order_by(col(Report.created_at).desc())).all()
    return [{**r.model_dump(), "sync_state": "synced"} for r in reports]
