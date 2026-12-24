"""Tests for effective_view and build_search_text."""

from __future__ import annotations

from app.domain.effective import build_search_text, effective_view


def test_effective_view_overrides_beat_raw_and_derived() -> None:
    row = {
        "raw_plot": "0101",
        "raw_road": "05",
        "raw_avenue": "02",
        "raw_owners_flat": "02-0101",
        "raw_name": "Original Owner",
        "raw_phone": "01700000000",
        "raw_email": "orig@example.test",
        "plot_key": "0101",
        "is_joint": False,
        "joint_members": [],
        "overrides": {
            "name": "Updated Owner",
            "is_joint": True,
            "joint_members": ["0101", "0102"],
        },
    }
    eff = effective_view(row)
    assert eff["plot"] == "0101"
    assert eff["name"] == "Updated Owner"
    assert eff["is_joint"] is True
    assert eff["joint_members"] == ["0101", "0102"]


def test_build_search_text_contains_expected_folded_tokens() -> None:
    eff = {
        "plot": "0430/A",
        "plot_key": "0430/A",
        "name": "Synthetic, Owner",
        "road": "Rd 05",
        "avenue": "Ave 02",
        "owners_flat": "02-0430",
        "phone": "01700-000000",
        "email": "Owner@Example.TEST",
    }
    text = build_search_text(eff)
    assert text == (
        "0430/a 0430/a synthetic owner rd 05 ave 02 02-0430 01700-000000 owner@example.test"
    )
