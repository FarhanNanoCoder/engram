"""custom models

Revision ID: 0004_custom_models
Revises: 0003_mcp_servers
"""

import sqlalchemy as sa
from alembic import op

revision = "0004_custom_models"
down_revision = "0003_mcp_servers"
branch_labels = None
depends_on = None


def _timestamp(name: str) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())


def upgrade() -> None:
    op.create_table(
        "custom_models",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("provider", sa.String(32), nullable=False),
        sa.Column("model_id", sa.String(200), nullable=False),
        sa.Column("display_name", sa.String(200)),
        sa.Column("context_length", sa.Integer),
        sa.Column("supports_tools", sa.Boolean, nullable=False),
        sa.Column("supports_reasoning", sa.Boolean, nullable=False),
        sa.Column("free", sa.Boolean, nullable=False),
        _timestamp("created_at"),
        _timestamp("updated_at"),
        sa.UniqueConstraint("provider", "model_id"),
    )


def downgrade() -> None:
    op.drop_table("custom_models")
