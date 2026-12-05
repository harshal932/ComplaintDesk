import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_roles
from app.api.routes.complaints import _to_summary
from app.core.database import get_db
from app.core.security import hash_password
from app.models.complaint import AuditLog, Complaint
from app.models.enums import ComplaintStatus, UserRole
from app.models.user import User
from app.schemas.auth import (
    AdminUserOut,
    AgentWorkloadOut,
    CreateAgentRequest,
    UserOut,
    UserRoleUpdateRequest,
)
from app.schemas.complaint import ComplaintSummaryOut
from app.services.settings_service import get_effective_system_settings
from app.services.sla import compute_sla_metrics

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("", response_model=list[AdminUserOut])
def list_users(
    q: str | None = Query(default=None, max_length=120),
    role: UserRole | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> list[AdminUserOut]:
    stmt = select(User).options(joinedload(User.oauth_accounts)).order_by(User.created_at.desc())
    if q and q.strip():
        term = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.name.ilike(term), User.email.ilike(term)))
    if role is not None:
        stmt = stmt.where(User.role == role.value)
    if is_active is not None:
        stmt = stmt.where(User.is_active.is_(is_active))
    users = db.scalars(stmt).unique().all()

    submitted_counts = dict(
        db.execute(select(Complaint.customer_id, func.count(Complaint.id)).group_by(Complaint.customer_id)).all()
    )
    assigned_counts = dict(
        db.execute(
            select(Complaint.assigned_agent_id, func.count(Complaint.id))
            .where(Complaint.assigned_agent_id.is_not(None))
            .group_by(Complaint.assigned_agent_id)
        ).all()
    )

    result: list[AdminUserOut] = []
    for u in users:
        base = UserOut.from_user(u)
        result.append(
            AdminUserOut(
                **base.model_dump(),
                complaint_count=int(submitted_counts.get(u.id, 0)),
                assigned_count=int(assigned_counts.get(u.id, 0)),
            )
        )
    return result


@router.get("/agents", response_model=list[UserOut])
def list_assignable_agents(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> list[UserOut]:
    stmt = (
        select(User)
        .options(joinedload(User.oauth_accounts))
        .where(
            User.is_active.is_(True),
            User.role.in_([UserRole.SUPPORT_AGENT.value, UserRole.ADMIN.value]),
        )
        .order_by(User.name.asc())
    )
    users = db.scalars(stmt).unique().all()
    return [UserOut.from_user(u) for u in users]


@router.post("/agents", response_model=AdminUserOut, status_code=status.HTTP_201_CREATED)
def create_support_agent(
    payload: CreateAgentRequest,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> AdminUserOut:
    normalized_email = payload.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    agent = User(
        name=payload.name.strip(),
        email=normalized_email,
        password_hash=hash_password(payload.password),
        role=UserRole.SUPPORT_AGENT.value,
        is_active=True,
        email_verified=True,
        theme_preference="system",
    )
    db.add(agent)
    db.flush()
    db.add(
        AuditLog(
            actor_user_id=current_admin.id,
            complaint_id=None,
            action="user.agent_created",
            details=f"Created support agent {agent.email}",
        )
    )
    db.commit()
    db.refresh(agent)
    base = UserOut.from_user(agent)
    return AdminUserOut(**base.model_dump(), complaint_count=0, assigned_count=0)


@router.get("/agents/workload", response_model=list[AgentWorkloadOut])
def get_agents_workload(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> list[AgentWorkloadOut]:
    agents = db.scalars(
        select(User)
        .where(User.role.in_([UserRole.SUPPORT_AGENT.value, UserRole.ADMIN.value]))
        .order_by(User.name.asc())
    ).all()

    effective = get_effective_system_settings(db)
    assigned_complaints = db.scalars(
        select(Complaint).where(Complaint.assigned_agent_id.is_not(None))
    ).all()

    by_agent: dict[uuid.UUID, list[Complaint]] = {}
    for c in assigned_complaints:
        if c.assigned_agent_id:
            by_agent.setdefault(c.assigned_agent_id, []).append(c)

    out: list[AgentWorkloadOut] = []
    for ag in agents:
        rows = by_agent.get(ag.id, [])
        pending = sum(1 for c in rows if c.complaint_status == ComplaintStatus.PENDING.value)
        in_prog = sum(1 for c in rows if c.complaint_status == ComplaintStatus.IN_PROGRESS.value)
        resolved = sum(1 for c in rows if c.complaint_status == ComplaintStatus.RESOLVED.value)
        overdue = sum(
            1
            for c in rows
            if compute_sla_metrics(c.created_at, c.priority, c.complaint_status, effective)[2]
        )
        out.append(
            AgentWorkloadOut(
                id=ag.id,
                name=ag.name,
                email=ag.email,
                is_active=ag.is_active,
                assigned_count=len(rows),
                pending_count=pending,
                in_progress_count=in_prog,
                overdue_count=overdue,
                resolved_count=resolved,
            )
        )
    return out


@router.get("/{user_id}/complaints", response_model=list[ComplaintSummaryOut])
def get_user_complaint_history(
    user_id: uuid.UUID,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> list[ComplaintSummaryOut]:
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    effective = get_effective_system_settings(db)
    stmt = (
        select(Complaint)
        .options(
            joinedload(Complaint.customer),
            joinedload(Complaint.assigned_agent),
            joinedload(Complaint.reviewed_by_user),
        )
        .where(
            or_(Complaint.customer_id == user_id, Complaint.assigned_agent_id == user_id)
        )
        .order_by(Complaint.created_at.desc())
        .limit(50)
    )
    rows = db.scalars(stmt).unique().all()
    return [_to_summary(row, effective) for row in rows]


@router.patch("/{user_id}/role", response_model=UserOut)
def update_user_role(
    user_id: uuid.UUID,
    payload: UserRoleUpdateRequest,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> UserOut:
    target = db.scalar(
        select(User).options(joinedload(User.oauth_accounts)).where(User.id == user_id)
    )
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if target.id == current_admin.id and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot disable your own admin account.",
        )

    if target.id == current_admin.id and payload.role is not None and payload.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot demote your own admin account.",
        )

    # Protect the last active administrator account
    demoting_or_disabling_admin = (
        target.role == UserRole.ADMIN.value
        and target.is_active
        and (
            payload.is_active is False
            or (payload.role is not None and payload.role != UserRole.ADMIN)
        )
    )
    if demoting_or_disabling_admin:
        active_admin_count = (
            db.scalar(
                select(func.count(User.id)).where(
                    User.role == UserRole.ADMIN.value, User.is_active.is_(True)
                )
            )
            or 0
        )
        if active_admin_count <= 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot deactivate or demote the last active administrator account.",
            )

    changes: list[str] = []
    if payload.role is not None and payload.role.value != target.role:
        changes.append(f"role: {target.role} -> {payload.role.value}")
        target.role = payload.role.value
    if payload.is_active is not None and payload.is_active != target.is_active:
        changes.append(f"is_active: {target.is_active} -> {payload.is_active}")
        target.is_active = payload.is_active

    if changes:
        db.add(
            AuditLog(
                actor_user_id=current_admin.id,
                complaint_id=None,
                action="user.updated",
                details=f"Updated {target.email} ({', '.join(changes)})",
            )
        )

    db.commit()
    db.refresh(target)
    return UserOut.from_user(target)
