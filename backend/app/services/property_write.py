"""Shared property derivation, effective plot_key, and search text helper."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from app.domain.effective import build_search_text, effective_view
from app.domain.rowmodel import RawRow, derive


def recompute_property(row: Mapping[str, Any]) -> dict[str, Any]:
    """Recompute derived fields, effective plot_key, and search_text from raw + overrides.

    Reused by both PH-06 (import apply/undo) and PH-07 (admin edits).
    Never mutates raw_* columns or overrides.
    """
    raw = RawRow(
        row_number=int(row.get("row_number") or 1),
        raw_plot=row.get("raw_plot"),
        raw_road=row.get("raw_road"),
        raw_avenue=row.get("raw_avenue"),
        raw_owners_flat=row.get("raw_owners_flat"),
        raw_name=row.get("raw_name"),
        raw_phone=row.get("raw_phone"),
        raw_email=row.get("raw_email"),
        raw_floors=row.get("raw_floors"),
        raw_apartments=row.get("raw_apartments"),
        raw_joint_plot=row.get("raw_joint_flag"),
        raw_joining_plots=row.get("raw_joining_plots"),
    )
    derived = derive(raw)

    raw_overrides = row.get("overrides")
    overrides: Mapping[str, Any] = raw_overrides if isinstance(raw_overrides, Mapping) else {}

    effective_raw = RawRow(
        row_number=int(row.get("row_number") or 1),
        raw_plot=overrides["plot"] if "plot" in overrides else row.get("raw_plot"),
        raw_road=overrides["road"] if "road" in overrides else row.get("raw_road"),
        raw_avenue=overrides["avenue"] if "avenue" in overrides else row.get("raw_avenue"),
        raw_owners_flat=(
            overrides["owners_flat"] if "owners_flat" in overrides else row.get("raw_owners_flat")
        ),
        raw_name=overrides["name"] if "name" in overrides else row.get("raw_name"),
        raw_phone=overrides["phone"] if "phone" in overrides else row.get("raw_phone"),
        raw_email=overrides["email"] if "email" in overrides else row.get("raw_email"),
        raw_floors=overrides["floors"] if "floors" in overrides else row.get("raw_floors"),
        raw_apartments=(
            overrides["apartments"] if "apartments" in overrides else row.get("raw_apartments")
        ),
        raw_joint_plot=(
            overrides["joint_flag"] if "joint_flag" in overrides else row.get("raw_joint_flag")
        ),
        raw_joining_plots=(
            overrides["joining_plots"]
            if "joining_plots" in overrides
            else row.get("raw_joining_plots")
        ),
    )
    eff_derived = derive(effective_raw)

    effective_plot_key: str | None = (
        overrides["plot_key"] if "plot_key" in overrides else eff_derived.plot_key
    )
    effective_is_joint: bool = (
        bool(overrides["is_joint"]) if "is_joint" in overrides else eff_derived.is_joint
    )
    effective_joint_members: list[str] = (
        list(overrides["joint_members"])
        if "joint_members" in overrides and overrides["joint_members"] is not None
        else eff_derived.joint_members
    )

    view_input: dict[str, Any] = {
        "raw_plot": raw.raw_plot,
        "raw_road": raw.raw_road,
        "raw_avenue": raw.raw_avenue,
        "raw_owners_flat": raw.raw_owners_flat,
        "raw_name": raw.raw_name,
        "raw_phone": raw.raw_phone,
        "raw_email": raw.raw_email,
        "raw_floors": raw.raw_floors,
        "raw_apartments": raw.raw_apartments,
        "raw_joint_plot": raw.raw_joint_plot,
        "raw_joining_plots": raw.raw_joining_plots,
        "plot_key": eff_derived.plot_key,
        "is_joint": effective_is_joint,
        "joint_members": effective_joint_members,
        "overrides": overrides,
    }
    eff = effective_view(view_input)
    search_text = build_search_text(eff)

    return {
        "plot_key_derived": derived.plot_key,
        "plot_key": effective_plot_key,
        "is_joint": effective_is_joint,
        "joint_members": effective_joint_members,
        "status_flags": eff_derived.status_flags,
        "search_text": search_text,
    }
