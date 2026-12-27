"""Stage an uploaded Excel workbook into import_* tables without touching property."""

from __future__ import annotations

import hashlib
import json
from typing import Any

from psycopg import Connection

from app.domain.rowmodel import RawRow, assign_identities, derive
from app.repositories import imports as imports_repo
from app.repositories import properties_read
from app.services.diff import RAW_FIELDS, compute_diff
from app.services.xlsx_reader import read_xlsx_bytes


def _raw_row_to_db_dict(row: RawRow) -> dict[str, str | None]:
    return {
        "raw_plot": row.raw_plot,
        "raw_road": row.raw_road,
        "raw_avenue": row.raw_avenue,
        "raw_owners_flat": row.raw_owners_flat,
        "raw_name": row.raw_name,
        "raw_phone": row.raw_phone,
        "raw_email": row.raw_email,
        "raw_floors": row.raw_floors,
        "raw_apartments": row.raw_apartments,
        "raw_joint_flag": row.raw_joint_plot,
        "raw_joining_plots": row.raw_joining_plots,
    }


def _compute_row_hash(raw_dict: dict[str, str | None]) -> str:
    payload = [raw_dict[f] for f in RAW_FIELDS]
    return hashlib.sha256(json.dumps(payload, separators=(",", ":")).encode("utf-8")).hexdigest()


def stage_import(
    conn: Connection[dict[str, Any]],
    *,
    filename: str,
    data: bytes,
    created_by: int,
    max_upload_mb: int = 10,
) -> dict[str, Any]:
    """Parse, derive, diff, and stage an import batch in previewed status."""
    parse_result = read_xlsx_bytes(filename, data, max_upload_mb=max_upload_mb)
    file_sha256 = hashlib.sha256(data).hexdigest()

    derived_rows = [derive(r) for r in parse_result.rows]
    assign_identities(derived_rows)

    staged_rows: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = list(parse_result.warnings)

    for d in derived_rows:
        raw_dict = _raw_row_to_db_dict(d.row)
        staged_rows.append(
            {
                "row_number": d.row.row_number,
                **raw_dict,
                "identity_key": d.identity_key,
                "plot_key": d.plot_key,
                "row_hash": _compute_row_hash(raw_dict),
            }
        )
        for code in d.warnings:
            warnings.append(
                {
                    "row_number": d.row.row_number,
                    "code": code,
                    "field": None,
                    "message": f"Validation warning: {code}",
                }
            )

    existing_props = properties_read.list_all_for_diff(conn)
    diff_result = compute_diff(staged_rows, existing_props)

    last_applied = imports_repo.get_last_applied_batch(conn)
    identical_to_last_applied = bool(
        last_applied is not None and last_applied.get("file_sha256") == file_sha256
    )

    warning_counts: dict[str, int] = {}
    for w in warnings:
        code = str(w["code"])
        warning_counts[code] = warning_counts.get(code, 0) + 1

    summary: dict[str, Any] = {
        "counts": diff_result.counts,
        "warning_counts": warning_counts,
        "identical_to_last_applied": identical_to_last_applied,
    }

    batch = imports_repo.create_batch(
        conn,
        filename=filename,
        file_sha256=file_sha256,
        row_count=len(staged_rows),
        status="previewed",
        created_by=created_by,
        diff_hash=diff_result.diff_hash,
        summary=summary,
    )
    batch_id = int(batch["id"])
    imports_repo.insert_import_rows(conn, batch_id, staged_rows)
    imports_repo.insert_import_warnings(conn, batch_id, warnings)

    return batch
