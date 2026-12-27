"""Synthetic unit and API tests for PH-05 Excel import (no DB required)."""

from __future__ import annotations

import io
import logging
from datetime import datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook

from app.config import Settings
from app.db import get_conn
from app.domain.rowmodel import assign_identities, derive
from app.errors import AppError
from app.main import create_app
from app.services.diff import compute_diff
from app.services.xlsx_reader import cell_to_raw_text, read_xlsx_bytes

CANONICAL_HEADERS = [
    "plot",
    "road",
    "Avenue",
    "owners flat",
    "name",
    "phone",
    "email",
    "floors",
    "apartments",
    "joint plot?",
    "Joining plots",
]


def _make_xlsx(headers: list[str], rows: list[list[Any]]) -> bytes:
    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.append(headers)
    for row in rows:
        ws.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    wb.close()
    return buf.getvalue()


def _make_client() -> TestClient:
    settings = Settings(
        ENV="dev",
        DATABASE_URL="postgresql://dohs:dohs@localhost:5432/dohs",
        JWT_SECRET="test-secret-for-imports-1234567890",
        COOKIE_SECURE=False,
    )
    app = create_app(settings=settings, init_db_pool=False)

    def _fake_get_conn():
        yield object()

    app.dependency_overrides[get_conn] = _fake_get_conn
    return TestClient(app)


class TestCellToRawText:
    def test_conversions(self) -> None:
        assert cell_to_raw_text(None) is None
        assert cell_to_raw_text("") is None
        assert cell_to_raw_text("  Keep Spaces  ") == "  Keep Spaces  "
        assert cell_to_raw_text(True) == "TRUE"
        assert cell_to_raw_text(False) == "FALSE"
        assert cell_to_raw_text(101) == "101"
        assert cell_to_raw_text(101.0) == "101"
        assert cell_to_raw_text(12.5) == repr(12.5)
        dt = datetime(2026, 1, 2, 3, 4, 5)
        assert cell_to_raw_text(dt) == "2026-01-02T03:04:05"


class TestXlsxReader:
    def test_valid_rows_and_preserves_whitespace(self) -> None:
        data = _make_xlsx(
            CANONICAL_HEADERS,
            [
                [
                    101,
                    "1",
                    "A",
                    "01-0101",
                    "  Alice Synthetic  ",
                    "01700000001",
                    "a@example.test",
                    6,
                    12,
                    0,
                    None,
                ],
                [
                    "0430/A",
                    "2",
                    "B",
                    "02-0430",
                    "Bob Synthetic",
                    None,
                    None,
                    None,
                    None,
                    "YES",
                    "430/431",
                ],
                [None] * 11,  # blank row skipped
                [None, "3", "C", None, "NoPlot Owner", None, None, None, None, None, None],
                [
                    "0430/A",
                    "2",
                    "B",
                    "02-0430",
                    "Bob Duplicate",
                    None,
                    None,
                    None,
                    None,
                    None,
                    None,
                ],
            ],
        )
        result = read_xlsx_bytes("sample.xlsx", data)
        assert len(result.rows) == 4
        assert result.rows[0].raw_plot == "101"
        assert result.rows[0].raw_name == "  Alice Synthetic  "
        assert result.rows[1].raw_plot == "0430/A"
        assert result.rows[2].raw_plot is None
        assert result.rows[2].raw_name == "NoPlot Owner"

        derived = [derive(r) for r in result.rows]
        assign_identities(derived)
        assert derived[0].identity_key == "0101"
        assert derived[1].identity_key == "0430/A"
        assert derived[2].identity_key == "NOPLOT|noplot owner|1"
        assert derived[3].identity_key == "0430/A#2"
        assert "PLOT_DUPLICATE" in derived[3].warnings

    def test_extra_and_missing_optional_headers(self) -> None:
        data = _make_xlsx(
            ["plot", "name", "Extra Col"],
            [["101", "Synthetic Name", "ignored"]],
        )
        result = read_xlsx_bytes("subset.xlsx", data)
        codes = {w["code"] for w in result.warnings}
        assert "HEADER_UNKNOWN" in codes
        assert "HEADER_MISSING" in codes
        assert len(result.rows) == 1

    def test_missing_required_header_rejected(self) -> None:
        data = _make_xlsx(["road", "name"], [["1", "Synthetic Name"]])
        with pytest.raises(AppError) as exc_info:
            read_xlsx_bytes("bad.xlsx", data)
        assert exc_info.value.code == "INVALID_FILE"

    def test_wrong_extension_non_zip_oversize_rejected(self) -> None:
        with pytest.raises(AppError) as exc_ext:
            read_xlsx_bytes("sample.xls", b"PK\x03\x04dummy")
        assert exc_ext.value.code == "INVALID_FILE"

        with pytest.raises(AppError) as exc_zip:
            read_xlsx_bytes("sample.xlsx", b"not-a-zip-file")
        assert exc_zip.value.code == "INVALID_FILE"

        with pytest.raises(AppError) as exc_size:
            read_xlsx_bytes("big.xlsx", b"PK\x03\x04" + b"0" * (1024 * 1024 + 1), max_upload_mb=1)
        assert exc_size.value.code == "INVALID_FILE"

    def test_formula_cell_read_data_only(self) -> None:
        wb = Workbook()
        ws = wb.active
        assert ws is not None
        ws.append(["plot", "name", "floors"])
        ws.append(["101", "Formula Owner", "=2+4"])
        buf = io.BytesIO()
        wb.save(buf)
        wb.close()

        # openpyxl does not evaluate formulas, so data_only=True yields None for uncached formulas.
        result = read_xlsx_bytes("formula.xlsx", buf.getvalue())
        assert len(result.rows) == 1
        assert result.rows[0].raw_floors is None

    def test_logs_contain_no_cell_values(self, caplog: pytest.LogCaptureFixture) -> None:
        secret_name = "SENSITIVE_SYNTHETIC_OWNER_999"
        secret_phone = "01999998888"
        data = _make_xlsx(
            CANONICAL_HEADERS,
            [["101", "1", "A", "01-0101", secret_name, secret_phone, "x@y.test", 5, 10, 0, None]],
        )
        with caplog.at_level(logging.DEBUG):
            read_xlsx_bytes("sample.xlsx", data)
        assert secret_name not in caplog.text
        assert secret_phone not in caplog.text


