"""Add ai_snapshot_json and system_settings table for admin operations portal

Revision ID: 0003_admin_ops_portal
Revises: 0002_full_portal_upgrade
Create Date: 2026-12-04 18:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_admin_ops_portal"
down_revision: str | Sequence[str] | None = "0002_full_portal_upgrade"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("complaints") as batch_op:
        batch_op.add_column(sa.Column("ai_snapshot_json", sa.Text(), nullable=True))

    op.create_index("ix_complaints_updated_at", "complaints", ["updated_at"], unique=False)

    op.create_table(
        "system_settings",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("complaint_categories", sa.Text(), nullable=False),
        sa.Column("urgent_keywords", sa.Text(), nullable=False),
        sa.Column("sla_urgent_hours", sa.Integer(), nullable=False),
        sa.Column("sla_high_hours", sa.Integer(), nullable=False),
        sa.Column("sla_medium_hours", sa.Integer(), nullable=False),
        sa.Column("sla_low_hours", sa.Integer(), nullable=False),
        sa.Column("max_audio_size_bytes", sa.Integer(), nullable=False),
        sa.Column("human_review_confidence_threshold", sa.Float(), nullable=False),
        sa.Column("notify_on_new_complaint", sa.Boolean(), nullable=False),
        sa.Column("notify_on_urgent", sa.Boolean(), nullable=False),
        sa.Column("notify_on_ai_failure", sa.Boolean(), nullable=False),
        sa.Column("notify_on_human_review", sa.Boolean(), nullable=False),
        sa.Column("notify_on_sla_breach", sa.Boolean(), nullable=False),
        sa.Column("updated_by_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["updated_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("system_settings")
    op.drop_index("ix_complaints_updated_at", table_name="complaints")
    with op.batch_alter_table("complaints") as batch_op:
        batch_op.drop_column("ai_snapshot_json")
