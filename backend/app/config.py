"""Central configuration. Everything comes from environment variables / .env."""
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR.parent / ".env")  # project-root .env (local development)
load_dotenv(BACKEND_DIR / ".env")  # optional backend/.env

DATA_DIR = Path(os.getenv("DATA_DIR", BACKEND_DIR / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
SEED_DIR = BACKEND_DIR / "seed_data"
STATIC_DIR = Path(os.getenv("STATIC_DIR", BACKEND_DIR / "static"))

DEFAULT_ADMIN_PASSWORD = "Admin@123"


def _database_url() -> str:
    url = (os.getenv("DATABASE_URL") or "").strip()
    if not url:
        return f"sqlite:///{(DATA_DIR / 'portal.db').as_posix()}"
    # Neon / Render / Supabase / Heroku hand out postgres:// or postgresql:// URLs.
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


def _secret_key() -> str:
    key = (os.getenv("SECRET_KEY") or "").strip()
    if key:
        return key
    # No key supplied: generate one once and keep it on disk so logins survive restarts.
    f = DATA_DIR / ".secret_key"
    try:
        if f.exists():
            return f.read_text().strip()
        key = secrets.token_urlsafe(48)
        f.write_text(key)
        return key
    except OSError:
        return secrets.token_urlsafe(48)  # read-only disk: sessions reset on restart


def _bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


class Settings:
    database_url = _database_url()
    secret_key = _secret_key()
    token_hours = int(os.getenv("TOKEN_HOURS", "12"))
    admin_email = os.getenv("ADMIN_EMAIL", "admin@hclcapital.local").strip().lower()
    admin_password_env = os.getenv("ADMIN_PASSWORD", "").strip()
    admin_password = admin_password_env or DEFAULT_ADMIN_PASSWORD
    demo_employee_password = os.getenv("DEMO_EMPLOYEE_PASSWORD", "Welcome@123")
    seed_demo_employees = _bool("SEED_DEMO_EMPLOYEES", True)
    cors_origins = [
        o.strip()
        for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
        if o.strip()
    ]
    max_upload_mb = int(os.getenv("MAX_UPLOAD_MB", "5"))

    @property
    def demo_mode(self) -> bool:
        """True while the well-known default admin password is in use."""
        return self.admin_password == DEFAULT_ADMIN_PASSWORD


settings = Settings()