class TestDiff:
    def _row(self, identity_key: str, **raw: str | None) -> dict[str, Any]:
        base: dict[str, Any] = {
            "identity_key": identity_key,
            "row_number": 2,
            "plot_key": identity_key if "#" not in identity_key else None,
            "raw_plot": None,
            "raw_road": None,
            "raw_avenue": None,
            "raw_owners_flat": None,
            "raw_name": None,
            "raw_phone": None,
            "raw_email": None,
            "raw_floors": None,
            "raw_apartments": None,
            "raw_joint_flag": None,
            "raw_joining_plots": None,
        }
        base.update(raw)
        return base

    def test_categories_overrides_and_stable_hash(self) -> None:
        existing = [
            {
                **self._row("0101", raw_plot="0101", raw_name="Alice", raw_phone="111"),
                "id": 1,
                "source": "import",
                "overrides": {"phone": "override-phone"},
                "deleted_at": None,
            },
            {
                **self._row("0102", raw_plot="0102", raw_name="Bob"),
                "id": 2,
                "source": "import",
                "overrides": {},
                "deleted_at": None,
            },
            {
                **self._row("0103", raw_plot="0103", raw_name="Missing Import"),
                "id": 3,
                "source": "import",
                "overrides": {},
                "deleted_at": None,
            },
            {
                **self._row("MANUAL|1", raw_plot="0104", raw_name="Manual Row"),
                "id": 4,
                "source": "manual",
                "overrides": {},
                "deleted_at": None,
            },
            {
                **self._row("0105", raw_plot="0105", raw_name="Deleted Row"),
                "id": 5,
                "source": "import",
                "overrides": {},
                "deleted_at": "2026-01-01T00:00:00+00:00",
            },
        ]
        staged = [
            # CHANGED + override
            self._row("0101", raw_plot="0101", raw_name="Alice", raw_phone="222"),
            self._row("0102", raw_plot="0102", raw_name="Bob"),  # UNCHANGED
            self._row("0105", raw_plot="0105", raw_name="Deleted Row"),  # SKIPPED_DELETED
            self._row("0106", raw_plot="0106", raw_name="New Row"),  # ADDED
        ]

        res1 = compute_diff(staged, existing)
        res2 = compute_diff(staged, existing)
        assert res1.diff_hash == res2.diff_hash
        assert res1.counts == {
            "ADDED": 1,
            "CHANGED": 1,
            "UNCHANGED": 1,
            "MISSING": 1,
            "SKIPPED_DELETED": 1,
        }

        changed = next(i for i in res1.items if i.category == "CHANGED")
        assert changed.identity_key == "0101"
        assert changed.changes == {"raw_phone": {"before": "111", "after": "222"}}
        assert changed.overridden_fields == ["raw_phone"]

    def test_exact_raw_comparison_does_not_trim(self) -> None:
        existing = [
            {
                **self._row("0101", raw_plot="0101", raw_name="Alice"),
                "id": 1,
                "source": "import",
                "overrides": {},
                "deleted_at": None,
            }
        ]
        staged = [self._row("0101", raw_plot="0101", raw_name="Alice ")]
        res = compute_diff(staged, existing)
        assert res.counts["CHANGED"] == 1


class TestImportRoutesRequireAuth:
    @pytest.mark.parametrize(
        ("method", "path"),
        [
            ("POST", "/api/v1/admin/imports"),
            ("GET", "/api/v1/admin/imports"),
            ("GET", "/api/v1/admin/imports/1"),
            ("GET", "/api/v1/admin/imports/1/diff"),
            ("GET", "/api/v1/admin/imports/1/warnings"),
        ],
    )
    def test_anonymous_rejected_401(self, method: str, path: str) -> None:
        client = _make_client()
        response = client.request(method, path)
        assert response.status_code == 401
        assert response.headers.get("cache-control") == "no-store"
