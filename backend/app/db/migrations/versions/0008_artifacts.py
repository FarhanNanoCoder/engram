"""artifacts and their versions

Revision ID: 0008_artifacts
Revises: 0007_conversation_memory
"""

import sqlalchemy as sa
from alembic import op

revision = "0008_artifacts"
down_revision = "0007_conversation_memory"
branch_labels = None
depends_on = None


def _timestamp(name: str) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())


def _message_id() -> sa.Column:
    return sa.Column("message_id", sa.Uuid, sa.ForeignKey("messages.id", ondelete="SET NULL"))


def upgrade() -> None:
    op.create_table(
        "artifacts",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column(
            "conversation_id",
            sa.Uuid,
            sa.ForeignKey("conversations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        _message_id(),
        sa.Column("title", sa.String(512), nullable=False),
        sa.Column("type", sa.String(16), nullable=False),
        sa.Column("language", sa.String(64)),
        sa.Column("current_version", sa.Integer, nullable=False),
        sa.Column("size_bytes", sa.Integer, nullable=False),
        _timestamp("created_at"),
        _timestamp("updated_at"),
        sa.CheckConstraint(
            "type IN ('html', 'svg', 'mermaid', 'markdown', 'code')", name="ck_artifacts_type"
        ),
    )
    op.create_index("ix_artifacts_conversation_id", "artifacts", ["conversation_id"])
    op.create_index("ix_artifacts_type", "artifacts", ["type"])
    op.create_index("ix_artifacts_updated_at", "artifacts", [sa.text("updated_at DESC")])
    op.create_index("ix_artifacts_lower_title", "artifacts", [sa.text("lower(title)")])
    op.create_table(
        "artifact_versions",
        sa.Column(
            "artifact_id",
            sa.Uuid,
            sa.ForeignKey("artifacts.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("version", sa.Integer, primary_key=True),
        sa.Column("content", sa.Text, nullable=False),
        _message_id(),
        _timestamp("created_at"),
    )


def downgrade() -> None:
    op.drop_table("artifact_versions")
    op.drop_table("artifacts")
