"""Diff engine comparing staged import rows to existing property rows."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from typing import Any

RAW_FIELDS: tuple[str, ...] = (
    "raw_plot",
    "raw_road",
    "raw_avenue",
    "raw_owners_flat",
    "raw_name",
    "raw_phone",
    "raw_email",
    "raw_floors",
    "raw_apartments",
    "raw_joint_flag",
    "raw_joining_plots",
)

# Map override key -> raw field name when an admin override shadows a raw column.
OVERRIDE_TO_RAW: dict[str, str] = {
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


@dataclass
class DiffItem:
    category: str  # ADDED | CHANGED | UNCHANGED | MISSING | SKIPPED_DELETED
    identity_key: str
    row_number: int | None = None
    plot_key: str | None = None
    property_id: int | None = None
    changes: dict[str, dict[str, str | None]] = field(default_factory=dict)
    overridden_fields: list[str] = field(default_factory=list)


@dataclass
class DiffResult:
    items: list[DiffItem]
    counts: dict[str, int]
    diff_hash: str


def _to_dict(item: DiffItem) -> dict[str, Any]:
    return {
        "category": item.category,
        "identity_key": item.identity_key,
        "row_number": item.row_number,
        "plot_key": item.plot_key,
        "property_id": item.property_id,
        "changes": item.changes,
        "overridden_fields": item.overridden_fields,
    }


def serialize_diff_item(item: DiffItem) -> dict[str, Any]:
    return _to_dict(item)


def compute_diff(
    staged_rows: list[dict[str, Any]],
    existing_properties: list[dict[str, Any]],
) -> DiffResult:
    """Compare staged rows against existing properties using exact raw-field equality."""
    by_identity: dict[str, dict[str, Any]] = {
        str(prop["identity_key"]): prop for prop in existing_properties
    }
    seen_identities: set[str] = set()
    items: list[DiffItem] = []

    for row in staged_rows:
        identity_key = str(row["identity_key"])
        seen_identities.add(identity_key)
        existing = by_identity.get(identity_key)

        if existing is None:
            items.append(
                DiffItem(
                    category="ADDED",
                    identity_key=identity_key,
                    row_number=row.get("row_number"),
                    plot_key=row.get("plot_key"),
                )
            )
            continue

        if existing.get("deleted_at") is not None:
            items.append(
                DiffItem(
                    category="SKIPPED_DELETED",
                    identity_key=identity_key,
                    row_number=row.get("row_number"),
                    plot_key=row.get("plot_key"),
                    property_id=existing.get("id"),
                )
            )
            continue

        changes: dict[str, dict[str, str | None]] = {}
        overridden_fields: list[str] = []
        overrides = existing.get("overrides") or {}
        if not isinstance(overrides, dict):
            overrides = {}

        override_raw_keys = set()
        for ov_key in overrides:
            if ov_key in OVERRIDE_TO_RAW:
                override_raw_keys.add(OVERRIDE_TO_RAW[ov_key])
            elif ov_key in RAW_FIELDS:
                override_raw_keys.add(ov_key)

        for field_name in RAW_FIELDS:
            before = existing.get(field_name)
            after = row.get(field_name)
            if before != after:
                changes[field_name] = {"before": before, "after": after}
                if field_name in override_raw_keys:
                    overridden_fields.append(field_name)

        if changes:
            items.append(
                DiffItem(
                    category="CHANGED",
                    identity_key=identity_key,
                    row_number=row.get("row_number"),
                    plot_key=row.get("plot_key"),
                    property_id=existing.get("id"),
                    changes=changes,
                    overridden_fields=sorted(overridden_fields),
                )
            )
        else:
            items.append(
                DiffItem(
                    category="UNCHANGED",
                    identity_key=identity_key,
                    row_number=row.get("row_number"),
                    plot_key=row.get("plot_key"),
                    property_id=existing.get("id"),
                )
            )

    for identity_key, prop in by_identity.items():
        if identity_key in seen_identities:
            continue
        if prop.get("deleted_at") is not None:
            continue
        if prop.get("source") != "import":
            # Manual rows are never marked MISSING.
            continue
        items.append(
            DiffItem(
                category="MISSING",
                identity_key=identity_key,
                plot_key=prop.get("plot_key"),
                property_id=prop.get("id"),
            )
        )

    counts = {
        "ADDED": 0,
        "CHANGED": 0,
        "UNCHANGED": 0,
        "MISSING": 0,
        "SKIPPED_DELETED": 0,
    }
    for item in items:
        counts[item.category] = counts.get(item.category, 0) + 1

    # Stable hash over sorted (identity_key, category, sorted changed fields).
    hash_payload = sorted(
        (
            item.identity_key,
            item.category,
            sorted(item.changes.keys()),
        )
        for item in items
    )
    diff_hash = hashlib.sha256(
        json.dumps(hash_payload, separators=(",", ":")).encode("utf-8")
    ).hexdigest()

    return DiffResult(items=items, counts=counts, diff_hash=diff_hash)
