"""Install PostGIS and pg_trgm extensions.

Revision ID: 0001_extensions
Revises:
Create Date: 2026-12-24 00:00:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0001_extensions"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis;")
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm;")


def downgrade() -> None:
    raise NotImplementedError("Forward-only migrations: downgrade is not supported.")
