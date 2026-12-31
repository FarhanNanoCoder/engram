"""thread memory and app settings

Revision ID: 0007_conversation_memory
Revises: 0006_mcp_oauth
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0007_conversation_memory"
down_revision = "0006_mcp_oauth"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "conversation_memory",
        sa.Column(
            "conversation_id",
            sa.Uuid,
            sa.ForeignKey("conversations.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("summary", sa.Text, nullable=False),
        sa.Column("facts", JSONB, nullable=False),
        sa.Column("decisions", JSONB, nullable=False),
        sa.Column("open_items", JSONB, nullable=False),
        sa.Column("covers_until_message_id", sa.Uuid),
        sa.Column("version", sa.Integer, nullable=False),
        sa.Column("model", sa.String(200), nullable=False),
        sa.Column("edited_by_user", sa.Boolean, nullable=False),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_table(
        "app_settings",
        sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("value", JSONB, nullable=False),
    )


def downgrade() -> None:
    op.drop_table("app_settings")
    op.drop_table("conversation_memory")
