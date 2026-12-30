"""initial schema

Revision ID: 0001
Revises:
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def _id() -> sa.Column:
    return sa.Column("id", sa.Uuid, primary_key=True)


def _fk(name: str, target: str, ondelete: str = "CASCADE", nullable: bool = False) -> sa.Column:
    return sa.Column(
        name, sa.Uuid, sa.ForeignKey(f"{target}.id", ondelete=ondelete), nullable=nullable
    )


def _timestamp(name: str, default: str = "now()") -> sa.Column:
    return sa.Column(
        name, sa.DateTime(timezone=True), nullable=False, server_default=sa.text(default)
    )


def _json(name: str) -> sa.Column:
    return sa.Column(name, postgresql.JSONB, nullable=False, server_default=sa.text("'{}'::jsonb"))


def upgrade() -> None:
    op.create_table(
        "documents",
        _id(),
        sa.Column("name", sa.String(512), nullable=False),
        sa.Column("source_type", sa.String(32), nullable=False),
        sa.Column("source_ref", sa.String(2048), nullable=False),
        sa.Column("file_path", sa.String(2048)),
        sa.Column("content_hash", sa.String(64), nullable=False),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("chunk_count", sa.Integer, nullable=False, server_default="0"),
        _json("meta"),
        sa.Column("error_message", sa.Text),
        _timestamp("created_at"),
        _timestamp("updated_at"),
        sa.Column("ingested_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_documents_content_hash", "documents", ["content_hash"], unique=True)
    op.create_index("ix_documents_status", "documents", ["status"])

    op.create_table(
        "ingestion_jobs",
        _id(),
        _fk("document_id", "documents"),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("stage", sa.String(32)),
        sa.Column("retry_count", sa.Integer, nullable=False, server_default="0"),
        sa.Column("max_retries", sa.Integer, nullable=False),
        sa.Column("error_message", sa.Text),
        _timestamp("created_at"),
        _timestamp("updated_at"),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
    )
    op.create_index(
        "ix_ingestion_jobs_status_created_at", "ingestion_jobs", ["status", "created_at"]
    )

    op.create_table(
        "document_chunks",
        _id(),
        _fk("document_id", "documents"),
        sa.Column("sequence", sa.Integer, nullable=False),
        sa.Column("content_hash", sa.String(64), nullable=False),
        sa.Column("file_path", sa.String(2048)),
        sa.Column("start_line", sa.Integer),
        sa.Column("end_line", sa.Integer),
        sa.Column("chunk_type", sa.String(32), nullable=False),
    )
    op.create_index("ix_document_chunks_document_id", "document_chunks", ["document_id"])

    op.create_table(
        "conversations",
        _id(),
        sa.Column("user_id", sa.String(255)),
        sa.Column("title", sa.String(512)),
        _timestamp("created_at"),
        _timestamp("updated_at"),
    )

    op.create_table(
        "messages",
        _id(),
        _fk("conversation_id", "conversations"),
        sa.Column("role", sa.String(32), nullable=False),
        sa.Column("content", sa.Text, nullable=False),
        _json("meta"),
        _timestamp("created_at", "clock_timestamp()"),
    )
    op.create_index(
        "ix_messages_conversation_id_created_at", "messages", ["conversation_id", "created_at"]
    )

    op.create_table(
        "tool_executions",
        _id(),
        _fk("conversation_id", "conversations"),
        _fk("message_id", "messages", ondelete="SET NULL", nullable=True),
        sa.Column("tool_name", sa.String(128), nullable=False),
        _json("input"),
        sa.Column("output_summary", sa.Text),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("error", sa.Text),
        sa.Column("duration_ms", sa.Integer, nullable=False),
        _timestamp("created_at", "clock_timestamp()"),
    )
    op.create_index("ix_tool_executions_conversation_id", "tool_executions", ["conversation_id"])


def downgrade() -> None:
    for table in (
        "tool_executions",
        "messages",
        "conversations",
        "document_chunks",
        "ingestion_jobs",
        "documents",
    ):
        op.drop_table(table)
