"""DB integration tests for PH-06: import apply, discard, undo, and history."""

from __future__ import annotations

import io
import os
from collections.abc import Generator
from datetime import UTC, datetime
from typing import Any

import openpyxl
import psycopg
import pytest
from psycopg.rows import dict_row

from app.errors import AppError
from app.repositories import imports as imports_repo
from app.repositories import properties_read
from app.repositories import properties_write as props_write
from app.services.diff import compute_diff
from app.services.import_apply import apply_import, discard_import, undo_import
from app.services.import_stage import stage_import

TEST_DB_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql://dohs_test:dohs_test_password@db_test:5432/mirpur_dohs_test",
)

HEADERS = [
    "plot",
    "road",
    "Avenue",
    "owners flat",
    "name",
    "phone",
    "email",
    "floors",
    "apartments",
    "joint plot?",
    "Joining plots",
]


def _make_xlsx(rows: list[list[Any]]) -> bytes:
    wb = openpyxl.Workbook()
    wb.properties.created = datetime(2025, 1, 1, 0, 0, 0, tzinfo=UTC)
    wb.properties.modified = datetime(2025, 1, 1, 0, 0, 0, tzinfo=UTC)
    ws = wb.active
    assert ws is not None
    ws.append(HEADERS)
    for r in rows:
        ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


@pytest.fixture()
def db_conn() -> Generator[psycopg.Connection[dict[str, Any]], None, None]:
    conn = psycopg.connect(TEST_DB_URL, row_factory=dict_row, autocommit=False)
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                TRUNCATE TABLE property_history, plot_geometry, property,
                               import_warning, import_row, import_batch, admin_user
                RESTART IDENTITY CASCADE
                """
            )
            cur.execute(
                """
                INSERT INTO admin_user (username, password_hash, role, is_active)
                VALUES ('testadmin', 'not-a-real-hash', 'admin', TRUE)
                RETURNING id
                """
            )
            row = cur.fetchone()
            assert row is not None
        conn.commit()
        yield conn
    finally:
        conn.rollback()
        conn.close()


def _admin_id(conn: psycopg.Connection[dict[str, Any]]) -> int:
    with conn.cursor() as cur:
        cur.execute("SELECT id FROM admin_user WHERE username = 'testadmin'")
        row = cur.fetchone()
        assert row is not None
        return int(row["id"])


def _snapshot_properties(conn: psycopg.Connection[dict[str, Any]]) -> list[dict[str, Any]]:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT identity_key, source, plot_key_derived, plot_key,
                   raw_plot, raw_road, raw_avenue, raw_owners_flat, raw_name,
                   raw_phone, raw_email, raw_floors, raw_apartments,
                   raw_joint_flag, raw_joining_plots,
                   is_joint, joint_members, status_flags,
                   overrides, search_text, deleted_at IS NOT NULL AS is_deleted
            FROM property
            ORDER BY identity_key ASC
            """
        )
        return [dict(r) for r in cur.fetchall()]


def _stage_and_diff(
    conn: psycopg.Connection[dict[str, Any]],
    rows: list[list[Any]],
    admin_id: int,
    filename: str = "synthetic.xlsx",
) -> tuple[dict[str, Any], str]:
    data = _make_xlsx(rows)
    batch = stage_import(conn, filename=filename, data=data, created_by=admin_id)
    staged = imports_repo.get_import_rows_for_batch(conn, int(batch["id"]))
    diff = compute_diff(staged, properties_read.list_all_for_diff(conn))
    return batch, diff.diff_hash


@pytest.mark.db
def test_apply_idempotent_and_history(db_conn: psycopg.Connection[dict[str, Any]]) -> None:
    admin_id = _admin_id(db_conn)
    rows = [
        [
            "101", "Road 1", "Ave 1", "01-0101", "Owner Alpha",
            "01700000001", "a@example.test", "6", "12", "No", None,
        ],
        [
            "102", "Road 2", "Ave 1", "01-0102", "Owner Beta",
            "01700000002", "b@example.test", "5", "10", "Yes", "103",
        ],
    ]
    batch1, hash1 = _stage_and_diff(db_conn, rows, admin_id)
    applied1 = apply_import(db_conn, int(batch1["id"]), confirm_diff_hash=hash1, actor_id=admin_id)
    db_conn.commit()

    assert applied1["status"] == "applied"
    assert applied1["summary"]["applied"]["added"] == 2

    with db_conn.cursor() as cur:
        cur.execute("SELECT field FROM property_history WHERE batch_id = %s", (batch1["id"],))
        hist1 = [r["field"] for r in cur.fetchall()]
    assert hist1 == ["__created__", "__created__"]

    # Uploading the exact same file shows all UNCHANGED and writes zero history.
    batch2, hash2 = _stage_and_diff(db_conn, rows, admin_id)
    assert batch2["summary"]["counts"]["UNCHANGED"] == 2
    assert batch2["summary"]["identical_to_last_applied"] is True
    apply_import(db_conn, int(batch2["id"]), confirm_diff_hash=hash2, actor_id=admin_id)
    db_conn.commit()

    with db_conn.cursor() as cur:
        cur.execute(
            "SELECT COUNT(*) AS cnt FROM property_history WHERE batch_id = %s",
            (batch2["id"],),
        )
        cnt = cur.fetchone()
        assert cnt is not None and int(cnt["cnt"]) == 0


