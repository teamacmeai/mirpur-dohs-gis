"""Effective property view (overrides over raw) and search text builder."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from app.domain.fold import fold

_RAW_FIELD_MAP: tuple[tuple[str, str], ...] = (
    ("plot", "raw_plot"),
    ("road", "raw_road"),
    ("avenue", "raw_avenue"),
    ("owners_flat", "raw_owners_flat"),
    ("name", "raw_name"),
    ("phone", "raw_phone"),
    ("email", "raw_email"),
    ("floors", "raw_floors"),
    ("apartments", "raw_apartments"),
    ("joint_plot", "raw_joint_plot"),
    ("joining_plots", "raw_joining_plots"),
)

_DERIVED_OVERRIDABLE: tuple[str, ...] = (
    "plot_key",
    "is_joint",
    "joint_members",
)

_SEARCH_FIELDS: tuple[str, ...] = (
    "plot",
    "plot_key",
    "name",
    "road",
    "avenue",
    "owners_flat",
    "phone",
    "email",
)


def effective_view(property_row: Mapping[str, Any]) -> dict[str, Any]:
    """Return effective field values where overrides take precedence over raw/derived."""
    raw_overrides = property_row.get("overrides")
    overrides: Mapping[str, Any] = raw_overrides if isinstance(raw_overrides, Mapping) else {}

    result: dict[str, Any] = {}
    for field_name, raw_col in _RAW_FIELD_MAP:
        if field_name in overrides:
            result[field_name] = overrides[field_name]
        else:
            result[field_name] = property_row.get(raw_col)

    for derived_name in _DERIVED_OVERRIDABLE:
        if derived_name in overrides:
            result[derived_name] = overrides[derived_name]
        else:
            result[derived_name] = property_row.get(derived_name)

    return result


def build_search_text(effective: Mapping[str, Any]) -> str:
    """Build a single folded search string from effective admin-only fields."""
    parts: list[str] = []
    for field_name in _SEARCH_FIELDS:
        value = effective.get(field_name)
        if value is not None:
            folded = fold(str(value))
            if folded:
                parts.append(folded)
    return " ".join(parts)
