"""Apply, discard, and undo Excel import batches atomically."""

from __future__ import annotations

from typing import Any

from psycopg import Connection

from app.errors import AppError
from app.repositories import imports as imports_repo
from app.repositories import properties_read
from app.repositories import properties_write as props_write
from app.services.diff import RAW_FIELDS, compute_diff
from app.services.property_write import recompute_property


def _resolve_collision_safe_plot_key(
    conn: Connection[dict[str, Any]],
    batch_id: int,
    *,
    desired_plot_key: str | None,
    row_number: int | None,
    exclude_property_id: int | None,
) -> tuple[str | None, bool]:
    """Return (plot_key, had_collision). Nulls out colliding plot_key and records warning."""
    if desired_plot_key is None:
        return None, False
    if props_write.has_active_plot_key(
        conn, desired_plot_key, exclude_property_id=exclude_property_id
    ):
        imports_repo.insert_import_warnings(
            conn,
            batch_id,
            [
                {
                    "row_number": row_number,
                    "code": "PLOT_DUPLICATE",
                    "field": "plot_key",
                    "message": "Plot number already belongs to an active property.",
                }
            ],
        )
        return None, True
    return desired_plot_key, False


def apply_import(
    conn: Connection[dict[str, Any]],
    batch_id: int,
    *,
    confirm_diff_hash: str,
    deactivate_missing: bool = False,
    actor_id: int,
) -> dict[str, Any]:
    """Apply a previewed import batch inside a single locked transaction."""
    imports_repo.acquire_import_lock(conn)

    batch = imports_repo.get_batch_by_id(conn, batch_id)
    if batch is None:
        raise AppError(404, "NOT_FOUND", "Import batch not found.")

    if batch["status"] != "previewed":
        raise AppError(409, "OUTDATED_BATCH", "Only a previewed batch can be applied.")

    last_applied = imports_repo.get_last_applied_batch(conn)
    if last_applied is not None and int(batch["id"]) < int(last_applied["id"]):
        raise AppError(
            409,
            "OUTDATED_BATCH",
            "This batch is older than the latest applied batch.",
        )

    staged_rows = imports_repo.get_import_rows_for_batch(conn, batch_id)
    existing_props = properties_read.list_all_for_diff(conn)
    diff_result = compute_diff(staged_rows, existing_props)

    if diff_result.diff_hash != confirm_diff_hash:
        raise AppError(
            409,
            "STALE_PREVIEW",
            "The data changed since this preview was created. Please review again.",
        )

    staged_by_identity = {str(r["identity_key"]): r for r in staged_rows}
    existing_by_id = {int(p["id"]): p for p in existing_props}

    applied_counts = {"added": 0, "changed": 0, "deactivated": 0, "collisions": 0}

    for item in diff_result.items:
        if item.category == "ADDED":
            row = staged_by_identity[item.identity_key]
            computed = recompute_property({**row, "overrides": {}})
            safe_plot_key, collided = _resolve_collision_safe_plot_key(
                conn,
                batch_id,
                desired_plot_key=computed["plot_key"],
                row_number=row.get("row_number"),
                exclude_property_id=None,
            )
            if collided:
                applied_counts["collisions"] += 1
            insert_data: dict[str, Any] = {
                "identity_key": item.identity_key,
                "source": "import",
                "plot_key_derived": computed["plot_key_derived"],
                "plot_key": safe_plot_key,
                **{f: row.get(f) for f in RAW_FIELDS},
                "is_joint": computed["is_joint"],
                "joint_members": computed["joint_members"],
                "status_flags": computed["status_flags"],
                "search_text": computed["search_text"],
                "last_batch_id": batch_id,
            }
            created = props_write.insert_property(conn, insert_data)
            props_write.insert_history(
                conn,
                property_id=int(created["id"]),
                changed_by=actor_id,
                source="import",
                batch_id=batch_id,
                field="__created__",
                old_value=None,
                new_value=item.identity_key,
                reason=f"import batch {batch_id}",
            )
            applied_counts["added"] += 1

        elif item.category == "CHANGED" and item.property_id is not None:
            existing = existing_by_id[item.property_id]
            if existing.get("source") != "import" or existing.get("deleted_at") is not None:
                continue
            row = staged_by_identity[item.identity_key]
            merged: dict[str, Any] = {
                **existing,
                **{f: row.get(f) for f in RAW_FIELDS},
            }
            computed = recompute_property(merged)
            safe_plot_key, collided = _resolve_collision_safe_plot_key(
                conn,
                batch_id,
                desired_plot_key=computed["plot_key"],
                row_number=row.get("row_number"),
                exclude_property_id=item.property_id,
            )
            if collided:
                applied_counts["collisions"] += 1
            update_data: dict[str, Any] = {
                "plot_key_derived": computed["plot_key_derived"],
                "plot_key": safe_plot_key,
                **{f: row.get(f) for f in RAW_FIELDS},
                "is_joint": computed["is_joint"],
                "joint_members": computed["joint_members"],
                "status_flags": computed["status_flags"],
                "search_text": computed["search_text"],
                "last_batch_id": batch_id,
            }
            props_write.update_property_from_import(conn, item.property_id, update_data)
            for field_name, change in item.changes.items():
                props_write.insert_history(
                    conn,
                    property_id=item.property_id,
                    changed_by=actor_id,
                    source="import",
                    batch_id=batch_id,
                    field=field_name,
                    old_value=change["before"],
                    new_value=change["after"],
                    reason=f"import batch {batch_id}",
                )
            applied_counts["changed"] += 1

        elif item.category == "MISSING" and deactivate_missing and item.property_id is not None:
            existing = existing_by_id[item.property_id]
            if existing.get("source") != "import" or existing.get("deleted_at") is not None:
                continue
            props_write.soft_delete_property(conn, item.property_id)
            props_write.insert_history(
                conn,
                property_id=item.property_id,
                changed_by=actor_id,
                source="import",
                batch_id=batch_id,
                field="__deleted__",
                old_value=None,
                new_value="deleted",
                reason=f"missing in import batch {batch_id}",
            )
            applied_counts["deactivated"] += 1

    existing_summary = batch.get("summary") if isinstance(batch.get("summary"), dict) else {}
    summary: dict[str, Any] = {
        **existing_summary,
        "counts": diff_result.counts,
        "applied": applied_counts,
        "deactivate_missing": deactivate_missing,
    }
    return imports_repo.update_batch_status(
        conn,
        batch_id,
        status="applied",
        summary=summary,
        set_applied_at=True,
    )