@pytest.mark.db
def test_override_and_manual_rows_survive(db_conn: psycopg.Connection[dict[str, Any]]) -> None:
    admin_id = _admin_id(db_conn)
    rows1 = [
        [
            "101", "Road 1", "Ave 1", "01-0101", "Owner Alpha",
            "01700000001", "a@example.test", "6", "12", "No", None,
        ]
    ]
    batch1, hash1 = _stage_and_diff(db_conn, rows1, admin_id)
    apply_import(db_conn, int(batch1["id"]), confirm_diff_hash=hash1, actor_id=admin_id)

    # Set an admin override on 0101 and add a manual property.
    with db_conn.cursor() as cur:
        cur.execute(
            """
            UPDATE property
            SET overrides = '{"name": "Corrected Alpha", "plot_key": "0101"}'::jsonb
            WHERE identity_key = '0101'
            """
        )
        cur.execute(
            """
            INSERT INTO property (identity_key, source, plot_key, raw_name)
            VALUES ('MANUAL|test-uuid', 'manual', '9999', 'Manual Owner')
            """
        )
    db_conn.commit()

    rows2 = [
        [
            "101", "Road 1", "Ave 1", "01-0101", "Raw Changed",
            "01700000001", "a@example.test", "6", "12", "No", None,
        ]
    ]
    batch2, hash2 = _stage_and_diff(db_conn, rows2, admin_id)
    apply_import(
        db_conn,
        int(batch2["id"]),
        confirm_diff_hash=hash2,
        deactivate_missing=True,
        actor_id=admin_id,
    )
    db_conn.commit()

    with db_conn.cursor() as cur:
        cur.execute(
            "SELECT raw_name, overrides, search_text FROM property WHERE identity_key = '0101'"
        )
        p = cur.fetchone()
        assert p is not None
        assert p["raw_name"] == "Raw Changed"
        assert p["overrides"] == {"name": "Corrected Alpha", "plot_key": "0101"}
        assert "corrected alpha" in p["search_text"]

        cur.execute("SELECT deleted_at FROM property WHERE identity_key = 'MANUAL|test-uuid'")
        m = cur.fetchone()
        assert m is not None and m["deleted_at"] is None


@pytest.mark.db
def test_deactivate_missing_off_and_on(db_conn: psycopg.Connection[dict[str, Any]]) -> None:
    admin_id = _admin_id(db_conn)
    rows1 = [
        ["101", "Road 1", "Ave 1", "01-0101", "Owner Alpha", None, None, None, None, None, None],
        ["102", "Road 2", "Ave 1", "01-0102", "Owner Beta", None, None, None, None, None, None],
    ]
    b1, h1 = _stage_and_diff(db_conn, rows1, admin_id)
    apply_import(db_conn, int(b1["id"]), confirm_diff_hash=h1, actor_id=admin_id)
    db_conn.commit()

    rows2 = [
        ["101", "Road 1", "Ave 1", "01-0101", "Owner Alpha", None, None, None, None, None, None]
    ]
    b2, h2 = _stage_and_diff(db_conn, rows2, admin_id)
    apply_import(
        db_conn, int(b2["id"]), confirm_diff_hash=h2, deactivate_missing=False, actor_id=admin_id
    )
    db_conn.commit()

    with db_conn.cursor() as cur:
        cur.execute("SELECT deleted_at FROM property WHERE identity_key = '0102'")
        r = cur.fetchone()
        assert r is not None and r["deleted_at"] is None

    b3, h3 = _stage_and_diff(db_conn, rows2, admin_id)
    apply_import(
        db_conn, int(b3["id"]), confirm_diff_hash=h3, deactivate_missing=True, actor_id=admin_id
    )
    db_conn.commit()

    with db_conn.cursor() as cur:
        cur.execute("SELECT deleted_at FROM property WHERE identity_key = '0102'")
        r = cur.fetchone()
        assert r is not None and r["deleted_at"] is not None


