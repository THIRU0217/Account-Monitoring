import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core import audit, ser_user, touch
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
    key = f"{body.username.lower()}|{request.client.host if request.client else ''}"
    if login_blocked(key):
        raise HTTPException(429, "Too many attempts. Wait a few minutes and try again.")
    u = db.execute(select(User).where(func.lower(User.username) == body.username.strip().lower())).scalar_one_or_none()
    if not u or not u.active or not verify_password(body.password, u.password_hash):
        login_failed(key)
        raise HTTPException(401, "Wrong username or password.")
    login_ok(key)
    return {"token": make_token(u), "user": ser_user(u)}


@router.get("/auth/me")
def me(user: User = Depends(current_user)):
    return ser_user(user)


@router.post("/auth/change-password")
def change_password(body: PasswordIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    if not verify_password(body.current, user.password_hash):
        raise HTTPException(400, "Current password is wrong.")
    user.password_hash, user.must_change = hash_password(body.new), False
    audit(db, user, "password.change")
    db.commit()
    return {"ok": True}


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
    if body.fullName is not None:
        u.full_name = body.fullName.strip()
    if body.role:
        u.role = body.role
    if body.active is not None:
        u.active = body.active
    if body.password:
        u.password_hash, u.must_change = hash_password(body.password), True
    audit(db, admin, "user.update", u.username)
    db.commit()
    return ser_user(u)