def discard_import(
    conn: Connection[dict[str, Any]],
    batch_id: int,
) -> dict[str, Any]:
    """Mark a previewed import batch as discarded."""
    batch = imports_repo.get_batch_by_id(conn, batch_id)
    if batch is None:
        raise AppError(404, "NOT_FOUND", "Import batch not found.")
    if batch["status"] != "previewed":
        raise AppError(409, "OUTDATED_BATCH", "Only a previewed batch can be discarded.")
    return imports_repo.update_batch_status(conn, batch_id, status="discarded")


def undo_import(
    conn: Connection[dict[str, Any]],
    batch_id: int,
    *,
    actor_id: int,
) -> dict[str, Any]:
    """Undo the most recently applied import batch in a single locked transaction."""
    imports_repo.acquire_import_lock(conn)

    batch = imports_repo.get_batch_by_id(conn, batch_id)
    if batch is None:
        raise AppError(404, "NOT_FOUND", "Import batch not found.")

    if batch["status"] != "applied":
        raise AppError(409, "OUTDATED_BATCH", "Only the latest applied batch can be undone.")

    last_applied = imports_repo.get_last_applied_batch(conn)
    if last_applied is None or int(last_applied["id"]) != int(batch_id):
        raise AppError(409, "OUTDATED_BATCH", "Only the latest applied batch can be undone.")

    history_rows = props_write.list_history_for_batch(conn, batch_id)
    reason = f"undo of batch {batch_id}"

    # Group raw-field restorations per property_id so derived/search_text are recomputed once.
    raw_restores: dict[int, dict[str, str | None]] = {}
    created_ids: set[int] = set()
    deleted_ids: set[int] = set()

    for h in history_rows:
        prop_id = int(h["property_id"])
        field_name = str(h["field"])
        if field_name == "__created__":
            created_ids.add(prop_id)
        elif field_name == "__deleted__":
            deleted_ids.add(prop_id)
        elif field_name in RAW_FIELDS:
            raw_restores.setdefault(prop_id, {})[field_name] = h["old_value"]

    for prop_id, changes in raw_restores.items():
        if prop_id in created_ids:
            continue
        existing = props_write.get_property_by_id(conn, prop_id)
        if existing is None or existing.get("source") != "import":
            continue
        merged = {**existing, **changes}
        computed = recompute_property(merged)
        safe_plot_key, _ = _resolve_collision_safe_plot_key(
            conn,
            batch_id,
            desired_plot_key=computed["plot_key"],
            row_number=None,
            exclude_property_id=prop_id,
        )
        update_data: dict[str, Any] = {
            "plot_key_derived": computed["plot_key_derived"],
            "plot_key": safe_plot_key,
            **{f: merged.get(f) for f in RAW_FIELDS},
            "is_joint": computed["is_joint"],
            "joint_members": computed["joint_members"],
            "status_flags": computed["status_flags"],
            "search_text": computed["search_text"],
            "last_batch_id": existing.get("last_batch_id"),
        }
        props_write.update_property_from_import(conn, prop_id, update_data)
        for field_name, old_val in changes.items():
            props_write.insert_history(
                conn,
                property_id=prop_id,
                changed_by=actor_id,
                source="import",
                batch_id=None,
                field=field_name,
                old_value=existing.get(field_name),
                new_value=old_val,
                reason=reason,
            )

    for prop_id in created_ids:
        existing = props_write.get_property_by_id(conn, prop_id)
        if existing is None or existing.get("source") != "import":
            continue
        props_write.soft_delete_property(conn, prop_id)
        props_write.insert_history(
            conn,
            property_id=prop_id,
            changed_by=actor_id,
            source="import",
            batch_id=None,
            field="__deleted__",
            old_value=None,
            new_value="deleted",
            reason=reason,
        )

    for prop_id in deleted_ids:
        existing = props_write.get_property_by_id(conn, prop_id)
        if existing is None or existing.get("source") != "import":
            continue
        props_write.reactivate_property(conn, prop_id)
        props_write.insert_history(
            conn,
            property_id=prop_id,
            changed_by=actor_id,
            source="import",
            batch_id=None,
            field="__restored__",
            old_value="deleted",
            new_value=None,
            reason=reason,
        )

    return imports_repo.update_batch_status(conn, batch_id, status="undone")
