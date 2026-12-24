import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from datetime import datetime, timezone

from ..core import audit, clean_dashboard, ser_user, touch
from ..db import get_db
from ..models import User
from ..security import (admin_user, current_user, hash_password, login_blocked, login_failed, login_ok,
                        make_token, verify_password)

router = APIRouter(prefix="/api", tags=["auth"])
USERNAME = re.compile(r"^[a-zA-Z0-9._-]{3,40}$")


class LoginIn(BaseModel):
    username: str
    password: str


class PasswordIn(BaseModel):
    current: str
    new: str = Field(min_length=8, max_length=72)


class UserIn(BaseModel):
    username: str
    fullName: str = ""
    password: str = Field(min_length=8, max_length=72)
    role: Literal["admin", "staff"] = "staff"


class UserPatch(BaseModel):
    fullName: str | None = None
    role: Literal["admin", "staff"] | None = None
    active: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=72)


@router.post("/auth/login")
def login(body: LoginIn, request: Request, db: Session = Depends(get_db)):
    name, ip = body.username.strip(), (request.client.host if request.client else "")
    if login_blocked(name, ip):
        raise HTTPException(429, "Too many attempts. Wait a few minutes and try again.")
    u = db.execute(select(User).where(func.lower(User.username) == name.lower())).scalar_one_or_none()
    if not u or not u.active or not verify_password(body.password, u.password_hash):
        login_failed(name, ip)
        audit(db, name or "(blank)", "login.fail", detail="unknown user" if not u else "disabled" if not u.active else "wrong password")  # never the password
        db.commit()
        raise HTTPException(401, "Wrong username or password.")
    login_ok(name, ip)
    u.last_login = datetime.now(timezone.utc)
    audit(db, u, "login.success")
    db.commit()
    return {"token": make_token(u), "user": ser_user(u)}


@router.get("/auth/me")
def me(user: User = Depends(current_user)):
    return ser_user(user)


@router.put("/auth/dashboard")
def save_dashboard(layout: dict, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Saves the signed-in person's own dashboard layout. It changes nothing for anyone else, so the shared data version is left alone."""
    try:
        user.dashboard = clean_dashboard(layout)
    except ValueError as e:
        raise HTTPException(400, str(e))
    db.commit()
    return user.dashboard


@router.post("/auth/change-password")
def change_password(body: PasswordIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    if not verify_password(body.current, user.password_hash):
        raise HTTPException(400, "Current password is wrong.")
    user.password_hash, user.must_change = hash_password(body.new), False
    user.token_version = (user.token_version or 0) + 1  # signs out every other device; this one gets the new token below
    audit(db, user, "password.change")
    db.commit()
    return {"ok": True, "token": make_token(user)}


@router.get("/users")
def list_users(db: Session = Depends(get_db), _: User = Depends(admin_user)):
    return [ser_user(u) for u in db.execute(select(User).order_by(User.id)).scalars()]


@router.post("/users", status_code=201)
def create_user(body: UserIn, db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    name = body.username.strip()
    if not USERNAME.match(name):
        raise HTTPException(400, "Username: 3-40 letters, numbers, dot, dash or underscore.")
    if db.execute(select(User.id).where(func.lower(User.username) == name.lower())).first():
        raise HTTPException(409, "That username is already taken.")
    u = User(username=name, full_name=body.fullName.strip(), password_hash=hash_password(body.password), role=body.role)
    db.add(u)
    audit(db, admin, "user.create", name, body.role)
    db.commit()
    return ser_user(u)


@router.patch("/users/{uid}")
def patch_user(uid: int, body: UserPatch, db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404, "User not found.")
    if u.id == admin.id and (body.active is False or (body.role and body.role != "admin")):
        raise HTTPException(400, "You cannot remove your own admin access.")
    changed = []  # for the activity log. Passwords are never written to it.
    if body.fullName is not None and body.fullName.strip() != u.full_name:
        changed.append(f"name '{u.full_name}' -> '{body.fullName.strip()}'")
        u.full_name = body.fullName.strip()
    if body.role and body.role != u.role:
        changed.append(f"role {u.role} -> {body.role}")
        u.role = body.role
    if body.active is not None and body.active != u.active:
        changed.append("disabled" if not body.active else "enabled")
    if body.password:
        changed.append("password reset")
    if body.active is not None:
        if u.active and not body.active:
            u.token_version = (u.token_version or 0) + 1  # a user enabled again later does not get old tokens back
        u.active = body.active
    if body.password:
        u.password_hash, u.must_change = hash_password(body.password), True
        u.token_version = (u.token_version or 0) + 1
    audit(db, admin, "user.update", u.username, "; ".join(changed) or "no change")
    touch(db)  # open screens refetch, so a changed role or status shows up
    db.commit()
    return ser_user(u)
