"""Admin-only Excel import routes (mounted on admin_router)."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import Depends, File, Query, Request, UploadFile
from psycopg import Connection
from pydantic import BaseModel

from app.api.deps import admin_router, require_admin
from app.config import Settings
from app.db import get_conn, transaction
from app.errors import AppError
from app.repositories import imports as imports_repo
from app.repositories import properties_read
from app.repositories.admin_users import AdminUser
from app.services.diff import compute_diff, serialize_diff_item
from app.services.import_apply import apply_import, discard_import, undo_import
from app.services.import_stage import stage_import

VALID_CATEGORIES = frozenset({"ADDED", "CHANGED", "UNCHANGED", "MISSING", "SKIPPED_DELETED"})


class ApplyImportRequest(BaseModel):
    confirm_diff_hash: str
    deactivate_missing: bool = False


@admin_router.post("/imports", status_code=201)
async def upload_import(
    request: Request,
    file: Annotated[UploadFile, File(...)],
    admin: Annotated[AdminUser, Depends(require_admin)],
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
) -> dict[str, Any]:
    """Upload and stage an .xlsx workbook in memory (no writes to property)."""
    settings: Settings = request.app.state.settings
    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    # Read at most max_bytes + 1 so oversize uploads fail without buffering unbounded data.
    data = await file.read(max_bytes + 1)
    filename = file.filename or ""

    with transaction(conn):
        batch = stage_import(
            conn,
            filename=filename,
            data=data,
            created_by=admin.id,
            max_upload_mb=settings.MAX_UPLOAD_MB,
        )
    return batch


@admin_router.get("/imports")
def list_imports(
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
) -> dict[str, Any]:
    offset = (page - 1) * page_size
    items, total = imports_repo.list_batches(conn, limit=page_size, offset=offset)
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@admin_router.get("/imports/{batch_id}")
def get_import(
    batch_id: int,
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
) -> dict[str, Any]:
    batch = imports_repo.get_batch_by_id(conn, batch_id)
    if batch is None:
        raise AppError(404, "NOT_FOUND", "Import batch not found.")
    warning_counts = imports_repo.get_warning_counts_by_code(conn, batch_id)
    return {
        **batch,
        "warning_counts": warning_counts,
    }


@admin_router.get("/imports/{batch_id}/diff")
def get_import_diff(
    batch_id: int,
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
    category: Annotated[str | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
) -> dict[str, Any]:
    batch = imports_repo.get_batch_by_id(conn, batch_id)
    if batch is None:
        raise AppError(404, "NOT_FOUND", "Import batch not found.")

    if category is not None:
        category = category.upper()
        if category not in VALID_CATEGORIES:
            raise AppError(422, "VALIDATION_ERROR", f"Invalid diff category: {category}.")

    staged_rows = imports_repo.get_import_rows_for_batch(conn, batch_id)
    existing_props = properties_read.list_all_for_diff(conn)
    diff_result = compute_diff(staged_rows, existing_props)

    filtered = (
        [i for i in diff_result.items if i.category == category]
        if category is not None
        else diff_result.items
    )
    total = len(filtered)
    offset = (page - 1) * page_size
    page_items = [serialize_diff_item(i) for i in filtered[offset : offset + page_size]]

    return {
        "items": page_items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "diff_hash": diff_result.diff_hash,
        "counts": diff_result.counts,
    }


@admin_router.get("/imports/{batch_id}/warnings")
def get_import_warnings(
    batch_id: int,
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
    code: Annotated[str | None, Query()] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
) -> dict[str, Any]:
    batch = imports_repo.get_batch_by_id(conn, batch_id)
    if batch is None:
        raise AppError(404, "NOT_FOUND", "Import batch not found.")

    offset = (page - 1) * page_size
    items, total = imports_repo.list_warnings(
        conn, batch_id, code=code, limit=page_size, offset=offset
    )
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@admin_router.post("/imports/{batch_id}/apply")
def apply_import_route(
    batch_id: int,
    body: ApplyImportRequest,
    admin: Annotated[AdminUser, Depends(require_admin)],
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
) -> dict[str, Any]:
    with transaction(conn):
        return apply_import(
            conn,
            batch_id,
            confirm_diff_hash=body.confirm_diff_hash,
            deactivate_missing=body.deactivate_missing,
            actor_id=admin.id,
        )


@admin_router.post("/imports/{batch_id}/discard")
def discard_import_route(
    batch_id: int,
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
) -> dict[str, Any]:
    with transaction(conn):
        return discard_import(conn, batch_id)


@admin_router.post("/imports/{batch_id}/undo")
def undo_import_route(
    batch_id: int,
    admin: Annotated[AdminUser, Depends(require_admin)],
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
) -> dict[str, Any]:
    with transaction(conn):
        return undo_import(conn, batch_id, actor_id=admin.id)