@pytest.mark.db
def test_stale_preview_and_outdated_batch(db_conn: psycopg.Connection[dict[str, Any]]) -> None:
    admin_id = _admin_id(db_conn)
    b1, h1 = _stage_and_diff(
        db_conn, [["101", None, None, None, "A", None, None, None, None, None, None]], admin_id
    )
    b2, h2 = _stage_and_diff(
        db_conn, [["101", None, None, None, "B", None, None, None, None, None, None]], admin_id
    )
    db_conn.commit()

    with pytest.raises(AppError) as exc:
        apply_import(db_conn, int(b1["id"]), confirm_diff_hash="bad-hash", actor_id=admin_id)
    assert exc.value.code == "STALE_PREVIEW"
    db_conn.rollback()

    apply_import(db_conn, int(b2["id"]), confirm_diff_hash=h2, actor_id=admin_id)
    db_conn.commit()

    with pytest.raises(AppError) as exc2:
        apply_import(db_conn, int(b1["id"]), confirm_diff_hash=h1, actor_id=admin_id)
    assert exc2.value.code == "OUTDATED_BATCH"
    db_conn.rollback()


@pytest.mark.db
def test_mid_apply_failure_rolls_back(
    db_conn: psycopg.Connection[dict[str, Any]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    admin_id = _admin_id(db_conn)
    rows = [
        ["101", None, None, None, "A", None, None, None, None, None, None],
        ["102", None, None, None, "B", None, None, None, None, None, None],
    ]
    b1, h1 = _stage_and_diff(db_conn, rows, admin_id)
    db_conn.commit()

    calls = 0
    real_insert = props_write.insert_property

    def failing_insert(
        conn: psycopg.Connection[dict[str, Any]], data: dict[str, Any]
    ) -> dict[str, Any]:
        nonlocal calls
        calls += 1
        if calls == 2:
            raise RuntimeError("boom")
        return real_insert(conn, data)

    monkeypatch.setattr(props_write, "insert_property", failing_insert)
    with pytest.raises(RuntimeError, match="boom"):
        apply_import(db_conn, int(b1["id"]), confirm_diff_hash=h1, actor_id=admin_id)
    db_conn.rollback()

    assert _snapshot_properties(db_conn) == []
    batch_after = imports_repo.get_batch_by_id(db_conn, int(b1["id"]))
    assert batch_after is not None and batch_after["status"] == "previewed"


@pytest.mark.db
def test_undo_restores_exact_state_and_rejects_non_latest(
    db_conn: psycopg.Connection[dict[str, Any]],
) -> None:
    admin_id = _admin_id(db_conn)
    rows1 = [
        [
            "101", "Road 1", "Ave 1", "01-0101", "Owner One",
            "01700000001", None, "4", "8", "No", None,
        ]
    ]
    b1, h1 = _stage_and_diff(db_conn, rows1, admin_id)
    apply_import(db_conn, int(b1["id"]), confirm_diff_hash=h1, actor_id=admin_id)
    db_conn.commit()

    snap_before = _snapshot_properties(db_conn)

    rows2 = [
        [
            "101", "Road 1", "Ave 1", "01-0101", "Owner Modified",
            "01700000009", None, "4", "8", "No", None,
        ],
        ["102", "Road 2", "Ave 1", "01-0102", "Owner New", None, None, "5", "10", "No", None],
    ]
    b2, h2 = _stage_and_diff(db_conn, rows2, admin_id)
    apply_import(db_conn, int(b2["id"]), confirm_diff_hash=h2, actor_id=admin_id)
    db_conn.commit()

    undone = undo_import(db_conn, int(b2["id"]), actor_id=admin_id)
    db_conn.commit()
    assert undone["status"] == "undone"

    snap_after = _snapshot_properties(db_conn)
    by_key_before = {r["identity_key"]: r for r in snap_before}
    by_key_after = {r["identity_key"]: r for r in snap_after}
    assert by_key_after["0101"] == by_key_before["0101"]
    assert by_key_after["0102"]["is_deleted"] is True

    # Repeated undo rejected with 409 OUTDATED_BATCH.
    with pytest.raises(AppError) as exc:
        undo_import(db_conn, int(b2["id"]), actor_id=admin_id)
    assert exc.value.code == "OUTDATED_BATCH"
    db_conn.rollback()

    # Older batch cannot be undone.
    b3, h3 = _stage_and_diff(db_conn, rows1, admin_id)
    apply_import(db_conn, int(b3["id"]), confirm_diff_hash=h3, actor_id=admin_id)
    db_conn.commit()
    with pytest.raises(AppError) as exc2:
        undo_import(db_conn, int(b1["id"]), actor_id=admin_id)
    assert exc2.value.code == "OUTDATED_BATCH"
    db_conn.rollback()


@pytest.mark.db
def test_discard_previewed_only(db_conn: psycopg.Connection[dict[str, Any]]) -> None:
    admin_id = _admin_id(db_conn)
    b1, _ = _stage_and_diff(
        db_conn, [["101", None, None, None, "A", None, None, None, None, None, None]], admin_id
    )
    db_conn.commit()

    discarded = discard_import(db_conn, int(b1["id"]))
    db_conn.commit()
    assert discarded["status"] == "discarded"

    with pytest.raises(AppError) as exc:
        discard_import(db_conn, int(b1["id"]))
    assert exc.value.code == "OUTDATED_BATCH"
    db_conn.rollback()
