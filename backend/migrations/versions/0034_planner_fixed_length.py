"""Fixed-length planner items (#249): a package such as the Sundarbans 3-day, 2-night boat.

Two nullable columns on planner_items. When set, the item can be chosen only for a trip of exactly that many
days and nights (the API refuses others with PACKAGE_LENGTH); the frozen pricing rules do not change.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0034_planner_fixed_length"
down_revision: str | None = "0033_all_universities"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("planner_items", sa.Column("fixed_days", sa.Integer(), nullable=True))
    op.add_column("planner_items", sa.Column("fixed_nights", sa.Integer(), nullable=True))
    op.create_check_constraint("ck_planner_items_fixed_both", "planner_items", "(fixed_days IS NULL) = (fixed_nights IS NULL)")
    op.create_check_constraint(
        "ck_planner_items_fixed_range",
        "planner_items",
        "fixed_days IS NULL OR (fixed_days BETWEEN 1 AND 14 AND fixed_nights BETWEEN 0 AND fixed_days)",
    )


def downgrade() -> None:
    op.drop_constraint("ck_planner_items_fixed_range", "planner_items", type_="check")
    op.drop_constraint("ck_planner_items_fixed_both", "planner_items", type_="check")
    op.drop_column("planner_items", "fixed_nights")
    op.drop_column("planner_items", "fixed_days")
