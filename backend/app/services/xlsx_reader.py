"""In-memory Excel (.xlsx) reader implementing contract C1 rules."""

from __future__ import annotations

import io
from dataclasses import dataclass, field
from datetime import date, datetime, time
from typing import Any

from openpyxl import load_workbook

from app.domain.rowmodel import RawRow
from app.errors import AppError

ZIP_MAGIC = b"PK\x03\x04"
MAX_ROWS = 20_000

# Canonical header (lowercased, trimmed) -> RawRow attribute name
HEADER_TO_FIELD: dict[str, str] = {
    "plot": "raw_plot",
    "road": "raw_road",
    "avenue": "raw_avenue",
    "owners flat": "raw_owners_flat",
    "name": "raw_name",
    "phone": "raw_phone",
    "email": "raw_email",
    "floors": "raw_floors",
    "apartments": "raw_apartments",
    "joint plot?": "raw_joint_plot",
    "joining plots": "raw_joining_plots",
}

REQUIRED_HEADERS = ("plot", "name")


@dataclass
class ParseResult:
    rows: list[RawRow] = field(default_factory=list)
    warnings: list[dict[str, Any]] = field(default_factory=list)


def cell_to_raw_text(value: Any) -> str | None:
    """Convert an openpyxl cell value to raw text per contract C1 (no trimming)."""
    if value is None:
        return None
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        if value.is_integer():
            return str(int(value))
        return repr(value)
    if isinstance(value, datetime | date | time):
        return value.isoformat()
    if isinstance(value, str):
        return None if value == "" else value
    return str(value)


def _validate_upload(filename: str, data: bytes, max_upload_mb: int) -> None:
    if not filename or not filename.lower().endswith(".xlsx"):
        raise AppError(400, "INVALID_FILE", "File must have an .xlsx extension.")
    max_bytes = max_upload_mb * 1024 * 1024
    if len(data) > max_bytes:
        raise AppError(
            400,
            "INVALID_FILE",
            f"File exceeds the maximum allowed size of {max_upload_mb} MB.",
        )
    if not data.startswith(ZIP_MAGIC):
        raise AppError(400, "INVALID_FILE", "File is not a valid .xlsx workbook.")


def read_xlsx_bytes(filename: str, data: bytes, *, max_upload_mb: int = 10) -> ParseResult:
    """Parse an .xlsx workbook strictly from memory following contract C1."""
    _validate_upload(filename, data, max_upload_mb)

    try:
        wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception as exc:
        raise AppError(
            400, "INVALID_FILE", "Could not open workbook as a valid .xlsx file."
        ) from exc

    try:
        visible_sheets = [ws for ws in wb.worksheets if ws.sheet_state == "visible"]
        if not visible_sheets:
            raise AppError(400, "INVALID_FILE", "Workbook has no visible sheet.")

        result = ParseResult()
        if len(visible_sheets) > 1:
            result.warnings.append(
                {
                    "row_number": None,
                    "code": "MULTIPLE_SHEETS",
                    "field": None,
                    "message": "Workbook has multiple visible sheets; only the first was read.",
                }
            )

        ws = visible_sheets[0]
        row_iter = ws.iter_rows(values_only=True)
        try:
            header_row = next(row_iter)
        except StopIteration as exc:
            raise AppError(400, "INVALID_FILE", "Workbook sheet is empty.") from exc

        col_map: dict[int, str] = {}
        seen_headers: set[str] = set()
        for idx, raw_header in enumerate(header_row):
            if raw_header is None:
                continue
            normalized = str(raw_header).strip().lower()
            if not normalized:
                continue
            if normalized in HEADER_TO_FIELD:
                col_map[idx] = HEADER_TO_FIELD[normalized]
                seen_headers.add(normalized)
            else:
                result.warnings.append(
                    {
                        "row_number": 1,
                        "code": "HEADER_UNKNOWN",
                        "field": normalized,
                        "message": f"Unknown header '{normalized}' was ignored.",
                    }
                )

        for req in REQUIRED_HEADERS:
            if req not in seen_headers:
                raise AppError(400, "INVALID_FILE", f"Missing required header: {req}.")

        for canonical, _field_name in HEADER_TO_FIELD.items():
            if canonical not in seen_headers:
                result.warnings.append(
                    {
                        "row_number": 1,
                        "code": "HEADER_MISSING",
                        "field": canonical,
                        "message": f"Missing optional header '{canonical}'; treated as empty.",
                    }
                )

        data_row_count = 0
        for row_number, values in enumerate(row_iter, start=2):
            raw_kwargs: dict[str, str | None] = {}
            has_value = False
            for idx, field_name in col_map.items():
                val = values[idx] if idx < len(values) else None
                raw_text = cell_to_raw_text(val)
                raw_kwargs[field_name] = raw_text
                if raw_text is not None:
                    has_value = True

            if not has_value:
                continue

            data_row_count += 1
            if data_row_count > MAX_ROWS:
                raise AppError(
                    400,
                    "INVALID_FILE",
                    f"Workbook exceeds maximum row limit of {MAX_ROWS}.",
                )

            result.rows.append(RawRow(row_number=row_number, **raw_kwargs))

        return result
    finally:
        wb.close()
