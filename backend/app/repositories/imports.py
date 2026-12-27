"""Repository for import_batch, import_row, and import_warning tables."""

from __future__ import annotations

import json
from typing import Any

from psycopg import Connection


def create_batch(
    conn: Connection[dict[str, Any]],
    *,
    filename: str,
    file_sha256: str,
    row_count: int,
    status: str,
    created_by: int,
    diff_hash: str | None,
    summary: dict[str, Any],
) -> dict[str, Any]:
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO import_batch (
                filename, file_sha256, row_count, status, created_by, diff_hash, summary
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb)
            RETURNING id, filename, file_sha256, row_count, status, created_by,
                      created_at, applied_at, diff_hash, summary
            """,
            (
                filename,
                file_sha256,
                row_count,
                status,
                created_by,
                diff_hash,
                json.dumps(summary),
            ),
        )
        row = cur.fetchone()
    assert row is not None
    return dict(row)


def insert_import_rows(
    conn: Connection[dict[str, Any]],
    batch_id: int,
    rows: list[dict[str, Any]],
) -> None:
    if not rows:
        return
    with conn.cursor() as cur:
        cur.executemany(
            """
            INSERT INTO import_row (
                batch_id, row_number,
                raw_plot, raw_road, raw_avenue, raw_owners_flat, raw_name,
                raw_phone, raw_email, raw_floors, raw_apartments,
                raw_joint_flag, raw_joining_plots,
                identity_key, plot_key, row_hash
            )
            VALUES (
                %(batch_id)s, %(row_number)s,
                %(raw_plot)s, %(raw_road)s, %(raw_avenue)s, %(raw_owners_flat)s, %(raw_name)s,
                %(raw_phone)s, %(raw_email)s, %(raw_floors)s, %(raw_apartments)s,
                %(raw_joint_flag)s, %(raw_joining_plots)s,
                %(identity_key)s, %(plot_key)s, %(row_hash)s
            )
            """,
            [{**row, "batch_id": batch_id} for row in rows],
        )


def insert_import_warnings(
    conn: Connection[dict[str, Any]],
    batch_id: int,
    warnings: list[dict[str, Any]],
) -> None:
    if not warnings:
        return
    with conn.cursor() as cur:
        cur.executemany(
            """
            INSERT INTO import_warning (batch_id, row_number, code, field, message)
            VALUES (%(batch_id)s, %(row_number)s, %(code)s, %(field)s, %(message)s)
            """,
            [{**w, "batch_id": batch_id} for w in warnings],
        )


def get_last_applied_batch(conn: Connection[dict[str, Any]]) -> dict[str, Any] | None:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, filename, file_sha256, row_count, status, created_by,
                   created_at, applied_at, diff_hash, summary
            FROM import_batch
            WHERE status = 'applied'
            ORDER BY applied_at DESC NULLS LAST, id DESC
            LIMIT 1
            """
        )
        row = cur.fetchone()
    return dict(row) if row is not None else None


