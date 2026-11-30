import io
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pypdf import PdfReader
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..config import settings
from ..database import iso
from ..deps import audit, current_user, get_db, require_roles
from ..models import Acknowledgement, Policy, User

router = APIRouter(prefix="/api/policies", tags=["policies"])


def latest_policies(db: Session) -> list[Policy]:
    """Newest version of every document title."""
    newest = select(Policy.title, func.max(Policy.version).label("v")).group_by(Policy.title).subquery()
    q = (select(Policy).join(newest, (Policy.title == newest.c.title) & (Policy.version == newest.c.v))
         .order_by(Policy.created_at.desc()))
    return list(db.scalars(q))


@router.get("")
def list_policies(user: User = Depends(current_user), db: Session = Depends(get_db)):
    acked = set(db.scalars(select(Acknowledgement.policy_id).where(Acknowledgement.user_id == user.id)))
    counts = dict(db.execute(select(Policy.title, func.count(Policy.id)).group_by(Policy.title)).all())
    return [{
        "id": p.id, "title": p.title, "filename": p.filename, "version": p.version,
        "version_count": counts.get(p.title, 1), "created_at": iso(p.created_at), "acknowledged": p.id in acked,
    } for p in latest_policies(db)]


@router.get("/{pid}")
def read_policy(pid: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = db.get(Policy, pid)
    if not p:
        raise HTTPException(404, "Document not found")
    return {"id": p.id, "title": p.title, "version": p.version, "content": p.content}


def _extract_text(name: str, data: bytes) -> str:
    try:
        if name.lower().endswith(".pdf"):
            text = "\n\n".join((pg.extract_text() or "") for pg in PdfReader(io.BytesIO(data)).pages)
        else:
            text = data.decode("utf-8", errors="ignore")
    except Exception as e:  # corrupt / encrypted PDFs
        raise HTTPException(400, f"Could not read this document: {e}") from e
    text = text.replace("\x00", "").strip()  # Postgres rejects NUL characters
    if len(text) < 20:
        raise HTTPException(422, "No readable text found (scanned PDFs need OCR first).")
    return text


@router.post("/upload", status_code=201)
def upload_policy(file: UploadFile = File(...), user: User = Depends(require_roles("admin", "hr")),
                  db: Session = Depends(get_db)):
    name = Path(file.filename or "").name
    if not name.lower().endswith((".pdf", ".txt", ".md")):
        raise HTTPException(400, "Only PDF, TXT or MD files are supported")
    limit = settings.max_upload_mb * 1024 * 1024
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, f"File is larger than {settings.max_upload_mb} MB")
    content = _extract_text(name, data)
    title = Path(name).stem.replace("_", " ").strip() or "Untitled"
    last = db.scalar(select(func.max(Policy.version)).where(Policy.title == title))
    p = Policy(title=title, filename=name, content=content, version=(last or 0) + 1, uploaded_by=user.id)
    db.add(p)
    db.commit()
    audit(db, user, "policy_uploaded", f"{title} v{p.version}")
    return {"id": p.id, "title": p.title, "version": p.version}


@router.post("/{pid}/acknowledge")
def acknowledge(pid: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not db.get(Policy, pid):
        raise HTTPException(404, "Document not found")
    if not db.scalar(select(Acknowledgement.id).where(Acknowledgement.user_id == user.id, Acknowledgement.policy_id == pid)):
        db.add(Acknowledgement(user_id=user.id, policy_id=pid))
        db.commit()
        audit(db, user, "policy_acknowledged", f"policy {pid}")
    return {"message": "Acknowledged"}


@router.delete("/{pid}")
def delete_policy(pid: int, user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    p = db.get(Policy, pid)
    if not p:
        raise HTTPException(404, "Document not found")
    db.execute(delete(Acknowledgement).where(Acknowledgement.policy_id == pid))
    db.delete(p)
    db.commit()
    audit(db, user, "policy_deleted", f"{p.title} v{p.version}")
    return {"message": "Deleted"}
