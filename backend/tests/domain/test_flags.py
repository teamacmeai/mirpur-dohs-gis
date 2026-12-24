"""Table-driven tests for joint flag parsing."""

from __future__ import annotations

import pytest

from app.domain.flags import parse_joint_flag


@pytest.mark.parametrize(
    ("raw", "expected_flag", "expected_warning"),
    [
        ("1", True, None),
        (1, True, None),
        ("true", True, None),
        ("TRUE", True, None),
        ("yes", True, None),
        ("y", True, None),
        (True, True, None),
        ("FALSE", False, None),
        ("false", False, None),
        ("0", False, None),
        (0, False, None),
        ("no", False, None),
        ("n", False, None),
        (False, False, None),
        ("", False, None),
        ("   ", False, None),
        (None, False, None),
        ("6", False, "JOINT_FLAG_UNKNOWN"),
        ("maybe", False, "JOINT_FLAG_UNKNOWN"),
    ],
)
def test_parse_joint_flag(
    raw: str | int | bool | None,
    expected_flag: bool,
    expected_warning: str | None,
) -> None:
    assert parse_joint_flag(raw) == (expected_flag, expected_warning)
