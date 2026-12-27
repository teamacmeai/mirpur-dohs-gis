"""Repository for admin-only plot reads, searches, overrides, and history."""

from __future__ import annotations

import json
from typing import Any

from psycopg import Connection


def list_active_summaries(conn: Connection[dict[str, Any]]) -> list[dict[str, Any]]:
    """Return all active (non-deleted) properties ordered by plot_key."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT *
            FROM property
            WHERE deleted_at IS NULL
            ORDER BY plot_key ASC NULLS LAST, id ASC
            """
        )
        return [dict(r) for r in cur.fetchall()]


def search_plots(
    conn: Connection[dict[str, Any]],
    *,
    q: str | None,
    status: str,
    issue: str | None,
    page: int,
    page_size: int,
) -> tuple[list[dict[str, Any]], int]:
    """Search and paginate properties using pg_trgm over search_text."""
    clauses: list[str] = []
    params: list[Any] = []

    if status == "active":
        clauses.append("deleted_at IS NULL")
    elif status == "deleted":
        clauses.append("deleted_at IS NOT NULL")

    if issue:
        clauses.append("%s = ANY(status_flags)")
        params.append(issue)

    q_clean = q.strip() if q else ""
    if q_clean:
        clauses.append("(search_text ILIKE %s OR search_text %% %s)")
        params.append(f"%{q_clean}%")
        params.append(q_clean)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    offset = (page - 1) * page_size

    with conn.cursor() as cur:
        cur.execute(f"SELECT COUNT(*) AS cnt FROM property {where_sql}", params)
        count_row = cur.fetchone()
        total = int(count_row["cnt"]) if count_row is not None else 0

        if q_clean:
            cur.execute(
                f"""
                SELECT *
                FROM property
                {where_sql}
                ORDER BY similarity(search_text, %s) DESC, plot_key ASC NULLS LAST, id ASC
                LIMIT %s OFFSET %s
                """,
                [*params, q_clean, page_size, offset],
            )
        else:
            cur.execute(
                f"""
                SELECT *
                FROM property
                {where_sql}
                ORDER BY plot_key ASC NULLS LAST, id ASC
                LIMIT %s OFFSET %s
                """,
                [*params, page_size, offset],
            )
        rows = [dict(r) for r in cur.fetchall()]

    return rows, total


def get_plot_by_id(
    conn: Connection[dict[str, Any]],
    property_id: int,
) -> dict[str, Any] | None:
    with conn.cursor() as cur:
        cur.execute("SELECT * FROM property WHERE id = %s", (property_id,))
        row = cur.fetchone()
    return dict(row) if row is not None else None


def has_geometry(
    conn: Connection[dict[str, Any]],
    property_id: int,
) -> bool:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT 1 FROM plot_geometry WHERE property_id = %s LIMIT 1",
            (property_id,),
        )
        return cur.fetchone() is not None


def list_history(
    conn: Connection[dict[str, Any]],
    property_id: int,
    *,
    page: int,
    page_size: int,
) -> tuple[list[dict[str, Any]], int]:
    offset = (page - 1) * page_size
    with conn.cursor() as cur:
        cur.execute(
            "SELECT COUNT(*) AS cnt FROM property_history WHERE property_id = %s",
            (property_id,),
        )
        count_row = cur.fetchone()
        total = int(count_row["cnt"]) if count_row is not None else 0

        cur.execute(
            """
            SELECT id, property_id, changed_by, source, batch_id,
                   field, old_value, new_value, reason, changed_at
            FROM property_history
            WHERE property_id = %s
            ORDER BY changed_at DESC, id DESC
            LIMIT %s OFFSET %s
            """,
            (property_id, page_size, offset),
        )
        rows = [dict(r) for r in cur.fetchall()]
    return rows, total


def insert_manual_property(
    conn: Connection[dict[str, Any]],
    *,
    identity_key: str,
    overrides: dict[str, Any],
    derived: dict[str, Any],
) -> dict[str, Any]:
    """Insert a manually created property. Leaves raw_* columns NULL."""
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO property (
                identity_key, source, plot_key_derived, plot_key,
                is_joint, joint_members, status_flags,
                overrides, search_text
            )
            VALUES (
                %s, 'manual', %s, %s,
                %s, %s, %s,
                %s::jsonb, %s
            )
            RETURNING *
            """,
            (
                identity_key,
                derived["plot_key_derived"],
                derived["plot_key"],
                derived["is_joint"],
                derived["joint_members"],
                derived["status_flags"],
                json.dumps(overrides),
                derived["search_text"],
            ),
        )
        row = cur.fetchone()
    assert row is not None
    return dict(row)


def update_overrides_and_derived(
    conn: Connection[dict[str, Any]],
    property_id: int,
    *,
    overrides: dict[str, Any],
    derived: dict[str, Any],
) -> dict[str, Any]:
    """Update overrides and recomputed derived fields. Never modifies raw_*."""
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE property
            SET overrides = %s::jsonb,
                plot_key_derived = %s,
                plot_key = %s,
                is_joint = %s,
                joint_members = %s,
                status_flags = %s,
                search_text = %s,
                updated_at = NOW()
            WHERE id = %s
            RETURNING *
            """,
            (
                json.dumps(overrides),
                derived["plot_key_derived"],
                derived["plot_key"],
                derived["is_joint"],
                derived["joint_members"],
                derived["status_flags"],
                derived["search_text"],
                property_id,
            ),
        )
        row = cur.fetchone()
    assert row is not None
    return dict(row)
