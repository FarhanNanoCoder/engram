"""provider credentials

Revision ID: 0002_provider_credentials
Revises: 0001
"""

import sqlalchemy as sa
from alembic import op

revision = "0002_provider_credentials"
down_revision = "0001"
branch_labels = None
depends_on = None


def _timestamp(name: str) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())


def upgrade() -> None:
    op.create_table(
        "provider_credentials",
        sa.Column("provider", sa.String(32), primary_key=True),
        sa.Column("api_key_encrypted", sa.Text, nullable=False),
        _timestamp("created_at"),
        _timestamp("updated_at"),
    )


def downgrade() -> None:
    op.drop_table("provider_credentials")
