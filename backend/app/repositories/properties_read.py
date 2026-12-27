"""Read-only repository access to property rows for import diffing."""

from __future__ import annotations

from typing import Any

from psycopg import Connection


def list_all_for_diff(conn: Connection[dict[str, Any]]) -> list[dict[str, Any]]:
    """Return all property rows (active and soft-deleted) for import diffing."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, identity_key, source, plot_key,
                   raw_plot, raw_road, raw_avenue, raw_owners_flat, raw_name,
                   raw_phone, raw_email, raw_floors, raw_apartments,
                   raw_joint_flag, raw_joining_plots,
                   overrides, deleted_at
            FROM property
            ORDER BY id ASC
            """
        )
        return [dict(r) for r in cur.fetchall()]
