import re
from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Role = Literal["admin", "hr", "employee"]
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _clean_email(v: str) -> str:
    v = v.strip().lower()
    if not _EMAIL.match(v):
        raise ValueError("Enter a valid email address")
    return v


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    employee_id: str | None = None
    name: str
    email: str
    role: str
    department: str
    job_title: str = ""
    location: str = ""
    joining_date: date | None = None
    is_active: bool


class EmployeeCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: str
    password: str = Field(min_length=8, max_length=128)
    role: Role = "employee"
    department: str = Field(default="General", max_length=100)
    job_title: str = Field(default="", max_length=120)
    location: str = Field(default="", max_length=100)

    _email = field_validator("email")(_clean_email)


class EmployeeUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    email: str | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)
    role: Role | None = None
    department: str | None = Field(default=None, max_length=100)
    job_title: str | None = Field(default=None, max_length=120)
    location: str | None = Field(default=None, max_length=100)
    is_active: bool | None = None

    @field_validator("email")
    @classmethod
    def _email(cls, v):
        return _clean_email(v) if v is not None else v


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(max_length=4000)


class ChatIn(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=12)