def get_batch_by_id(conn: Connection[dict[str, Any]], batch_id: int) -> dict[str, Any] | None:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, filename, file_sha256, row_count, status, created_by,
                   created_at, applied_at, diff_hash, summary
            FROM import_batch
            WHERE id = %s
            """,
            (batch_id,),
        )
        row = cur.fetchone()
    return dict(row) if row is not None else None


def list_batches(
    conn: Connection[dict[str, Any]],
    *,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[dict[str, Any]], int]:
    with conn.cursor() as cur:
        cur.execute("SELECT COUNT(*) AS cnt FROM import_batch")
        count_row = cur.fetchone()
        total = int(count_row["cnt"]) if count_row else 0
        cur.execute(
            """
            SELECT id, filename, file_sha256, row_count, status, created_by,
                   created_at, applied_at, diff_hash, summary
            FROM import_batch
            ORDER BY created_at DESC, id DESC
            LIMIT %s OFFSET %s
            """,
            (limit, offset),
        )
        items = [dict(r) for r in cur.fetchall()]
    return items, total


def acquire_import_lock(conn: Connection[dict[str, Any]]) -> None:
    """Acquire a transaction-scoped advisory lock serializing apply/undo operations."""
    with conn.cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(%s)", (482019374,))


def update_batch_status(
    conn: Connection[dict[str, Any]],
    batch_id: int,
    *,
    status: str,
    summary: dict[str, Any] | None = None,
    set_applied_at: bool = False,
) -> dict[str, Any]:
    with conn.cursor() as cur:
        if summary is not None and set_applied_at:
            cur.execute(
                """
                UPDATE import_batch
                SET status = %s,
                    summary = %s::jsonb,
                    applied_at = NOW()
                WHERE id = %s
                RETURNING id, filename, file_sha256, row_count, status, created_by,
                          created_at, applied_at, diff_hash, summary
                """,
                (status, json.dumps(summary), batch_id),
            )
        elif summary is not None:
            cur.execute(
                """
                UPDATE import_batch
                SET status = %s,
                    summary = %s::jsonb
                WHERE id = %s
                RETURNING id, filename, file_sha256, row_count, status, created_by,
                          created_at, applied_at, diff_hash, summary
                """,
                (status, json.dumps(summary), batch_id),
            )
        else:
            cur.execute(
                """
                UPDATE import_batch
                SET status = %s
                WHERE id = %s
                RETURNING id, filename, file_sha256, row_count, status, created_by,
                          created_at, applied_at, diff_hash, summary
                """,
                (status, batch_id),
            )
        row = cur.fetchone()
    assert row is not None
    return dict(row)


def get_import_rows_for_batch(
    conn: Connection[dict[str, Any]],
    batch_id: int,
) -> list[dict[str, Any]]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT row_number,
                   raw_plot, raw_road, raw_avenue, raw_owners_flat, raw_name,
                   raw_phone, raw_email, raw_floors, raw_apartments,
                   raw_joint_flag, raw_joining_plots,
                   identity_key, plot_key, row_hash
            FROM import_row
            WHERE batch_id = %s
            ORDER BY row_number ASC
            """,
            (batch_id,),
        )
        return [dict(r) for r in cur.fetchall()]


def get_warning_counts_by_code(
    conn: Connection[dict[str, Any]],
    batch_id: int,
) -> dict[str, int]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT code, COUNT(*) AS cnt
            FROM import_warning
            WHERE batch_id = %s
            GROUP BY code
            ORDER BY code ASC
            """,
            (batch_id,),
        )
        return {str(r["code"]): int(r["cnt"]) for r in cur.fetchall()}


def list_warnings(
    conn: Connection[dict[str, Any]],
    batch_id: int,
    *,
    code: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[dict[str, Any]], int]:
    with conn.cursor() as cur:
        if code:
            cur.execute(
                "SELECT COUNT(*) AS cnt FROM import_warning WHERE batch_id = %s AND code = %s",
                (batch_id, code),
            )
            count_row = cur.fetchone()
            total = int(count_row["cnt"]) if count_row else 0
            cur.execute(
                """
                SELECT id, batch_id, row_number, code, field, message
                FROM import_warning
                WHERE batch_id = %s AND code = %s
                ORDER BY COALESCE(row_number, 0) ASC, id ASC
                LIMIT %s OFFSET %s
                """,
                (batch_id, code, limit, offset),
            )
        else:
            cur.execute(
                "SELECT COUNT(*) AS cnt FROM import_warning WHERE batch_id = %s",
                (batch_id,),
            )
            count_row = cur.fetchone()
            total = int(count_row["cnt"]) if count_row else 0
            cur.execute(
                """
                SELECT id, batch_id, row_number, code, field, message
                FROM import_warning
                WHERE batch_id = %s
                ORDER BY COALESCE(row_number, 0) ASC, id ASC
                LIMIT %s OFFSET %s
                """,
                (batch_id, limit, offset),
            )
        items = [dict(r) for r in cur.fetchall()]
    return items, total
