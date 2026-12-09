"""Authentication & Demo Role Account Endpoints (UC_01 / C05)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.gateway.audit import log_security_event
from app.gateway.auth import create_access_token, get_current_user, verify_password
from app.models.database import get_db
from app.models.entities import User
from app.models.schemas import LoginRequest, LoginResponse, UserOut

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.get("/demo-accounts")
def list_demo_accounts():
    """Convenience metadata for grading/demonstration across all 3 RBAC roles."""
    return {
        "accounts": [
            {"username": "patient_zhang", "password_hint": "123456", "role": "PATIENT", "label": "张建国（高血压/睡眠监测患者，仅限本人数据）"},
            {"username": "doctor_lin", "password_hint": "123456", "role": "CLINICIAN", "label": "林清源（健康管理师，可跨患者复核与溯源）"},
            {"username": "admin", "password_hint": "admin123", "role": "ADMIN", "label": "系统管理员（全权限 + 微内核插件治理）"},
        ]
    }


@router.post("/login", response_model=LoginResponse)
def login(req: LoginRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.username == req.username))
    now = datetime.now(timezone.utc)
    if not user:
        log_security_event("LOGIN_FAILED", req.username, "invalid_credentials")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="用户名或密码错误")

    if user.locked_until:
        locked_until = user.locked_until if user.locked_until.tzinfo else user.locked_until.replace(tzinfo=timezone.utc)
        if locked_until > now:
            raise HTTPException(status_code=status.HTTP_423_LOCKED, detail="连续输错次数过多，账号已临时锁定 15 分钟")

    if not verify_password(req.password, user.password_hash):
        user.failed_attempts = (user.failed_attempts or 0) + 1
        if user.failed_attempts >= 5:
            user.locked_until = now + timedelta(minutes=15)
            log_security_event("ACCOUNT_LOCKED", user.username, "5_failed_attempts")
        else:
            log_security_event("LOGIN_FAILED", user.username, f"attempt={user.failed_attempts}")
        db.add(user)
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="用户名或密码错误")

    user.failed_attempts = 0
    user.locked_until = None
    db.add(user)
    db.commit()

    token = create_access_token(user)
    log_security_event("LOGIN_SUCCESS", user.username, f"role={user.role}")
    return LoginResponse(
        access_token=token,
        user=UserOut(
            id=user.id,
            username=user.username,
            display_name=user.display_name,
            role=user.role,
            linked_patient_id=user.linked_patient_id,
        ),
    )


@router.get("/me", response_model=UserOut)
def get_me(user: User = Depends(get_current_user)):
    return UserOut(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        role=user.role,
        linked_patient_id=user.linked_patient_id,
    )
