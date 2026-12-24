import time
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import User

bearer = HTTPBearer(auto_error=False)


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode()[:72], bcrypt.gensalt(rounds=12)).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode()[:72], hashed.encode())
    except ValueError:
        return False


def make_token(user: User) -> str:
    exp = datetime.now(timezone.utc) + timedelta(hours=settings.token_hours)
    # "tv" is the user's token_version: raising it on the user (password change, reset, disable) ends every older token
    return jwt.encode({"sub": str(user.id), "role": user.role, "tv": user.token_version or 0, "exp": exp}, settings.jwt_secret, algorithm="HS256")


# While a temporary password is in use, only these calls work.
MUST_CHANGE_OK = {"/api/auth/me", "/api/auth/change-password"}


def current_user(request: Request, cred: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)) -> User:
    err = HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in again.", headers={"WWW-Authenticate": "Bearer"})
    if not cred:
        raise err
    try:
        payload = jwt.decode(cred.credentials, settings.jwt_secret, algorithms=["HS256"])
        user = db.get(User, int(payload["sub"]))
        token_version = int(payload.get("tv", 0))  # tokens issued before token_version existed count as version 0
    except (jwt.PyJWTError, KeyError, ValueError, TypeError):
        raise err
    if not user or not user.active or token_version != (user.token_version or 0):
        raise err
    if user.must_change and request.url.path.rstrip("/") not in MUST_CHANGE_OK:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "password_change_required")
    return user


def admin_user(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the admin can do this.")
    return user


# ---- tiny in-memory brute-force guard for the login endpoint ----
# Kept per worker process, so with 2 uvicorn workers the effective limits are about double
# (each worker counts its own failures). It also starts empty after a restart. That is
# acceptable for a small team; use a shared store (Redis or a table) if this ever needs to be exact.
_fails: dict[str, list[float]] = {}
WINDOW, MAX_FAILS, MAX_FAILS_IP, MAX_KEYS = 300, 8, 30, 5000


def _keys(username: str, ip: str) -> tuple[str, str]:
    """One counter per account and address, and one per address across all accounts."""
    return f"u:{username.strip().lower()}|{ip}", f"ip:{ip}"


def _recent(key: str, now: float) -> list[float]:
    hits = [t for t in _fails.get(key, []) if now - t < WINDOW]
    if hits:
        _fails[key] = hits
    else:
        _fails.pop(key, None)
    return hits


def login_blocked(username: str, ip: str) -> bool:
    now = time.time()
    user_key, ip_key = _keys(username, ip)
    return len(_recent(user_key, now)) >= MAX_FAILS or len(_recent(ip_key, now)) >= MAX_FAILS_IP


def login_failed(username: str, ip: str):
    now = time.time()
    for key in _keys(username, ip):
        _fails.setdefault(key, []).append(now)
    if len(_fails) > MAX_KEYS:  # forget what has expired, then the oldest, so random usernames cannot grow this forever
        for key in list(_fails):
            _recent(key, now)
        if len(_fails) > MAX_KEYS:
            for key in sorted(_fails, key=lambda k: _fails[k][-1])[: len(_fails) - MAX_KEYS // 2]:
                _fails.pop(key, None)


def login_ok(username: str, ip: str):
    _fails.pop(_keys(username, ip)[0], None)
