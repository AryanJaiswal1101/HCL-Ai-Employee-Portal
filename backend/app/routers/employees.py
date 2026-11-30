from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..deps import audit, current_user, get_db, require_roles
from ..models import User
from ..schemas import EmployeeCreate, EmployeeUpdate, UserOut
from ..security import hash_password

router = APIRouter(prefix="/api/employees", tags=["employees"])
staff = require_roles("admin", "hr")


def _guard_hr(actor: User, target_role: str | None, target: User | None = None) -> None:
    """HR may manage employees/HR but never create, edit or promote to admin."""
    if actor.role == "hr" and (target_role == "admin" or (target and target.role == "admin")):
        raise HTTPException(403, "Only an admin can manage admin accounts")


@router.get("", response_model=list[UserOut])
def list_employees(include_inactive: bool = False, user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = select(User).order_by(User.name)
    if not (include_inactive and user.role in ("admin", "hr")):
        q = q.where(User.is_active.is_(True))
    return db.scalars(q).all()


@router.post("", response_model=UserOut, status_code=201)
def create_employee(data: EmployeeCreate, actor: User = Depends(staff), db: Session = Depends(get_db)):
    _guard_hr(actor, data.role)
    if db.scalar(select(User.id).where(User.email == data.email)):
        raise HTTPException(409, "An employee with this email already exists")
    emp = User(name=data.name.strip(), email=data.email, password_hash=hash_password(data.password), role=data.role,
               department=data.department.strip() or "General", job_title=data.job_title.strip(),
               location=data.location.strip())
    db.add(emp)
    db.commit()
    audit(db, actor, "employee_created", emp.email)
    return emp


@router.put("/{uid}", response_model=UserOut)
def update_employee(uid: int, data: EmployeeUpdate, actor: User = Depends(staff), db: Session = Depends(get_db)):
    emp = db.get(User, uid)
    if not emp:
        raise HTTPException(404, "Employee not found")
    _guard_hr(actor, data.role, emp)
    if emp.id == actor.id and (data.role not in (None, emp.role) or data.is_active is False):
        raise HTTPException(400, "You cannot change your own role or deactivate yourself")
    if data.email and data.email != emp.email:
        if db.scalar(select(User.id).where(User.email == data.email)):
            raise HTTPException(409, "Another employee already uses this email")
        emp.email = data.email
    for field in ("name", "role", "department", "job_title", "location", "is_active"):
        value = getattr(data, field)
        if value is not None:
            setattr(emp, field, value.strip() if isinstance(value, str) else value)
    if data.password:
        emp.password_hash = hash_password(data.password)
    db.commit()
    audit(db, actor, "employee_updated", emp.email)
    return emp


@router.delete("/{uid}")
def deactivate_employee(uid: int, actor: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    emp = db.get(User, uid)
    if not emp:
        raise HTTPException(404, "Employee not found")
    if emp.id == actor.id:
        raise HTTPException(400, "You cannot deactivate your own account")
    emp.is_active = False
    db.commit()
    audit(db, actor, "employee_deactivated", emp.email)
    return {"message": "Employee deactivated"}
