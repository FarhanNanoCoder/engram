"""custom model download status and details

Revision ID: 0005_custom_model_status
Revises: 0004_custom_models
"""

import sqlalchemy as sa
from alembic import op

revision = "0005_custom_model_status"
down_revision = "0004_custom_models"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "custom_models",
        sa.Column("status", sa.String(16), nullable=False, server_default="ready"),
    )
    for name, kind in (
        ("pull_progress", sa.Integer),
        ("pull_error", sa.Text),
        ("size_bytes", sa.BigInteger),
        ("parameters", sa.Text),
        ("quantization", sa.Text),
    ):
        op.add_column("custom_models", sa.Column(name, kind))


def downgrade() -> None:
    for name in (
        "quantization",
        "parameters",
        "size_bytes",
        "pull_error",
        "pull_progress",
        "status",
    ):
        op.drop_column("custom_models", name)
