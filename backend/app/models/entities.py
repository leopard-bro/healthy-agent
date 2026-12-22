"""ORM entities strictly matching SAD Section 3.6 Data View (10 core tables)."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, Integer, JSON, LargeBinary, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.gateway.crypto import EncryptedString, EncryptedText
from app.models.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    display_name: Mapped[str] = mapped_column(String(64), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    role: Mapped[str] = mapped_column(String(24), nullable=False)  # PATIENT | CLINICIAN | ADMIN
    linked_patient_id: Mapped[str | None] = mapped_column(String(32), ForeignKey("patients.id"), nullable=True)
    failed_attempts: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Patient(Base):
    __tablename__ = "patients"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    gender: Mapped[str] = mapped_column(String(16), nullable=False)
    age: Mapped[int] = mapped_column(Integer, nullable=False)
    phone: Mapped[str] = mapped_column(EncryptedString(256), nullable=False)
    id_card: Mapped[str] = mapped_column(EncryptedString(256), nullable=False)
    medical_card_no: Mapped[str] = mapped_column(EncryptedString(256), nullable=False)
    conditions: Mapped[list] = mapped_column(JSON, default=list)
    allergies: Mapped[list] = mapped_column(JSON, default=list)
    baseline_notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    vitals: Mapped[list["VitalRecord"]] = relationship(back_populates="patient", cascade="all, delete-orphan")
    medications: Mapped[list["Medication"]] = relationship(back_populates="patient", cascade="all, delete-orphan")


class VitalRecord(Base):
    __tablename__ = "vital_records"
    __table_args__ = (Index("ix_vital_patient_recorded", "patient_id", "recorded_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    patient_id: Mapped[str] = mapped_column(String(32), ForeignKey("patients.id"), nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    systolic_bp: Mapped[float] = mapped_column(Float, nullable=False)      # 收缩压 mmHg
    diastolic_bp: Mapped[float] = mapped_column(Float, nullable=False)     # 舒张压 mmHg
    fasting_glucose: Mapped[float] = mapped_column(Float, nullable=False)  # 空腹血糖 mmol/L
    heart_rate: Mapped[int] = mapped_column(Integer, nullable=False)       # 静息心率 bpm
    sleep_hours: Mapped[float] = mapped_column(Float, nullable=False)      # 夜间睡眠时长 h
    notes: Mapped[str] = mapped_column(String(255), default="")

    patient: Mapped["Patient"] = relationship(back_populates="vitals")


class Medication(Base):
    __tablename__ = "medications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    patient_id: Mapped[str] = mapped_column(String(32), ForeignKey("patients.id"), nullable=False, index=True)
    drug_name: Mapped[str] = mapped_column(String(128), nullable=False)
    dosage: Mapped[str] = mapped_column(String(64), nullable=False)
    frequency: Mapped[str] = mapped_column(String(64), nullable=False)
    started_at: Mapped[str] = mapped_column(String(32), nullable=False)
    contraindications: Mapped[list] = mapped_column(JSON, default=list)
    common_side_effects: Mapped[list] = mapped_column(JSON, default=list)

    patient: Mapped["Patient"] = relationship(back_populates="medications")


class ClinicalGuideline(Base):
    __tablename__ = "clinical_guidelines"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    category: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    source_org: Mapped[str] = mapped_column(String(160), nullable=False)
    keywords: Mapped[list] = mapped_column(JSON, default=list)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    content_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)


class ChatSession(Base):
    __tablename__ = "chat_sessions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    patient_id: Mapped[str] = mapped_column(String(32), ForeignKey("patients.id"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id"), nullable=False)
    title: Mapped[str] = mapped_column(String(160), default="新建健康咨询")
    pending_clarification: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(String(64), ForeignKey("chat_sessions.id"), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(24), nullable=False)  # user | assistant
    content: Mapped[str] = mapped_column(EncryptedText(), nullable=False)
    trace_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("execution_traces.trace_id"), nullable=True)
    follow_ups: Mapped[list] = mapped_column(JSON, default=list)
    clarification_options: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ExecutionTrace(Base):
    """Append-only explainability & audit log table (UC_05, QA_10, QA_12)."""
    __tablename__ = "execution_traces"

    trace_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    session_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    patient_id: Mapped[str] = mapped_column(String(32), ForeignKey("patients.id"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(32), nullable=False)
    engine_mode: Mapped[str] = mapped_column(String(48), nullable=False)
    sanitized_query: Mapped[str] = mapped_column(Text, nullable=False)
    pii_summary: Mapped[dict] = mapped_column(JSON, default=dict)
    intent_info: Mapped[dict] = mapped_column(JSON, default=dict)
    plan_dag: Mapped[list] = mapped_column(JSON, default=list)
    tool_calls: Mapped[list] = mapped_column(JSON, default=list)
    reflection: Mapped[dict] = mapped_column(JSON, default=dict)
    total_latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class HealthReport(Base):
    __tablename__ = "health_reports"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    patient_id: Mapped[str] = mapped_column(String(32), ForeignKey("patients.id"), nullable=False, index=True)
    period_days: Mapped[int] = mapped_column(Integer, default=30)
    risk_level: Mapped[str] = mapped_column(String(24), nullable=False)  # LOW | MEDIUM | HIGH
    health_score: Mapped[int] = mapped_column(Integer, nullable=False)
    summary_metrics: Mapped[dict] = mapped_column(JSON, default=dict)
    markdown_content: Mapped[str] = mapped_column(Text, nullable=False)
    citations: Mapped[list] = mapped_column(JSON, default=list)
    follow_ups: Mapped[list] = mapped_column(JSON, default=list)
    trace_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ToolConfig(Base):
    __tablename__ = "tool_configs"

    tool_name: Mapped[str] = mapped_column(String(64), primary_key=True)
    skill_group: Mapped[str] = mapped_column(String(48), nullable=False)
    display_name: Mapped[str] = mapped_column(String(128), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    timeout_sec: Mapped[float] = mapped_column(Float, default=4.0)
    call_count: Mapped[int] = mapped_column(Integer, default=0)
    avg_latency_ms: Mapped[float] = mapped_column(Float, default=0.0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class LangGraphCheckpointSnapshot(Base):
    """Persistent LangGraph thread checkpoint snapshot backing HITL interrupt()/resume across restarts."""
    __tablename__ = "langgraph_checkpoints"

    thread_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    payload_blob: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    serializer_version: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    payload_size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_interrupted: Mapped[bool] = mapped_column(Boolean, default=False)
    interrupt_type: Mapped[str | None] = mapped_column(String(48), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class SecurityAuditLog(Base):
    """Append-only persistent security & governance audit log (P3-4)."""
    __tablename__ = "security_audit_logs"
    __table_args__ = (
        Index("ix_audit_event_created", "event_type", "created_at"),
        Index("ix_audit_created", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    actor: Mapped[str] = mapped_column(String(128), nullable=False)
    severity: Mapped[str] = mapped_column(String(16), default="INFO", nullable=False)  # INFO | WARN | HIGH
    client_ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    request_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    detail: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
