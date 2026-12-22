"""Production storage hardening: encrypted PII column widening, audit log table, checkpoint v2 metadata & RAG hashes.

Revision ID: 0002_storage_hardening
Revises: 0001_initial_schema
Create Date: 2026-12-22 18:15:00
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0002_storage_hardening"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Widen patient PII columns to hold AES-256-GCM enc:v1:... ciphertext (~100-180 chars)
    with op.batch_alter_table("patients") as batch_op:
        batch_op.alter_column("phone", existing_type=sa.String(length=32), type_=sa.String(length=256), existing_nullable=False)
        batch_op.alter_column("id_card", existing_type=sa.String(length=32), type_=sa.String(length=256), existing_nullable=False)
        batch_op.alter_column(
            "medical_card_no",
            existing_type=sa.String(length=32),
            type_=sa.String(length=256),
            existing_nullable=False,
        )

    # 2. Track clinical guideline content SHA-256 hash for deterministic RAG resync
    with op.batch_alter_table("clinical_guidelines") as batch_op:
        batch_op.add_column(sa.Column("content_hash", sa.String(length=64), nullable=True))

    # 3. Track checkpoint serializer format version (v2 = zero-pickle JSON) and payload size
    with op.batch_alter_table("langgraph_checkpoints") as batch_op:
        batch_op.add_column(
            sa.Column("serializer_version", sa.Integer(), nullable=False, server_default="1")
        )
        batch_op.add_column(
            sa.Column("payload_size_bytes", sa.Integer(), nullable=False, server_default="0")
        )

    # 4. Persistent append-only security & governance audit log table
    op.create_table(
        "security_audit_logs",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("actor", sa.String(length=128), nullable=False),
        sa.Column("severity", sa.String(length=16), nullable=False, server_default="INFO"),
        sa.Column("client_ip", sa.String(length=64), nullable=True),
        sa.Column("request_id", sa.String(length=64), nullable=True),
        sa.Column("detail", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_audit_event_created", "security_audit_logs", ["event_type", "created_at"])
    op.create_index("ix_audit_created", "security_audit_logs", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_audit_created", table_name="security_audit_logs")
    op.drop_index("ix_audit_event_created", table_name="security_audit_logs")
    op.drop_table("security_audit_logs")

    with op.batch_alter_table("langgraph_checkpoints") as batch_op:
        batch_op.drop_column("payload_size_bytes")
        batch_op.drop_column("serializer_version")

    with op.batch_alter_table("clinical_guidelines") as batch_op:
        batch_op.drop_column("content_hash")

    with op.batch_alter_table("patients") as batch_op:
        batch_op.alter_column("medical_card_no", existing_type=sa.String(length=256), type_=sa.String(length=32), existing_nullable=False)
        batch_op.alter_column("id_card", existing_type=sa.String(length=256), type_=sa.String(length=32), existing_nullable=False)
        batch_op.alter_column("phone", existing_type=sa.String(length=256), type_=sa.String(length=32), existing_nullable=False)
