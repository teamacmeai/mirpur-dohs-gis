"""Plot key normalisation per contract C2 (plot_identity v1)."""

from __future__ import annotations

import re

_PLOT_RE = re.compile(r"^0*(\d{1,5})\s*[/-]?\s*([A-Za-z])?$")


def normalize_plot_key(raw: str | int | None) -> tuple[str | None, str | None]:
    """Derive a normalised plot_key and optional warning without modifying raw text."""
    if raw is None or isinstance(raw, bool):
        return None, "PLOT_MISSING" if raw is None else "PLOT_UNPARSEABLE"

    cleaned = str(raw).replace("\xa0", " ").strip()
    if not cleaned:
        return None, "PLOT_MISSING"

    match = _PLOT_RE.match(cleaned)
    if not match:
        return None, "PLOT_UNPARSEABLE"

    number = int(match.group(1))
    if number == 0:
        return None, "PLOT_UNPARSEABLE"

    letter = match.group(2)
    key = f"{number:04d}"
    if letter:
        key = f"{key}/{letter.upper()}"
    return key, None
