"""Web Push (TM-F27, Docs/Backend/Tourmate-Backend.md 4.4 and 10).

``push_subscriptions`` holds each browser's subscription sealed, found by a keyed hash of the endpoint;
``push_deliveries`` is one push of one notification to one subscription, sent outside any transaction.

Revision ID: 0031_web_push
Revises: 0030_tourmate_completion
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0031_web_push"
down_revision: str | None = "0030_tourmate_completion"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TIME = sa.DateTime(timezone=True)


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
        "push_subscriptions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("endpoint_hash", sa.LargeBinary(), nullable=False),
        sa.Column("sealed", sa.LargeBinary(), nullable=False),
        sa.Column("origin", sa.String(120), nullable=False),
        sa.Column("created_at", TIME, nullable=False),
        sa.Column("last_ok_at", TIME),
        sa.Column("failures", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("endpoint_hash", name="uq_push_subscriptions_endpoint"),
    )
    op.create_index("ix_push_subscriptions_user", "push_subscriptions", ["user_id"])
    op.create_table(
        "push_deliveries",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("notification_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("subscription_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(10), nullable=False, server_default="queued"),
        sa.Column("attempts", sa.SmallInteger(), nullable=False, server_default="0"),
        sa.Column("next_attempt_at", TIME, nullable=False),
        sa.Column("lease_until", TIME),
        sa.Column("last_status", sa.SmallInteger()),
        sa.Column("sent_at", TIME),
        sa.ForeignKeyConstraint(["notification_id"], ["notifications.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["subscription_id"], ["push_subscriptions.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("notification_id", "subscription_id", name="uq_push_deliveries_identity"),
        sa.CheckConstraint("status IN ('queued', 'sending', 'sent', 'failed', 'gone')", name="ck_push_deliveries_status"),
    )
    op.create_index("ix_push_deliveries_due", "push_deliveries", ["next_attempt_at"], postgresql_where=sa.text("status = 'queued'"))
    for table in ("push_subscriptions", "push_deliveries"):
        _lock_down(table)


def downgrade() -> None:
    op.drop_table("push_deliveries")
    op.drop_table("push_subscriptions")
