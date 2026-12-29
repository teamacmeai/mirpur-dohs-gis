"""Service layer for admin-only plot reads, manual creation, edits, and soft delete/restore."""

from __future__ import annotations

import json
from collections.abc import Mapping
from typing import Any
from uuid import uuid4

from psycopg import Connection

from app.domain.plot_key import normalize_plot_key
from app.errors import AppError
from app.repositories import plot_geometry as geom_repo
from app.repositories import plots as plots_repo
from app.repositories import properties_write
from app.schemas.plots import (
    PaginatedResponse,
    PlotCreateRequest,
    PlotDetail,
    PlotHistoryItem,
    PlotPatchRequest,
    PlotRow,
    PlotSummary,
)
from app.services.property_write import recompute_property

MAX_TEXT_LEN = 200

EDITABLE_TEXT_FIELDS: frozenset[str] = frozenset(
    {
        "plot",
        "road",
        "avenue",
        "owners_flat",
        "name",
        "phone",
        "email",
        "joint_flag",
        "joining_plots",
    }
)
EDITABLE_INT_FIELDS: frozenset[str] = frozenset({"floors", "apartments"})
EDITABLE_FIELDS: frozenset[str] = (
    EDITABLE_TEXT_FIELDS | EDITABLE_INT_FIELDS | {"plot_key", "joint_members"}
)

_RAW_FIELD_TO_COL: dict[str, str] = {
    "plot": "raw_plot",
    "road": "raw_road",
    "avenue": "raw_avenue",
    "owners_flat": "raw_owners_flat",
    "name": "raw_name",
    "phone": "raw_phone",
    "email": "raw_email",
    "floors": "raw_floors",
    "apartments": "raw_apartments",
    "joint_flag": "raw_joint_flag",
    "joining_plots": "raw_joining_plots",
}


def _to_history_str(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, list | dict):
        return json.dumps(value, sort_keys=True)
    return str(value)


def _effective_fields(row: Mapping[str, Any]) -> dict[str, Any]:
    overrides = row.get("overrides") if isinstance(row.get("overrides"), Mapping) else {}
    eff: dict[str, Any] = {}
    for field_name, raw_col in _RAW_FIELD_TO_COL.items():
        if field_name in overrides:
            eff[field_name] = overrides[field_name]
        else:
            eff[field_name] = row.get(raw_col)

    eff["plot_key"] = overrides["plot_key"] if "plot_key" in overrides else row.get("plot_key")
    eff["is_joint"] = (
        bool(overrides["is_joint"]) if "is_joint" in overrides else bool(row.get("is_joint"))
    )
    eff["joint_members"] = (
        list(overrides["joint_members"])
        if "joint_members" in overrides and overrides["joint_members"] is not None
        else list(row.get("joint_members") or [])
    )
    return eff


def _raw_fields(row: Mapping[str, Any]) -> dict[str, Any]:
    return {field_name: row.get(raw_col) for field_name, raw_col in _RAW_FIELD_TO_COL.items()}


def _to_summary(row: Mapping[str, Any]) -> PlotSummary:
    eff = _effective_fields(row)
    return PlotSummary(
        id=int(row["id"]),
        plot_key=eff["plot_key"],
        plot=eff["plot"],
        road=eff["road"],
        avenue=eff["avenue"],
        land_owner=eff["name"],
        is_joint=eff["is_joint"],
        joint_members=eff["joint_members"],
    )


def _to_plot_row(row: Mapping[str, Any]) -> PlotRow:
    eff = _effective_fields(row)
    return PlotRow(
        id=int(row["id"]),
        plot_key=eff["plot_key"],
        plot=eff["plot"],
        name=eff["name"],
        road=eff["road"],
        avenue=eff["avenue"],
        is_joint=eff["is_joint"],
        status_flags=list(row.get("status_flags") or []),
        deleted_at=row.get("deleted_at"),
    )


def _to_detail(row: Mapping[str, Any], *, has_geometry: bool) -> PlotDetail:
    eff = _effective_fields(row)
    overrides = dict(row["overrides"]) if isinstance(row.get("overrides"), Mapping) else {}
    return PlotDetail(
        id=int(row["id"]),
        plot_key=eff["plot_key"],
        plot=eff["plot"],
        road=eff["road"],
        avenue=eff["avenue"],
        owners_flat=eff["owners_flat"],
        name=eff["name"],
        phone=eff["phone"],
        email=eff["email"],
        floors=eff["floors"],
        apartments=eff["apartments"],
        joint_flag=eff["joint_flag"],
        joining_plots=eff["joining_plots"],
        is_joint=eff["is_joint"],
        joint_members=eff["joint_members"],
        status_flags=list(row.get("status_flags") or []),
        raw=_raw_fields(row),
        overrides=overrides,
        source=str(row["source"]),
        deleted_at=row.get("deleted_at"),
        updated_at=row["updated_at"],
        has_geometry=has_geometry,
    )


