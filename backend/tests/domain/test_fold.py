"""Table-driven tests for text folding."""

from __future__ import annotations

import pytest

from app.domain.fold import fold


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (None, ""),
        ("", ""),
        ("  Hello,   World  ", "hello world"),
        ("Rd\xa0No,\t05", "rd no 05"),
        ("A, B, C", "a b c"),
    ],
)
def test_fold(raw: str | None, expected: str) -> None:
    assert fold(raw) == expected
