from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import llm
from ..config import settings
from ..database import iso
from ..deps import current_user, get_db, require_roles
from ..models import Acknowledgement, AuditLog, User
from .policies import latest_policies

router = APIRouter(prefix="/api", tags=["meta"])


@router.get("/health")
def health():
    cfg = llm.get_config()
    return {"status": "ok", "ai_configured": bool(cfg), "ai_provider": cfg.provider if cfg else None,
            "ai_model": cfg.model if cfg else None, "demo_mode": settings.demo_mode}


@router.get("/dashboard")
def dashboard(user: User = Depends(current_user), db: Session = Depends(get_db)):
    active = User.is_active.is_(True)
    docs = latest_policies(db)
    acked = set(db.scalars(select(Acknowledgement.policy_id).where(Acknowledgement.user_id == user.id)))
    depts = db.execute(select(User.department, func.count(User.id)).where(active)
                       .group_by(User.department).order_by(func.count(User.id).desc())).all()
    return {
        "employees": db.scalar(select(func.count(User.id)).where(active)),
        "documents": len(docs),
        "my_acknowledged": sum(1 for d in docs if d.id in acked),
        "my_pending": sum(1 for d in docs if d.id not in acked),
        "departments": [{"department": d, "count": c} for d, c in depts],
    }


@router.get("/audit-logs")
def audit_logs(limit: int = Query(200, ge=1, le=500), _: User = Depends(require_roles("admin", "hr")),
               db: Session = Depends(get_db)):
    rows = db.execute(select(AuditLog, User.email).join(User, User.id == AuditLog.user_id, isouter=True)
                      .order_by(AuditLog.id.desc()).limit(limit)).all()
    return [{"id": a.id, "user": email or "system", "action": a.action, "details": a.details,
             "created_at": iso(a.created_at)} for a, email in rows]
