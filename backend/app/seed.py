"""Idempotent first-run seeding. Safe to run on every startup (important on free hosts with ephemeral disks)."""
import csv
import logging
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import SEED_DIR, settings
from .models import Policy, User
from .security import hash_password, verify_password

log = logging.getLogger("portal.seed")


def seed(db: Session) -> None:
    admin = db.scalar(select(User).where(User.email == settings.admin_email))
    if not admin:
        db.add(User(name="System Admin", email=settings.admin_email, role="admin", department="IT",
                    job_title="Administrator", password_hash=hash_password(settings.admin_password)))
    elif settings.admin_password_env and not verify_password(settings.admin_password_env, admin.password_hash):
        admin.password_hash = hash_password(settings.admin_password_env)  # env var is the source of truth
    db.commit()

    if settings.seed_demo_employees:
        _seed_employees(db)

    if db.scalar(select(Policy.id).limit(1)) is None:
        f = SEED_DIR / "handbook.txt"
        if f.exists():
            db.add(Policy(title="HCL Capital Employee Handbook", filename="handbook.txt",
                          content=f.read_text(encoding="utf-8", errors="ignore"), version=1))
            db.commit()


def _seed_employees(db: Session) -> None:
    csv_path = SEED_DIR / "employees.csv"
    if not csv_path.exists():
        return
    existing = {e for (e,) in db.execute(select(User.email))}
    pw_hash = hash_password(settings.demo_employee_password)  # hash once, reuse
    added = 0
    with csv_path.open(newline="", encoding="utf-8-sig") as fh:
        for row in csv.DictReader(fh):
            email = (row.get("email") or "").strip().lower()
            if not email or email in existing:
                continue
            dept = (row.get("department") or "General").strip()
            try:
                joined = date.fromisoformat((row.get("joining_date") or "").strip())
            except ValueError:
                joined = None
            db.add(User(
                employee_id=(row.get("employee_id") or None), name=(row.get("name") or "Employee").strip(),
                email=email, password_hash=pw_hash, department=dept, job_title=(row.get("role") or "").strip(),
                location=(row.get("location") or "").strip(), joining_date=joined,
                role="hr" if dept.lower() == "human resources" else "employee",
            ))
            added += 1
    db.commit()
    if added:
        log.info("Imported %d demo employees", added)