def _validate_field_value(field_name: str, value: Any) -> Any:
    if field_name not in EDITABLE_FIELDS:
        raise AppError(400, "VALIDATION_ERROR", f"Field '{field_name}' is not editable.")

    if value is None:
        return None

    if field_name in EDITABLE_TEXT_FIELDS:
        if not isinstance(value, str):
            raise AppError(400, "VALIDATION_ERROR", f"Field '{field_name}' must be text.")
        if len(value) > MAX_TEXT_LEN:
            raise AppError(
                400,
                "VALIDATION_ERROR",
                f"Field '{field_name}' must be at most {MAX_TEXT_LEN} characters.",
            )
        return value

    if field_name in EDITABLE_INT_FIELDS:
        if isinstance(value, bool):
            raise AppError(
                400, "VALIDATION_ERROR", f"Field '{field_name}' must be a non-negative integer."
            )
        if isinstance(value, int):
            if value < 0:
                raise AppError(
                    400, "VALIDATION_ERROR", f"Field '{field_name}' must be a non-negative integer."
                )
            return str(value)
        if isinstance(value, str):
            stripped = value.strip()
            if stripped == "":
                return None
            if not stripped.isdigit():
                raise AppError(
                    400, "VALIDATION_ERROR", f"Field '{field_name}' must be a non-negative integer."
                )
            return str(int(stripped))
        raise AppError(
            400, "VALIDATION_ERROR", f"Field '{field_name}' must be a non-negative integer."
        )

    if field_name == "plot_key":
        if not isinstance(value, str):
            raise AppError(400, "VALIDATION_ERROR", "plot_key must be text or null.")
        stripped = value.strip()
        if stripped == "":
            return None
        normalized, warning = normalize_plot_key(stripped)
        if warning is not None or normalized is None:
            raise AppError(400, "VALIDATION_ERROR", "plot_key does not match expected format.")
        return normalized

    if field_name == "joint_members":
        if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
            raise AppError(400, "VALIDATION_ERROR", "joint_members must be a list of strings.")
        for item in value:
            if len(item) > MAX_TEXT_LEN:
                raise AppError(
                    400,
                    "VALIDATION_ERROR",
                    f"Each joint_members item must be at most {MAX_TEXT_LEN} characters.",
                )
        return list(value)

    return value


def get_summary_list(conn: Connection[dict[str, Any]]) -> list[PlotSummary]:
    rows = plots_repo.list_active_summaries(conn)
    return [_to_summary(r) for r in rows]


