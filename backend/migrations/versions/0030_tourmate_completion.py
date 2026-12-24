"""TourMate completion (Docs/Backend/Tourmate-Backend.md 4.2, 4.4, 15.1).

1. Due-only scheduler selection (B-03): one partial index per time-based transition, plus the destination
   filter and the Newest sort of Find Tours (B-02).
2. ``tours.budget_basis`` (TM-D8, CSD CS-05): every existing tour keeps the old meaning, per person per day.
3. Private trips (TM-F20, TM-D1): ``tours.mode`` (every existing tour is an open tour), members who joined by
   link, and ``trip_invite_links`` holding only token hashes.
4. Planning tools: ``trip_estimates`` (TM-F21), date polls (TM-F22), ``trip_bookings`` (TM-F23) and
   ``trip_checklist_items`` (TM-F24).

Every new table has row-level security with no policy for the client roles, like every other table.

Revision ID: 0030_tourmate_completion
Revises: 0029_account_deletion
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0030_tourmate_completion"
down_revision: str | None = "0029_account_deletion"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TIME = sa.DateTime(timezone=True)
NEW_TABLES = ("trip_invite_links", "trip_estimates", "trip_polls", "trip_poll_options", "trip_poll_votes", "trip_bookings", "trip_checklist_items")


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
    # ---- tours: mode and budget basis -------------------------------------------------------------------
    op.add_column("tours", sa.Column("mode", sa.String(length=12), server_default="OPEN_TOUR", nullable=False))
    op.add_column("tours", sa.Column("budget_basis", sa.String(length=20), server_default="PER_PERSON_PER_DAY", nullable=False))
    op.create_check_constraint("ck_tours_mode", "tours", "mode IN ('OPEN_TOUR', 'PRIVATE_TRIP')")
    op.create_check_constraint("ck_tours_private_invite_only", "tours", "mode <> 'PRIVATE_TRIP' OR policy = 'INVITE_ONLY'")
    op.create_check_constraint("ck_tours_budget_basis", "tours", "budget_basis IN ('PER_PERSON_PER_DAY', 'PER_PERSON_TRIP', 'GROUP_TRIP')")
    op.drop_constraint("ck_tour_members_joined_via", "tour_members", type_="check")
    op.create_check_constraint("ck_tour_members_joined_via", "tour_members", "joined_via IN ('CREATED', 'REQUEST', 'INVITATION', 'LINK')")

    # ---- indexes for due-only jobs and search ------------------------------------------------------------
    op.create_index("ix_tours_due_deadline", "tours", ["recruit_deadline"], postgresql_where=sa.text("lifecycle IN ('RECRUITING', 'CONFIRMED') AND recruitment <> 'EXPIRED'"))
    op.create_index("ix_tours_due_start", "tours", ["start_date"], postgresql_where=sa.text("lifecycle IN ('DRAFT', 'CONFIRMED')"))
    op.create_index("ix_tours_due_end", "tours", ["end_date"], postgresql_where=sa.text("lifecycle = 'ONGOING'"))
    op.create_index("ix_tours_due_archive_completed", "tours", ["completed_at"], postgresql_where=sa.text("lifecycle = 'COMPLETED'"))
    op.create_index("ix_tours_due_archive_cancelled", "tours", ["cancelled_at"], postgresql_where=sa.text("lifecycle = 'CANCELLED'"))
    op.create_index("ix_tours_safety_purge", "tours", ["end_date"], postgresql_where=sa.text("safety_purged_at IS NULL AND lifecycle IN ('COMPLETED', 'CANCELLED', 'ARCHIVED')"))
    op.create_index("ix_tours_newest", "tours", ["published_at", "id"], postgresql_where=sa.text("lifecycle IN ('RECRUITING', 'CONFIRMED') AND suspended_at IS NULL"))
    op.create_index("ix_tour_destinations_destination", "tour_destinations", ["destination_id"])

    # ---- private trips ------------------------------------------------------------------------------------
    op.create_table(
        "trip_invite_links",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("tour_id", sa.UUID(), nullable=False),
        sa.Column("token_hash", sa.LargeBinary(), nullable=False),
        sa.Column("max_uses", sa.SmallInteger(), server_default="10", nullable=False),
        sa.Column("uses", sa.SmallInteger(), server_default="0", nullable=False),
        sa.Column("expires_at", TIME, nullable=False),
        sa.Column("revoked_at", TIME, nullable=True),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.Column("created_at", TIME, nullable=False),
        sa.CheckConstraint("max_uses BETWEEN 1 AND 30 AND uses >= 0 AND uses <= max_uses", name="ck_trip_invite_links_uses"),
        sa.ForeignKeyConstraint(["tour_id"], ["tours.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("uq_trip_invite_links_token", "trip_invite_links", ["token_hash"], unique=True)
    op.create_index("ix_trip_invite_links_tour", "trip_invite_links", ["tour_id"])

    # ---- planning tools -----------------------------------------------------------------------------------
    op.create_table(
        "trip_estimates",
        sa.Column("tour_id", sa.UUID(), nullable=False),
        sa.Column("inputs", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("estimate", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("rules_version", sa.String(length=40), nullable=False),
        sa.Column("catalogue_version", sa.String(length=80), nullable=False),
        sa.Column("calculated_at", TIME, nullable=False),
        sa.Column("calculated_by", sa.UUID(), nullable=True),
        sa.Column("stale", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
        sa.ForeignKeyConstraint(["tour_id"], ["tours.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["calculated_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("tour_id"),
    )
    op.create_table(
        "trip_polls",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("tour_id", sa.UUID(), nullable=False),
        sa.Column("kind", sa.String(length=8), server_default="DATES", nullable=False),
        sa.Column("question", sa.String(length=200), nullable=True),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.Column("created_at", TIME, nullable=False),
        sa.Column("closed_at", TIME, nullable=True),
        sa.Column("applied_option_id", sa.UUID(), nullable=True),
        sa.CheckConstraint("kind IN ('DATES')", name="ck_trip_polls_kind"),
        sa.ForeignKeyConstraint(["tour_id"], ["tours.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("one_open_poll", "trip_polls", ["tour_id"], unique=True, postgresql_where=sa.text("closed_at IS NULL"))
    op.create_index("ix_trip_polls_tour", "trip_polls", ["tour_id", "created_at"])
    op.create_table(
        "trip_poll_options",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("poll_id", sa.UUID(), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.CheckConstraint("end_date >= start_date AND end_date - start_date <= 30", name="ck_trip_poll_options_dates"),
        sa.ForeignKeyConstraint(["poll_id"], ["trip_polls.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("poll_id", "start_date", "end_date", name="uq_trip_poll_options_range"),
    )
    op.create_index("ix_trip_poll_options_poll", "trip_poll_options", ["poll_id"])
    op.create_table(
        "trip_poll_votes",
        sa.Column("option_id", sa.UUID(), nullable=False),
        sa.Column("poll_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("vote", sa.String(length=5), nullable=False),
        sa.Column("updated_at", TIME, nullable=False),
        sa.CheckConstraint("vote IN ('YES', 'MAYBE', 'NO')", name="ck_trip_poll_votes_vote"),
        sa.ForeignKeyConstraint(["option_id"], ["trip_poll_options.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["poll_id"], ["trip_polls.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("option_id", "user_id", name="trip_poll_votes_pkey"),
    )
    op.create_index("ix_trip_poll_votes_poll", "trip_poll_votes", ["poll_id"])
    op.create_table(
        "trip_bookings",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("tour_id", sa.UUID(), nullable=False),
        sa.Column("kind", sa.String(length=10), nullable=False),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("assignee_member_id", sa.UUID(), nullable=True),
        sa.Column("status", sa.String(length=10), server_default="TODO", nullable=False),
        sa.Column("reference", sa.String(length=60), nullable=True),
        sa.Column("for_date", sa.Date(), nullable=True),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("created_at", TIME, nullable=False),
        sa.Column("updated_at", TIME, nullable=False),
        sa.CheckConstraint("kind IN ('TRANSPORT', 'STAY', 'ACTIVITY', 'OTHER')", name="ck_trip_bookings_kind"),
        sa.CheckConstraint("status IN ('TODO', 'BOOKED', 'CANCELLED')", name="ck_trip_bookings_status"),
        sa.CheckConstraint("char_length(title) BETWEEN 2 AND 120", name="ck_trip_bookings_title"),
        sa.ForeignKeyConstraint(["tour_id"], ["tours.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["assignee_member_id"], ["tour_members.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_trip_bookings_tour", "trip_bookings", ["tour_id", "for_date"])
    op.create_table(
        "trip_checklist_items",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("tour_id", sa.UUID(), nullable=False),
        sa.Column("member_id", sa.UUID(), nullable=True),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("position", sa.SmallInteger(), server_default="0", nullable=False),
        sa.Column("done_at", TIME, nullable=True),
        sa.Column("done_by", sa.UUID(), nullable=True),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("created_at", TIME, nullable=False),
        sa.CheckConstraint("char_length(title) BETWEEN 2 AND 120", name="ck_trip_checklist_items_title"),
        sa.ForeignKeyConstraint(["tour_id"], ["tours.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["member_id"], ["tour_members.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["done_by"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_trip_checklist_items_tour", "trip_checklist_items", ["tour_id", "position"])
    for table in NEW_TABLES:
        _lock_down(table)


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM tours WHERE mode = 'PRIVATE_TRIP') OR EXISTS (SELECT 1 FROM tour_members WHERE joined_via = 'LINK') THEN
            RAISE EXCEPTION 'private trips exist: 0030_tourmate_completion cannot be undone';
          END IF;
        END $$;
        """
    )
    for table in reversed(NEW_TABLES):
        op.drop_table(table)
    op.drop_index("ix_tour_destinations_destination", table_name="tour_destinations")
    for name in ("ix_tours_newest", "ix_tours_safety_purge", "ix_tours_due_archive_cancelled", "ix_tours_due_archive_completed", "ix_tours_due_end", "ix_tours_due_start", "ix_tours_due_deadline"):
        op.drop_index(name, table_name="tours")
    op.drop_constraint("ck_tour_members_joined_via", "tour_members", type_="check")
    op.create_check_constraint("ck_tour_members_joined_via", "tour_members", "joined_via IN ('CREATED', 'REQUEST', 'INVITATION')")
    op.drop_constraint("ck_tours_budget_basis", "tours", type_="check")
    op.drop_constraint("ck_tours_private_invite_only", "tours", type_="check")
    op.drop_constraint("ck_tours_mode", "tours", type_="check")
    op.drop_column("tours", "budget_basis")
    op.drop_column("tours", "mode")
