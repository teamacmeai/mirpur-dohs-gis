"""Admin-only plots and map endpoints mounted on admin_router (C3)."""

from __future__ import annotations

import gzip
import json
from typing import Annotated, Any

from fastapi import Depends, Query, Request, Response
from psycopg import Connection

from app.api.deps import admin_router, require_admin
from app.db import get_conn
from app.repositories.admin_users import AdminUser
from app.schemas.plots import (
    PaginatedResponse,
    PlotCreateRequest,
    PlotDeleteRequest,
    PlotDetail,
    PlotHistoryItem,
    PlotPatchRequest,
    PlotRow,
    PlotSummary,
)
from app.services import plots as plots_service


@admin_router.get("/plots/summary", response_model=list[PlotSummary])
def get_plots_summary(
    request: Request,
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
) -> Response:
    items = plots_service.get_summary_list(conn)
    payload = json.dumps([item.model_dump(mode="json") for item in items]).encode("utf-8")
    accept_encoding = request.headers.get("accept-encoding", "")
    if "gzip" in accept_encoding.lower():
        compressed = gzip.compress(payload)
        return Response(
            content=compressed,
            media_type="application/json",
            headers={"Content-Encoding": "gzip", "Vary": "Accept-Encoding"},
        )
    return Response(content=payload, media_type="application/json")


@admin_router.get("/plots", response_model=PaginatedResponse[PlotRow])
def list_plots(
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
    q: str | None = Query(default=None),
    status: str = Query(default="active"),
    issue: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
) -> PaginatedResponse[PlotRow]:
    return plots_service.list_plots(
        conn, q=q, status=status, issue=issue, page=page, page_size=page_size
    )


@admin_router.get("/plots/{property_id}", response_model=PlotDetail)
def get_plot(
    property_id: int,
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
) -> PlotDetail:
    return plots_service.get_plot_detail(conn, property_id)


@admin_router.get("/plots/{property_id}/history", response_model=PaginatedResponse[PlotHistoryItem])
def get_plot_history(
    property_id: int,
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
) -> PaginatedResponse[PlotHistoryItem]:
    return plots_service.get_plot_history(conn, property_id, page=page, page_size=page_size)


@admin_router.get("/map/plots")
def get_map_plots(
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
) -> dict[str, Any]:
    """Return C4 FeatureCollection with properties { id, plot_key } only."""
    return plots_service.get_map_plots(conn)


@admin_router.post("/plots", response_model=PlotDetail, status_code=201)
def create_plot(
    payload: PlotCreateRequest,
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
    admin: Annotated[AdminUser, Depends(require_admin)],
) -> PlotDetail:
    return plots_service.create_manual_plot(conn, payload, admin_user_id=admin.id)


@admin_router.patch("/plots/{property_id}", response_model=PlotDetail)
def update_plot(
    property_id: int,
    payload: PlotPatchRequest,
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
    admin: Annotated[AdminUser, Depends(require_admin)],
) -> PlotDetail:
    return plots_service.patch_plot(conn, property_id, payload, admin_user_id=admin.id)


@admin_router.delete("/plots/{property_id}", response_model=PlotDetail)
def delete_plot(
    property_id: int,
    payload: PlotDeleteRequest,
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
    admin: Annotated[AdminUser, Depends(require_admin)],
) -> PlotDetail:
    return plots_service.soft_delete_plot(
        conn, property_id, reason=payload.reason, admin_user_id=admin.id
    )


@admin_router.post("/plots/{property_id}/restore", response_model=PlotDetail)
def restore_plot(
    property_id: int,
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
    admin: Annotated[AdminUser, Depends(require_admin)],
) -> PlotDetail:
    return plots_service.restore_plot(conn, property_id, admin_user_id=admin.id)
