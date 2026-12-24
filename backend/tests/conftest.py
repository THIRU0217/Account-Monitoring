import os
os.environ.setdefault("DATABASE_URL", "sqlite:///./test.db")
os.environ["JWT_SECRET"] = "test-secret-test-secret-test-secret"
os.environ["ADMIN_PASSWORD"] = "AdminPass#1"
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text, update

from app.db import Base, SessionLocal, engine
from app.models import User
from app.main import app, init_db


@pytest.fixture(scope="session")
def client():
    Base.metadata.drop_all(engine)
    with TestClient(app) as c:  # runs lifespan -> create tables + seed
        yield c


def login(client, user="admin", pw="AdminPass#1"):
    r = client.post("/api/auth/login", json={"username": user, "password": pw})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="session")
def admin(client):
    h = login(client)
    with SessionLocal() as db:  # the seeded admin starts with a temporary password; tests need a normal account
        db.execute(update(User).where(User.username == "admin").values(must_change=False))
        db.commit()
    return h


@pytest.fixture(scope="session")
def staff(client, admin):
    r = client.post("/api/users", json={"username": "ravi", "password": "StaffPass#1", "fullName": "Ravi", "role": "staff"}, headers=admin)
    assert r.status_code == 201, r.text
    return login(client, "ravi", "StaffPass#1")
