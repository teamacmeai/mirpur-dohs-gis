"""Write repository for property and property_history tables."""

from __future__ import annotations

from typing import Any

from psycopg import Connection


def has_active_plot_key(
    conn: Connection[dict[str, Any]],
    plot_key: str,
    *,
    exclude_property_id: int | None = None,
) -> bool:
    """Return True if another active (non-deleted) property already uses plot_key."""
    with conn.cursor() as cur:
        if exclude_property_id is not None:
            cur.execute(
                """
                SELECT 1
                FROM property
                WHERE plot_key = %s
                  AND deleted_at IS NULL
                  AND id <> %s
                LIMIT 1
                """,
                (plot_key, exclude_property_id),
            )
        else:
            cur.execute(
                """
                SELECT 1
                FROM property
                WHERE plot_key = %s
                  AND deleted_at IS NULL
                LIMIT 1
                """,
                (plot_key,),
            )
        return cur.fetchone() is not None


def insert_property(
    conn: Connection[dict[str, Any]],
    data: dict[str, Any],
) -> dict[str, Any]:
    """Insert a new imported property row and return it."""
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO property (
                identity_key, source, plot_key_derived, plot_key,
                raw_plot, raw_road, raw_avenue, raw_owners_flat, raw_name,
                raw_phone, raw_email, raw_floors, raw_apartments,
                raw_joint_flag, raw_joining_plots,
                is_joint, joint_members, status_flags,
                overrides, search_text, last_batch_id
            )
            VALUES (
                %(identity_key)s, %(source)s, %(plot_key_derived)s, %(plot_key)s,
                %(raw_plot)s, %(raw_road)s, %(raw_avenue)s, %(raw_owners_flat)s, %(raw_name)s,
                %(raw_phone)s, %(raw_email)s, %(raw_floors)s, %(raw_apartments)s,
                %(raw_joint_flag)s, %(raw_joining_plots)s,
                %(is_joint)s, %(joint_members)s, %(status_flags)s,
                '{}'::jsonb, %(search_text)s, %(last_batch_id)s
            )
            RETURNING *
            """,
            data,
        )
        row = cur.fetchone()
    assert row is not None
    return dict(row)


def update_property_from_import(
    conn: Connection[dict[str, Any]],
    property_id: int,
    data: dict[str, Any],
) -> None:
    """Update raw, derived, plot_key, search_text, and last_batch_id on a property."""
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE property
            SET plot_key_derived = %(plot_key_derived)s,
                plot_key = %(plot_key)s,
                raw_plot = %(raw_plot)s,
                raw_road = %(raw_road)s,
                raw_avenue = %(raw_avenue)s,
                raw_owners_flat = %(raw_owners_flat)s,
                raw_name = %(raw_name)s,
                raw_phone = %(raw_phone)s,
                raw_email = %(raw_email)s,
                raw_floors = %(raw_floors)s,
                raw_apartments = %(raw_apartments)s,
                raw_joint_flag = %(raw_joint_flag)s,
                raw_joining_plots = %(raw_joining_plots)s,
                is_joint = %(is_joint)s,
                joint_members = %(joint_members)s,
                status_flags = %(status_flags)s,
                search_text = %(search_text)s,
                last_batch_id = %(last_batch_id)s,
                updated_at = NOW()
            WHERE id = %(id)s
            """,
            {**data, "id": property_id},
        )


def soft_delete_property(
    conn: Connection[dict[str, Any]],
    property_id: int,
) -> None:
    """Mark a property as soft-deleted without removing it."""
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE property
            SET deleted_at = NOW(),
                updated_at = NOW()
            WHERE id = %s
            """,
            (property_id,),
        )


def reactivate_property(
    conn: Connection[dict[str, Any]],
    property_id: int,
) -> None:
    """Restore a soft-deleted property by clearing deleted_at."""
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE property
            SET deleted_at = NULL,
                updated_at = NOW()
            WHERE id = %s
            """,
            (property_id,),
        )


def get_property_by_id(
    conn: Connection[dict[str, Any]],
    property_id: int,
) -> dict[str, Any] | None:
    with conn.cursor() as cur:
        cur.execute("SELECT * FROM property WHERE id = %s", (property_id,))
        row = cur.fetchone()
    return dict(row) if row is not None else None


def insert_history(
    conn: Connection[dict[str, Any]],
    *,
    property_id: int,
    changed_by: int | None,
    source: str,
    batch_id: int | None,
    field: str,
    old_value: str | None,
    new_value: str | None,
    reason: str | None = None,
) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO property_history (
                property_id, changed_by, source, batch_id,
                field, old_value, new_value, reason
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                property_id,
                changed_by,
                source,
                batch_id,
                field,
                old_value,
                new_value,
                reason,
            ),
        )


def list_history_for_batch(
    conn: Connection[dict[str, Any]],
    batch_id: int,
) -> list[dict[str, Any]]:
    """Return all property_history rows written for a batch in reverse order."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, property_id, changed_by, source, batch_id,
                   field, old_value, new_value, reason
            FROM property_history
            WHERE batch_id = %s
            ORDER BY id DESC
            """,
            (batch_id,),
        )
        return [dict(r) for r in cur.fetchall()]
