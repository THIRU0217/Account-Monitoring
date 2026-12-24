import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import inspect, select, text

from .config import JWT_SECRET_IS_EPHEMERAL, settings
from .core import seed_defaults
from .db import Base, SessionLocal, engine
from .models import User
from .routers import auth, data, excel, team
from .security import hash_password

log = logging.getLogger("mas")
STATIC = Path(__file__).parent / "static"


def add_missing_columns():
    """create_all makes new tables but never changes existing ones, so columns added in later versions are added here."""
    pg = engine.dialect.name == "postgresql"
    stamp = "timestamptz" if pg else "datetime"
    wanted = {"invoices": [("layout", "jsonb" if pg else "json")],
              "payments": [("mode", "varchar(30) not null default ''"), ("ref", "varchar(60) not null default ''")],
              "users": [("token_version", "integer not null default 0"), ("last_login", stamp), ("dashboard", "jsonb" if pg else "json")]}
    for table, cols in wanted.items():
        have = {c["name"] for c in inspect(engine).get_columns(table)}  # SQLite has no ADD COLUMN IF NOT EXISTS, so look first
        for name, kind in cols:
            if name not in have:
                with engine.begin() as c:
                    c.execute(text(f"alter table {table} add column {name} {kind}"))
    # the same indexes the models declare, for databases created before they existed
    indexes = [("ix_audit_user_ts", "audit_log", "username, ts"), ("ix_audit_action_ts", "audit_log", "action, ts"),
               ("ix_invoices_created_by", "invoices", "created_by"), ("ix_payments_created_by", "payments", "created_by"),
               ("ix_payments_date", "payments", "date"), ("ix_expenses_created_by", "expenses", "created_by"), ("ix_expenses_date", "expenses", "date")]
    with engine.begin() as c:
        for name, table, cols in indexes:
            c.execute(text(f"create index if not exists {name} on {table} ({cols})"))


def init_db():
    """Create tables and first-run data. An advisory lock keeps several workers from racing on a first start."""
    with engine.connect() as lock_conn:
        pg = engine.dialect.name == "postgresql"
        if pg:
            lock_conn.execute(text("select pg_advisory_lock(727274)"))
        try:
            Base.metadata.create_all(engine)
            add_missing_columns()
            with SessionLocal() as db:
                seed_defaults(db)
                if not db.execute(select(User.id).limit(1)).first():
                    db.add(User(username=settings.admin_username, full_name="Administrator", role="admin",
                                password_hash=hash_password(settings.admin_password), must_change=True))
                    log.warning("Created first admin user '%s'. Sign in and change the password.", settings.admin_username)
                db.commit()
        finally:
            if pg:
                lock_conn.execute(text("select pg_advisory_unlock(727274)"))
                lock_conn.commit()


@asynccontextmanager
async def lifespan(_):
    if JWT_SECRET_IS_EPHEMERAL:
        log.warning("JWT_SECRET is not set: logins will reset whenever the server restarts. Set it in .env.")
    init_db()
    yield


app = FastAPI(title="MAS Interior Factory Accounts", version="1.0", lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json")
app.add_middleware(GZipMiddleware, minimum_size=1000)
if settings.cors_origins:
    app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in settings.cors_origins.split(",")], allow_methods=["*"], allow_headers=["*"])
app.include_router(auth.router)
app.include_router(data.router)
app.include_router(excel.router)
app.include_router(team.router)


@app.get("/api/health")
def health():
    with engine.connect() as c:
        c.execute(text("select 1"))
    return {"ok": True}


@app.get("/", include_in_schema=False)
def index():
    page = STATIC / "index.html"
    if not page.exists():
        return JSONResponse({"detail": "UI not built yet. See README."}, status_code=503)
    return FileResponse(page, headers={"Cache-Control": "no-cache"})
