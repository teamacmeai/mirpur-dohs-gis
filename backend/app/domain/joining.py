"""Joint plot description parser. Never raises and never expands ranges."""

from __future__ import annotations

import re

from app.domain.plot_key import normalize_plot_key

_KEYWORD_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (
        re.compile(r"\bunder\s+construc?tion\b|\bunder\s+constration\b", re.IGNORECASE),
        "UNDER_CONSTRUCTION",
    ),
    (re.compile(r"\bvacant\b", re.IGNORECASE), "VACANT"),
)

_AND_RE = re.compile(r"\band\b", re.IGNORECASE)
_ORDINAL_RE = re.compile(r"^\d+[A-Za-z]+$")
_LONG_DIGITS_RE = re.compile(r"^\d{6,}$")
_MEMBER_TOKEN_RE = re.compile(r"^(\d{1,5})(?:[/-]([A-Za-z]))?$")
_SEP_SPLIT_RE = re.compile(r"[,;\s]+")
_HYPHEN_OR_SLASH_DIGIT_RE = re.compile(r"([/-])(?=\d)")


def _append_unique(target: list[str], value: str) -> None:
    if value not in target:
        target.append(value)


def _extract_number(token: str) -> int | None:
    match = _MEMBER_TOKEN_RE.match(token)
    if not match:
        return None
    return int(match.group(1))


def parse_joining(raw: str | int | None) -> dict[str, list[str]]:
    """Parse raw 'Joining plots' text into members, status_flags, and warnings."""
    members: list[str] = []
    status_flags: list[str] = []
    warnings: list[str] = []

    if raw is None:
        return {"members": members, "status_flags": status_flags, "warnings": warnings}

    text = str(raw).replace("\xa0", " ").strip()
    if not text:
        return {"members": members, "status_flags": status_flags, "warnings": warnings}

    # 1. Extract known status keywords and remove them from the working text.
    working = text
    for pattern, flag in _KEYWORD_PATTERNS:
        if pattern.search(working):
            _append_unique(status_flags, flag)
            working = pattern.sub(" ", working)

    # 2. Split on 'and' and commas/semicolons/whitespace.
    #    Keep slash/hyphen followed by a letter attached as a suffix.
    working = _AND_RE.sub(",", working)
    #    Preserve hyphen groups temporarily by inspecting each comma/space chunk.
    chunks = [chunk.strip() for chunk in _SEP_SPLIT_RE.split(working) if chunk.strip()]

    has_leftover_word = False

    for chunk in chunks:
        # Handle hyphen/slash-separated digit groups (e.g. 114-115, 376/377, 233-235-286-288)
        parts = [p.strip() for p in _HYPHEN_OR_SLASH_DIGIT_RE.split(chunk)]
        # parts alternates: [token, sep, token, sep, token, ...]
        tokens = parts[0::2]
        seps = parts[1::2]

        # Check for range span > 1 on hyphen-separated consecutive numeric tokens
        for idx, sep in enumerate(seps):
            if sep == "-":
                left_num = _extract_number(tokens[idx])
                right_num = _extract_number(tokens[idx + 1])
                if left_num is not None and right_num is not None and abs(right_num - left_num) > 1:
                    _append_unique(warnings, "RANGE_NOT_EXPANDED")

        for tok in tokens:
            if not tok:
                continue
            if _ORDINAL_RE.match(tok):
                # Numbers glued to letters (e.g. 5th, 6th) are ignored.
                continue
            if _LONG_DIGITS_RE.match(tok):
                _append_unique(warnings, "JOINING_UNPARSEABLE")
                continue
            if _MEMBER_TOKEN_RE.match(tok):
                key, _ = normalize_plot_key(tok)
                if key is not None:
                    _append_unique(members, key)
                continue
            # Any other word token is a leftover note.
            if any(ch.isalpha() for ch in tok):
                has_leftover_word = True
            else:
                _append_unique(warnings, "JOINING_UNPARSEABLE")

    if has_leftover_word:
        _append_unique(status_flags, "OTHER_NOTE")

    return {"members": members, "status_flags": status_flags, "warnings": warnings}
