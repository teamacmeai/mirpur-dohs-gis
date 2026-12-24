"""Table-driven tests for plot_key normalisation (C2)."""

from __future__ import annotations

import pytest

from app.domain.plot_key import normalize_plot_key


@pytest.mark.parametrize(
    ("raw", "expected_key", "expected_warning"),
    [
        (101, "0101", None),
        ("0103", "0103", None),
        ("0430/A", "0430/A", None),
        ("0485-A", "0485/A", None),
        ("01446", "1446", None),
        ("\xa0430 / a\xa0", "0430/A", None),
        ("", None, "PLOT_MISSING"),
        ("   ", None, "PLOT_MISSING"),
        ("\xa0", None, "PLOT_MISSING"),
        (None, None, "PLOT_MISSING"),
        ("0", None, "PLOT_UNPARSEABLE"),
        ("0000", None, "PLOT_UNPARSEABLE"),
        ("junk", None, "PLOT_UNPARSEABLE"),
        ("123456", None, "PLOT_UNPARSEABLE"),
    ],
)
def test_normalize_plot_key(
    raw: str | int | None,
    expected_key: str | None,
    expected_warning: str | None,
) -> None:
    assert normalize_plot_key(raw) == (expected_key, expected_warning)
