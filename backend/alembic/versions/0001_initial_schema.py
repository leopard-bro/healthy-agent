"""Initial openCHA-CN baseline schema (11 core tables).

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-22 18:10:00
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "patients",
        sa.Column("id", sa.String(length=32), primary_key=True),
        sa.Column("name", sa.String(length=64), nullable=False),
        sa.Column("gender", sa.String(length=16), nullable=False),
        sa.Column("age", sa.Integer(), nullable=False),
        sa.Column("phone", sa.String(length=32), nullable=False),
        sa.Column("id_card", sa.String(length=32), nullable=False),
        sa.Column("medical_card_no", sa.String(length=32), nullable=False),
        sa.Column("conditions", sa.JSON(), nullable=False),
        sa.Column("allergies", sa.JSON(), nullable=False),
        sa.Column("baseline_notes", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "users",
        sa.Column("id", sa.String(length=32), primary_key=True),
        sa.Column("username", sa.String(length=64), nullable=False),
        sa.Column("display_name", sa.String(length=64), nullable=False),
        sa.Column("password_hash", sa.String(length=256), nullable=False),
        sa.Column("role", sa.String(length=24), nullable=False),
        sa.Column("linked_patient_id", sa.String(length=32), sa.ForeignKey("patients.id"), nullable=True),
        sa.Column("failed_attempts", sa.Integer(), nullable=False),
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_users_username", "users", ["username"], unique=True)

    op.create_table(
        "vital_records",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("patient_id", sa.String(length=32), sa.ForeignKey("patients.id"), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("systolic_bp", sa.Float(), nullable=False),
        sa.Column("diastolic_bp", sa.Float(), nullable=False),
        sa.Column("fasting_glucose", sa.Float(), nullable=False),
        sa.Column("heart_rate", sa.Integer(), nullable=False),
        sa.Column("sleep_hours", sa.Float(), nullable=False),
        sa.Column("notes", sa.String(length=255), nullable=False),
    )
    op.create_index("ix_vital_patient_recorded", "vital_records", ["patient_id", "recorded_at"])

    op.create_table(
        "medications",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("patient_id", sa.String(length=32), sa.ForeignKey("patients.id"), nullable=False),
        sa.Column("drug_name", sa.String(length=128), nullable=False),
        sa.Column("dosage", sa.String(length=64), nullable=False),
        sa.Column("frequency", sa.String(length=64), nullable=False),
        sa.Column("started_at", sa.String(length=32), nullable=False),
        sa.Column("contraindications", sa.JSON(), nullable=False),
        sa.Column("common_side_effects", sa.JSON(), nullable=False),
    )
    op.create_index("ix_medications_patient_id", "medications", ["patient_id"])

    op.create_table(
        "clinical_guidelines",
        sa.Column("code", sa.String(length=32), primary_key=True),
        sa.Column("category", sa.String(length=48), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("source_org", sa.String(length=160), nullable=False),
        sa.Column("keywords", sa.JSON(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
    )
    op.create_index("ix_clinical_guidelines_category", "clinical_guidelines", ["category"])

    op.create_table(
        "chat_sessions",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("patient_id", sa.String(length=32), sa.ForeignKey("patients.id"), nullable=False),
        sa.Column("user_id", sa.String(length=32), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("pending_clarification", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_chat_sessions_patient_id", "chat_sessions", ["patient_id"])

    op.create_table(
        "execution_traces",
        sa.Column("trace_id", sa.String(length=64), primary_key=True),
        sa.Column("session_id", sa.String(length=64), nullable=False),
        sa.Column("patient_id", sa.String(length=32), sa.ForeignKey("patients.id"), nullable=False),
        sa.Column("user_id", sa.String(length=32), nullable=False),
        sa.Column("engine_mode", sa.String(length=48), nullable=False),
        sa.Column("sanitized_query", sa.Text(), nullable=False),
        sa.Column("pii_summary", sa.JSON(), nullable=False),
        sa.Column("intent_info", sa.JSON(), nullable=False),
        sa.Column("plan_dag", sa.JSON(), nullable=False),
        sa.Column("tool_calls", sa.JSON(), nullable=False),
        sa.Column("reflection", sa.JSON(), nullable=False),
        sa.Column("total_latency_ms", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_execution_traces_session_id", "execution_traces", ["session_id"])
    op.create_index("ix_execution_traces_patient_id", "execution_traces", ["patient_id"])

    op.create_table(
        "chat_messages",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("session_id", sa.String(length=64), sa.ForeignKey("chat_sessions.id"), nullable=False),
        sa.Column("role", sa.String(length=24), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("trace_id", sa.String(length=64), sa.ForeignKey("execution_traces.trace_id"), nullable=True),
        sa.Column("follow_ups", sa.JSON(), nullable=False),
        sa.Column("clarification_options", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_chat_messages_session_id", "chat_messages", ["session_id"])

    op.create_table(
        "health_reports",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("patient_id", sa.String(length=32), sa.ForeignKey("patients.id"), nullable=False),
        sa.Column("period_days", sa.Integer(), nullable=False),
        sa.Column("risk_level", sa.String(length=24), nullable=False),
        sa.Column("health_score", sa.Integer(), nullable=False),
        sa.Column("summary_metrics", sa.JSON(), nullable=False),
        sa.Column("markdown_content", sa.Text(), nullable=False),
        sa.Column("citations", sa.JSON(), nullable=False),
        sa.Column("follow_ups", sa.JSON(), nullable=False),
        sa.Column("trace_id", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_health_reports_patient_id", "health_reports", ["patient_id"])

    op.create_table(
        "tool_configs",
        sa.Column("tool_name", sa.String(length=64), primary_key=True),
        sa.Column("skill_group", sa.String(length=48), nullable=False),
        sa.Column("display_name", sa.String(length=128), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("timeout_sec", sa.Float(), nullable=False),
        sa.Column("call_count", sa.Integer(), nullable=False),
        sa.Column("avg_latency_ms", sa.Float(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "langgraph_checkpoints",
        sa.Column("thread_id", sa.String(length=128), primary_key=True),
        sa.Column("payload_blob", sa.LargeBinary(), nullable=False),
        sa.Column("is_interrupted", sa.Boolean(), nullable=False),
        sa.Column("interrupt_type", sa.String(length=48), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("langgraph_checkpoints")
    op.drop_table("tool_configs")
    op.drop_table("health_reports")
    op.drop_table("chat_messages")
    op.drop_table("execution_traces")
    op.drop_table("chat_sessions")
    op.drop_table("clinical_guidelines")
    op.drop_table("medications")
    op.drop_table("vital_records")
    op.drop_table("users")
    op.drop_table("patients")
