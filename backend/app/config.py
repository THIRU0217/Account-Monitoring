import secrets
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # postgresql+psycopg://user:password@host:5432/dbname  (SQLite is only for quick local trials)
    database_url: str = "sqlite:///./mas_accounts.db"
    jwt_secret: str = ""
    token_hours: int = 72
    admin_username: str = "admin"
    admin_password: str = "ChangeMe@123"
    timezone: str = "Asia/Kolkata"
    cors_origins: str = ""  # comma separated, only needed if the UI is served from another host
    db_pool_size: int = 10


settings = Settings()
if not settings.jwt_secret:
    # Fine for a trial run. In production set JWT_SECRET so logins survive restarts.
    settings.jwt_secret = secrets.token_urlsafe(48)
    JWT_SECRET_IS_EPHEMERAL = True
else:
    JWT_SECRET_IS_EPHEMERAL = False
