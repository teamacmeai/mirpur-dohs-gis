"""Tests for RawRow derivation and C2 identity assignment."""

from __future__ import annotations

from app.domain.rowmodel import RawRow, assign_identities, derive


def test_derive_plot_flat_mismatch() -> None:
    row = RawRow(
        row_number=2,
        raw_plot="0101",
        raw_owners_flat="02-0105",
        raw_name="Synthetic Owner",
        raw_joint_plot="0",
    )
    derived = derive(row)
    assert derived.plot_key == "0101"
    assert derived.is_joint is False
    assert "PLOT_FLAT_MISMATCH" in derived.warnings


def test_assign_identities_duplicates_and_fallbacks() -> None:
    rows = [
        derive(RawRow(row_number=2, raw_plot="101", raw_name="Owner A")),
        derive(RawRow(row_number=3, raw_plot="0101", raw_name="Owner B")),
        derive(RawRow(row_number=4, raw_plot="", raw_name="Same Name")),
        derive(RawRow(row_number=5, raw_plot=None, raw_name="  same,  name ")),
        derive(RawRow(row_number=6, raw_plot="", raw_name="")),
    ]
    assigned = assign_identities(rows)

    assert assigned[0].identity_key == "0101"
    assert assigned[0].plot_key == "0101"

    assert assigned[1].identity_key == "0101#2"
    assert assigned[1].plot_key is None
    assert "PLOT_DUPLICATE" in assigned[1].warnings

    assert assigned[2].identity_key == "NOPLOT|same name|1"
    assert assigned[3].identity_key == "NOPLOT|same name|2"
    assert assigned[4].identity_key == "EMPTY|6"
