"""Text folding helpers for search and fallback identities."""

from __future__ import annotations

import re

_WHITESPACE_RE = re.compile(r"\s+")


def fold(text: str | None) -> str:
    """Casefold text, drop commas, collapse whitespace, and strip."""
    if text is None:
        return ""
    value = str(text).replace("\xa0", " ").replace(",", " ")
    value = _WHITESPACE_RE.sub(" ", value).strip()
    return value.casefold()