def list_plots(
    conn: Connection[dict[str, Any]],
    *,
    q: str | None,
    status: str,
    issue: str | None,
    page: int,
    page_size: int,
) -> PaginatedResponse[PlotRow]:
    if status not in {"active", "deleted", "all"}:
        raise AppError(400, "VALIDATION_ERROR", "status must be active, deleted, or all.")
    rows, total = plots_repo.search_plots(
        conn,
        q=q,
        status=status,
        issue=issue,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse[PlotRow](
        items=[_to_plot_row(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


def get_map_plots(conn: Connection[dict[str, Any]]) -> dict[str, Any]:
    features = geom_repo.list_map_features(conn)
    return {"type": "FeatureCollection", "features": features}


def get_plot_detail(conn: Connection[dict[str, Any]], property_id: int) -> PlotDetail:
    row = plots_repo.get_plot_by_id(conn, property_id)
    if row is None:
        raise AppError(404, "NOT_FOUND", "Plot not found.")
    has_geom = plots_repo.has_geometry(conn, property_id)
    return _to_detail(row, has_geometry=has_geom)


def get_plot_history(
    conn: Connection[dict[str, Any]],
    property_id: int,
    *,
    page: int,
    page_size: int,
) -> PaginatedResponse[PlotHistoryItem]:
    if plots_repo.get_plot_by_id(conn, property_id) is None:
        raise AppError(404, "NOT_FOUND", "Plot not found.")
    rows, total = plots_repo.list_history(conn, property_id, page=page, page_size=page_size)
    return PaginatedResponse[PlotHistoryItem](
        items=[PlotHistoryItem(**r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


def create_manual_plot(
    conn: Connection[dict[str, Any]],
    payload: PlotCreateRequest,
    *,
    admin_user_id: int,
) -> PlotDetail:
    raw_input = payload.model_dump(exclude={"reason"}, exclude_none=True)
    overrides: dict[str, Any] = {}
    for field_name, value in raw_input.items():
        overrides[field_name] = _validate_field_value(field_name, value)

    candidate_row: dict[str, Any] = {
        "raw_plot": overrides.get("plot"),
        "raw_joint_flag": overrides.get("joint_flag"),
        "raw_joining_plots": overrides.get("joining_plots"),
        "raw_owners_flat": overrides.get("owners_flat"),
        "overrides": overrides,
    }
    derived = recompute_property(candidate_row)

    new_plot_key: str | None = derived["plot_key"]
    if new_plot_key and properties_write.has_active_plot_key(conn, new_plot_key):
        raise AppError(409, "CONFLICT_PLOT_KEY", "Another active plot already uses this plot key.")

    identity_key = f"MANUAL|{uuid4()}"
    created = plots_repo.insert_manual_property(
        conn,
        identity_key=identity_key,
        overrides=overrides,
        derived=derived,
    )
    eff = _effective_fields(created)
    for field_name in sorted(overrides.keys()):
        properties_write.insert_history(
            conn,
            property_id=int(created["id"]),
            changed_by=admin_user_id,
            source="admin",
            batch_id=None,
            field=field_name,
            old_value=None,
            new_value=_to_history_str(eff.get(field_name)),
            reason=payload.reason,
        )
    conn.commit()
    return _to_detail(created, has_geometry=False)


def patch_plot(
    conn: Connection[dict[str, Any]],
    property_id: int,
    payload: PlotPatchRequest,
    *,
    admin_user_id: int,
) -> PlotDetail:
    current = plots_repo.get_plot_by_id(conn, property_id)
    if current is None:
        raise AppError(404, "NOT_FOUND", "Plot not found.")

    before_eff = _effective_fields(current)
    new_overrides = (
        dict(current["overrides"]) if isinstance(current.get("overrides"), Mapping) else {}
    )

    for field_name in payload.revert:
        if field_name not in EDITABLE_FIELDS:
            raise AppError(400, "VALIDATION_ERROR", f"Field '{field_name}' is not editable.")
        new_overrides.pop(field_name, None)

    for field_name, raw_value in payload.set.items():
        new_overrides[field_name] = _validate_field_value(field_name, raw_value)

    candidate_row = {**current, "overrides": new_overrides}
    derived = recompute_property(candidate_row)

    new_plot_key: str | None = derived["plot_key"]
    if (
        current.get("deleted_at") is None
        and new_plot_key
        and properties_write.has_active_plot_key(
            conn, new_plot_key, exclude_property_id=property_id
        )
    ):
        raise AppError(409, "CONFLICT_PLOT_KEY", "Another active plot already uses this plot key.")

    updated = plots_repo.update_overrides_and_derived(
        conn,
        property_id,
        overrides=new_overrides,
        derived=derived,
    )
    after_eff = _effective_fields(updated)

    for field_name in sorted(set(before_eff.keys()) | set(after_eff.keys())):
        old_val = _to_history_str(before_eff.get(field_name))
        new_val = _to_history_str(after_eff.get(field_name))
        if old_val != new_val:
            properties_write.insert_history(
                conn,
                property_id=property_id,
                changed_by=admin_user_id,
                source="admin",
                batch_id=None,
                field=field_name,
                old_value=old_val,
                new_value=new_val,
                reason=payload.reason,
            )

    conn.commit()
    has_geom = plots_repo.has_geometry(conn, property_id)
    return _to_detail(updated, has_geometry=has_geom)


def soft_delete_plot(
    conn: Connection[dict[str, Any]],
    property_id: int,
    *,
    reason: str,
    admin_user_id: int,
) -> PlotDetail:
    current = plots_repo.get_plot_by_id(conn, property_id)
    if current is None:
        raise AppError(404, "NOT_FOUND", "Plot not found.")
    if current.get("deleted_at") is None:
        properties_write.soft_delete_property(conn, property_id)
        updated = plots_repo.get_plot_by_id(conn, property_id)
        assert updated is not None
        properties_write.insert_history(
            conn,
            property_id=property_id,
            changed_by=admin_user_id,
            source="admin",
            batch_id=None,
            field="deleted_at",
            old_value=None,
            new_value=updated["deleted_at"].isoformat(),
            reason=reason,
        )
        conn.commit()
        current = updated
    has_geom = plots_repo.has_geometry(conn, property_id)
    return _to_detail(current, has_geometry=has_geom)


def restore_plot(
    conn: Connection[dict[str, Any]],
    property_id: int,
    *,
    admin_user_id: int,
) -> PlotDetail:
    current = plots_repo.get_plot_by_id(conn, property_id)
    if current is None:
        raise AppError(404, "NOT_FOUND", "Plot not found.")
    if current.get("deleted_at") is not None:
        plot_key: str | None = current.get("plot_key")
        if plot_key and properties_write.has_active_plot_key(
            conn, plot_key, exclude_property_id=property_id
        ):
            raise AppError(
                409, "CONFLICT_PLOT_KEY", "Another active plot already uses this plot key."
            )
        old_deleted = current["deleted_at"].isoformat()
        properties_write.reactivate_property(conn, property_id)
        updated = plots_repo.get_plot_by_id(conn, property_id)
        assert updated is not None
        properties_write.insert_history(
            conn,
            property_id=property_id,
            changed_by=admin_user_id,
            source="admin",
            batch_id=None,
            field="deleted_at",
            old_value=old_deleted,
            new_value=None,
            reason=None,
        )
        conn.commit()
        current = updated
    has_geom = plots_repo.has_geometry(conn, property_id)
    return _to_detail(current, has_geometry=has_geom)
