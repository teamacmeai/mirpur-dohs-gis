"""Table-driven tests for joint plot description parsing."""

from __future__ import annotations

import pytest

from app.domain.joining import parse_joining


@pytest.mark.parametrize(
    ("raw", "expected_members", "expected_flags", "expected_warnings"),
    [
        (None, [], [], []),
        ("", [], [], []),
        ("114-115", ["0114", "0115"], [], []),
        ("376/377", ["0376", "0377"], [], []),
        ("709, 710", ["0709", "0710"], [], []),
        ("946948", [], [], ["JOINING_UNPARSEABLE"]),
        ("760/A And 761/A", ["0760/A", "0761/A"], [], []),
        ("233-235-286-288", ["0233", "0235", "0286", "0288"], [], ["RANGE_NOT_EXPANDED"]),
        ("Under constration", [], ["UNDER_CONSTRUCTION"], []),
        ("Under construction", [], ["UNDER_CONSTRUCTION"], []),
        ("Vacant", [], ["VACANT"], []),
        ("Plat 5th and 6th Duplex", [], ["OTHER_NOTE"], []),
        ("145-172", ["0145", "0172"], [], ["RANGE_NOT_EXPANDED"]),
    ],
)
def test_parse_joining(
    raw: str | int | None,
    expected_members: list[str],
    expected_flags: list[str],
    expected_warnings: list[str],
) -> None:
    result = parse_joining(raw)
    assert result["members"] == expected_members
    assert result["status_flags"] == expected_flags
    assert result["warnings"] == expected_warnings
