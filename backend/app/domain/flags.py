"""Joint plot flag parsing."""

from __future__ import annotations

_TRUE_VALUES = frozenset({"1", "true", "yes", "y"})
_FALSE_VALUES = frozenset({"0", "false", "no", "n"})


def parse_joint_flag(raw: str | int | bool | None) -> tuple[bool, str | None]:
    """Parse raw joint plot indicator into (is_joint, warning)."""
    if raw is None:
        return False, None
    if isinstance(raw, bool):
        return raw, None

    cleaned = str(raw).replace("\xa0", " ").strip().casefold()
    if not cleaned:
        return False, None
    if cleaned in _TRUE_VALUES:
        return True, None
    if cleaned in _FALSE_VALUES:
        return False, None
    return False, "JOINT_FLAG_UNKNOWN"
