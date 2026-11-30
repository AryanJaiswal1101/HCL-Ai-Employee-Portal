from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from ..database import iso, utcnow
from ..deps import audit, current_user, get_db, require_roles
from ..models import LeaveRequest, User

router = APIRouter(prefix="/api/leaves", tags=["leave management"])
staff = require_roles("admin", "hr")
LEAVE_TYPES = {"casual", "sick", "earned", "unpaid"}


def _out(row: LeaveRequest, db: Session) -> dict:
    employee = db.get(User, row.user_id)
    reviewer = db.get(User, row.reviewed_by) if row.reviewed_by else None
    return {
        "id": row.id, "user_id": row.user_id, "employee_name": employee.name if employee else "Unknown",
        "employee_email": employee.email if employee else "", "department": employee.department if employee else "",
        "leave_type": row.leave_type, "start_date": row.start_date.isoformat(), "end_date": row.end_date.isoformat(),
        "days": (row.end_date - row.start_date).days + 1, "reason": row.reason, "status": row.status,
        "decision_note": row.decision_note, "reviewed_by": reviewer.name if reviewer else None,
        "created_at": iso(row.created_at), "reviewed_at": iso(row.reviewed_at),
    }


@router.get("")
def list_leaves(status: str | None = Query(default=None), user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = select(LeaveRequest).order_by(LeaveRequest.created_at.desc())
    if user.role == "employee":
        q = q.where(LeaveRequest.user_id == user.id)
    if status in {"pending", "approved", "rejected"}:
        q = q.where(LeaveRequest.status == status)
    rows = db.scalars(q).all()
    return [_out(row, db) for row in rows]


@router.post("", status_code=201)
def create_leave(data: dict, user: User = Depends(current_user), db: Session = Depends(get_db)):
    leave_type = str(data.get("leave_type", "")).lower()
    reason = str(data.get("reason", "")).strip()
    try:
        start = date.fromisoformat(str(data.get("start_date", "")))
        end = date.fromisoformat(str(data.get("end_date", "")))
    except ValueError:
        raise HTTPException(422, "Enter valid start and end dates")
    if leave_type not in LEAVE_TYPES:
        raise HTTPException(422, "Choose Casual, Sick, Earned or Unpaid leave")
    if end < start:
        raise HTTPException(422, "End date cannot be before start date")
    if not reason or len(reason) > 1000:
        raise HTTPException(422, "Please provide a reason (maximum 1000 characters)")
    overlap = db.scalar(select(LeaveRequest.id).where(
        LeaveRequest.user_id == user.id, LeaveRequest.status.in_(("pending", "approved")),
        LeaveRequest.start_date <= end, LeaveRequest.end_date >= start
    ))
    if overlap:
        raise HTTPException(409, "You already have a pending or approved request for overlapping dates")
    row = LeaveRequest(user_id=user.id, leave_type=leave_type, start_date=start, end_date=end, reason=reason)
    db.add(row)
    db.commit()
    db.refresh(row)
    audit(db, user, "leave_requested", f"{leave_type} {start} to {end}")
    return _out(row, db)


@router.patch("/{leave_id}/decision")
def decide_leave(leave_id: int, data: dict, actor: User = Depends(staff), db: Session = Depends(get_db)):
    row = db.get(LeaveRequest, leave_id)
    if not row:
        raise HTTPException(404, "Leave request not found")
    if row.status != "pending":
        raise HTTPException(409, "This request has already been reviewed")
    decision = str(data.get("status", "")).lower()
    if decision not in {"approved", "rejected"}:
        raise HTTPException(422, "Decision must be approved or rejected")
    note = str(data.get("decision_note", "")).strip()
    if len(note) > 1000:
        raise HTTPException(422, "Comment must be 1000 characters or fewer")
    row.status = decision
    row.decision_note = note
    row.reviewed_by = actor.id
    row.reviewed_at = utcnow()
    db.commit()
    db.refresh(row)
    audit(db, actor, f"leave_{decision}", f"request {row.id}; employee {row.user_id}")
    return _out(row, db)
