"""Pydantic schemas for admin-only plot endpoints."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Generic, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class PaginatedResponse(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


class PlotSummary(BaseModel):
    """C3 admin list item for map hover and client-side search."""

    id: int
    plot_key: str | None
    plot: str | None
    road: str | None
    avenue: str | None
    land_owner: str | None
    is_joint: bool
    joint_members: list[str]


class PlotRow(BaseModel):
    """Paginated plot list row for the admin table."""

    id: int
    plot_key: str | None
    plot: str | None
    name: str | None
    road: str | None
    avenue: str | None
    is_joint: bool
    status_flags: list[str]
    deleted_at: datetime | None


class PlotDetail(BaseModel):
    """C3 full plot detail with effective values, raw values, and overrides."""

    id: int
    plot_key: str | None
    plot: str | None
    road: str | None
    avenue: str | None
    owners_flat: str | None
    name: str | None
    phone: str | None
    email: str | None
    floors: str | None
    apartments: str | None
    joint_flag: str | None
    joining_plots: str | None
    is_joint: bool
    joint_members: list[str]
    status_flags: list[str]
    raw: dict[str, Any]
    overrides: dict[str, Any]
    source: str
    deleted_at: datetime | None
    updated_at: datetime
    has_geometry: bool


class PlotHistoryItem(BaseModel):
    id: int
    property_id: int
    changed_by: int | None
    source: str
    batch_id: int | None
    field: str
    old_value: str | None
    new_value: str | None
    reason: str | None
    changed_at: datetime


class PlotCreateRequest(BaseModel):
    plot: str | None = None
    road: str | None = None
    avenue: str | None = None
    owners_flat: str | None = None
    name: str | None = None
    phone: str | None = None
    email: str | None = None
    floors: str | int | None = None
    apartments: str | int | None = None
    joint_flag: str | None = None
    joining_plots: str | None = None
    plot_key: str | None = None
    joint_members: list[str] | None = None
    reason: str | None = Field(default=None, max_length=200)


class PlotPatchRequest(BaseModel):
    set: dict[str, Any] = Field(default_factory=dict)
    revert: list[str] = Field(default_factory=list)
    reason: str | None = Field(default=None, max_length=200)


class PlotDeleteRequest(BaseModel):
    reason: str = Field(..., min_length=1, max_length=200)
