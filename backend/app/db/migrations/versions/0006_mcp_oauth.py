"""mcp oauth store

Revision ID: 0006_mcp_oauth
Revises: 0005_custom_model_status
"""

import sqlalchemy as sa
from alembic import op

revision = "0006_mcp_oauth"
down_revision = "0005_custom_model_status"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "mcp_oauth_entries",
        sa.Column("key", sa.String(128), primary_key=True),
        sa.Column("server_id", sa.Uuid, sa.ForeignKey("mcp_servers.id", ondelete="CASCADE")),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("value_encrypted", sa.Text, nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_mcp_oauth_entries_server_id", "mcp_oauth_entries", ["server_id"])


def downgrade() -> None:
    op.drop_table("mcp_oauth_entries")
