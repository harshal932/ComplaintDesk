"""Add unified explainable AI, transcript sync/editing, email logs, and resolution fields

Revision ID: 0004_unified_portal_upgrades
Revises: 0003_admin_ops_portal
Create Date: 2026-12-05 10:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004_unified_portal_upgrades"
down_revision: str | Sequence[str] | None = "0003_admin_ops_portal"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("complaints") as batch_op:
        batch_op.add_column(sa.Column("original_transcript", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("english_translation", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("transcript_segments_json", sa.Text(), nullable=True))
        batch_op.add_column(
            sa.Column("transcript_version", sa.Integer(), nullable=False, server_default="1")
        )
        batch_op.add_column(
            sa.Column(
                "analyzed_transcript_version", sa.Integer(), nullable=False, server_default="1"
            )
        )
        batch_op.add_column(sa.Column("sentiment_score", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("priority_reason", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("evidence_quote", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("correction_reason", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("resolution_notes", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("resolution_outcome", sa.String(length=64), nullable=True))

    op.create_table(
        "complaint_transcript_edits",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("complaint_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("editor_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("version_number", sa.Integer(), nullable=False),
        sa.Column("previous_transcript", sa.Text(), nullable=False),
        sa.Column("new_transcript", sa.Text(), nullable=False),
        sa.Column("edit_reason", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["complaint_id"], ["complaints.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["editor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_complaint_transcript_edits_complaint_id",
        "complaint_transcript_edits",
        ["complaint_id"],
        unique=False,
    )
    op.create_index(
        "ix_complaint_transcript_edits_created_at",
        "complaint_transcript_edits",
        ["created_at"],
        unique=False,
    )

    op.create_table(
        "complaint_email_logs",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("complaint_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("sender_user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("recipient_email", sa.String(length=255), nullable=False),
        sa.Column("email_kind", sa.String(length=32), nullable=False),
        sa.Column("subject", sa.String(length=255), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("included_sections_json", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("error_message", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["complaint_id"], ["complaints.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["sender_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_complaint_email_logs_complaint_id",
        "complaint_email_logs",
        ["complaint_id"],
        unique=False,
    )
    op.create_index(
        "ix_complaint_email_logs_created_at",
        "complaint_email_logs",
        ["created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_complaint_email_logs_created_at", table_name="complaint_email_logs")
    op.drop_index("ix_complaint_email_logs_complaint_id", table_name="complaint_email_logs")
    op.drop_table("complaint_email_logs")

    op.drop_index("ix_complaint_transcript_edits_created_at", table_name="complaint_transcript_edits")
    op.drop_index(
        "ix_complaint_transcript_edits_complaint_id", table_name="complaint_transcript_edits"
    )
    op.drop_table("complaint_transcript_edits")

    with op.batch_alter_table("complaints") as batch_op:
        batch_op.drop_column("resolution_outcome")
        batch_op.drop_column("resolution_notes")
        batch_op.drop_column("correction_reason")
        batch_op.drop_column("evidence_quote")
        batch_op.drop_column("priority_reason")
        batch_op.drop_column("sentiment_score")
        batch_op.drop_column("analyzed_transcript_version")
        batch_op.drop_column("transcript_version")
        batch_op.drop_column("transcript_segments_json")
        batch_op.drop_column("english_translation")
        batch_op.drop_column("original_transcript")
