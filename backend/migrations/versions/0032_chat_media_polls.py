"""Chat photos, short videos and polls (TM-F28; VUI 14.1.4, 14.3; architecture 5.4, 9).

``chat_attachments`` tracks each file from quarantine to its checked copies; ``chat_polls`` and
``chat_poll_votes`` hold quick decisions. Chat messages gain the ``MEDIA`` and ``POLL`` kinds and a link to
their file or poll.

Revision ID: 0032_chat_media_polls
Revises: 0031_web_push
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0032_chat_media_polls"
down_revision: str | None = "0031_web_push"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TIME = sa.DateTime(timezone=True)
UUID = postgresql.UUID(as_uuid=True)


def _lock_down(table: str) -> None:
    op.execute(f"ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY")
    op.execute(
        f"""
        DO $$
        DECLARE r text;
        BEGIN
          FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
              EXECUTE format('REVOKE ALL ON public.{table} FROM %I', r);
            END IF;
          END LOOP;
        END $$;
        """
    )


def upgrade() -> None:
    op.create_table(
        "chat_attachments",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("tour_id", UUID, sa.ForeignKey("tours.id", ondelete="CASCADE"), nullable=False),
        sa.Column("uploader_id", UUID, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("kind", sa.String(5), nullable=False),
        sa.Column("state", sa.String(16), nullable=False, server_default="awaiting_upload"),
        sa.Column("content_type", sa.String(40), nullable=False),
        sa.Column("size_bytes", sa.Integer()),
        sa.Column("width", sa.Integer()),
        sa.Column("height", sa.Integer()),
        sa.Column("duration_ms", sa.Integer()),
        sa.Column("quarantine_key", sa.String(200), nullable=False),
        sa.Column("processed_key", sa.String(200)),
        sa.Column("preview_key", sa.String(200)),
        sa.Column("created_at", TIME, nullable=False),
        sa.Column("ready_at", TIME),
        sa.Column("removed_at", TIME),
        sa.CheckConstraint("kind IN ('image', 'video')", name="ck_chat_attachments_kind"),
        sa.CheckConstraint("state IN ('awaiting_upload', 'ready', 'removed', 'purged')", name="ck_chat_attachments_state"),
    )
    op.create_index("ix_chat_attachments_tour", "chat_attachments", ["tour_id", "state"])
    op.create_index("ix_chat_attachments_uploader", "chat_attachments", ["uploader_id", "created_at"])
    op.create_index("ix_chat_attachments_purge", "chat_attachments", ["state", "created_at"], postgresql_where=sa.text("state IN ('awaiting_upload', 'removed')"))
    op.create_table(
        "chat_polls",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("tour_id", UUID, sa.ForeignKey("tours.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_by", UUID, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("question", sa.String(200), nullable=False),
        sa.Column("options", postgresql.JSONB(), nullable=False),
        sa.Column("closes_at", TIME),
        sa.Column("closed_at", TIME),
        sa.Column("created_at", TIME, nullable=False),
        sa.CheckConstraint("jsonb_typeof(options) = 'array' AND jsonb_array_length(options) BETWEEN 2 AND 6", name="ck_chat_polls_options"),
        sa.CheckConstraint("char_length(question) BETWEEN 1 AND 200", name="ck_chat_polls_question"),
    )
    op.create_index("ix_chat_polls_tour", "chat_polls", ["tour_id"])
    op.create_table(
        "chat_poll_votes",
        sa.Column("poll_id", UUID, sa.ForeignKey("chat_polls.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("option", sa.SmallInteger(), nullable=False),
        sa.Column("voted_at", TIME, nullable=False),
        sa.PrimaryKeyConstraint("poll_id", "user_id", name="chat_poll_votes_pkey"),
        sa.CheckConstraint("option BETWEEN 0 AND 5", name="ck_chat_poll_votes_option"),
    )
    op.add_column("chat_messages", sa.Column("attachment_id", UUID, sa.ForeignKey("chat_attachments.id", ondelete="SET NULL")))
    op.add_column("chat_messages", sa.Column("poll_id", UUID, sa.ForeignKey("chat_polls.id", ondelete="SET NULL")))
    op.drop_constraint("ck_chat_messages_kind", "chat_messages", type_="check")
    op.create_check_constraint("ck_chat_messages_kind", "chat_messages", "kind IN ('TEXT', 'SYSTEM', 'ANNOUNCEMENT', 'MEDIA', 'POLL')")
    for table in ("chat_attachments", "chat_polls", "chat_poll_votes"):
        _lock_down(table)


def downgrade() -> None:
    op.execute("DELETE FROM chat_messages WHERE kind IN ('MEDIA', 'POLL')")
    op.drop_constraint("ck_chat_messages_kind", "chat_messages", type_="check")
    op.create_check_constraint("ck_chat_messages_kind", "chat_messages", "kind IN ('TEXT', 'SYSTEM', 'ANNOUNCEMENT')")
    op.drop_column("chat_messages", "poll_id")
    op.drop_column("chat_messages", "attachment_id")
    op.drop_table("chat_poll_votes")
    op.drop_table("chat_polls")
    op.drop_table("chat_attachments")
