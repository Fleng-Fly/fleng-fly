"""Persist the learner's welcome tour in account settings."""

import sqlalchemy as sa

from alembic import op

revision = "20261202_1200"
down_revision = "20261128_1200"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("profiles", sa.Column("welcome_tour", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("profiles", "welcome_tour")
