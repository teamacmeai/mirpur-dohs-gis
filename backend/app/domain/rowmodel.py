"""Raw and derived property row models plus identity assignment (C2)."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from app.domain.flags import parse_joint_flag
from app.domain.fold import fold
from app.domain.joining import parse_joining
from app.domain.plot_key import normalize_plot_key

_FLAT_PREFIX_RE = re.compile(r"^\s*\d{2}-(\d{4})\b")


@dataclass(frozen=True)
class RawRow:
    """Verbatim committee Excel row (11 raw fields from C1)."""

    row_number: int
    raw_plot: str | None = None
    raw_road: str | None = None
    raw_avenue: str | None = None
    raw_owners_flat: str | None = None
    raw_name: str | None = None
    raw_phone: str | None = None
    raw_email: str | None = None
    raw_floors: str | None = None
    raw_apartments: str | None = None
    raw_joint_plot: str | None = None
    raw_joining_plots: str | None = None


@dataclass
class DerivedRow:
    """Derived values computed from a RawRow without mutating raw text."""

    row: RawRow
    plot_key: str | None = None
    identity_key: str | None = None
    is_joint: bool = False
    joint_members: list[str] = field(default_factory=list)
    status_flags: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def derive(row: RawRow) -> DerivedRow:
    """Compute derived fields and warnings from a RawRow."""
    warnings: list[str] = []

    plot_key, plot_warning = normalize_plot_key(row.raw_plot)
    if plot_warning:
        warnings.append(plot_warning)

    is_joint, joint_warning = parse_joint_flag(row.raw_joint_plot)
    if joint_warning:
        warnings.append(joint_warning)

    joining = parse_joining(row.raw_joining_plots)
    joint_members = joining["members"]
    status_flags = joining["status_flags"]
    for warn in joining["warnings"]:
        if warn not in warnings:
            warnings.append(warn)

    # Check plot / owners_flat NN-NNNN prefix mismatch
    if plot_key is not None and row.raw_owners_flat is not None:
        flat_match = _FLAT_PREFIX_RE.match(str(row.raw_owners_flat))
        if flat_match:
            flat_plot_digits = flat_match.group(1)
            plot_digits = plot_key.split("/", 1)[0]
            if flat_plot_digits != plot_digits:
                warnings.append("PLOT_FLAT_MISMATCH")

    return DerivedRow(
        row=row,
        plot_key=plot_key,
        is_joint=is_joint,
        joint_members=joint_members,
        status_flags=status_flags,
        warnings=warnings,
    )


def assign_identities(rows: list[DerivedRow]) -> list[DerivedRow]:
    """Assign unique identity_key per C2, demoting duplicate plot_key rows."""
    seen_plots: dict[str, int] = {}
    seen_names: dict[str, int] = {}

    for item in rows:
        if item.plot_key is not None:
            key = item.plot_key
            count = seen_plots.get(key, 0) + 1
            seen_plots[key] = count
            if count == 1:
                item.identity_key = key
            else:
                item.identity_key = f"{key}#{count}"
                item.plot_key = None
                if "PLOT_DUPLICATE" not in item.warnings:
                    item.warnings.append("PLOT_DUPLICATE")
        else:
            folded_name = fold(item.row.raw_name)
            if folded_name:
                count = seen_names.get(folded_name, 0) + 1
                seen_names[folded_name] = count
                item.identity_key = f"NOPLOT|{folded_name}|{count}"
            else:
                item.identity_key = f"EMPTY|{item.row.row_number}"

    return rows
