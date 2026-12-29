from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi.routing import APIRoute

from app.main import create_app


def _route_auth_label(path: str) -> str:
    if path.startswith("/api/v1/health"):
        return "Public"
    if path.startswith("/api/v1/auth/"):
        return "Auth (public/session)"
    if path.startswith("/api/v1/admin/"):
        return "Admin session (`require_admin`)"
    return "Unknown"


def build_api_docs_markdown(app: Any | None = None) -> str:
    """Generate Markdown API reference table from the FastAPI route table."""
    target_app = app if app is not None else create_app()
    rows: list[tuple[str, str, str, str]] = []

    for route in target_app.routes:
        if not isinstance(route, APIRoute):
            continue
        if not route.path.startswith("/api/"):
            continue
        methods = sorted(m for m in (route.methods or set()) if m not in {"HEAD", "OPTIONS"})
        summary = (route.summary or route.name.replace("_", " ").capitalize()).strip()
        auth = _route_auth_label(route.path)
        for method in methods:
            rows.append((method, route.path, auth, summary))

    rows.sort(key=lambda r: (r[1], r[0]))

    lines = [
        "# API Reference (Generated)",
        "",
        "Generated from the FastAPI route table via `python -m app.cli export-api-docs`.",
        "Do not edit manually; re-run the command after route changes.",
        "",
        "| Method | Path | Auth | Summary |",
        "| --- | --- | --- | --- |",
    ]
    for method, path, auth, summary in rows:
        lines.append(f"| `{method}` | `{path}` | {auth} | {summary} |")
    lines.append("")
    return "\n".join(lines)


def write_api_docs(output_path: Path) -> Path:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(build_api_docs_markdown(), encoding="utf-8")
    return output_path


def build_db_docs_markdown(conn: Any) -> str:
    """Generate Markdown database schema reference from a live PostgreSQL connection."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public'
              AND table_type = 'BASE TABLE'
            ORDER BY table_name
            """
        )
        tables = [row["table_name"] for row in cur.fetchall()]

        lines = [
            "# Database Schema (Generated)",
            "",
            "Generated from the live PostgreSQL schema via `python -m app.cli export-db-docs`.",
            "Do not edit manually; re-run the command after migrations.",
            "",
        ]

        for table in tables:
            if table == "spatial_ref_sys":
                continue
            lines.append(f"## `{table}`")
            lines.append("")
            cur.execute(
                """
                SELECT column_name, data_type, udt_name, is_nullable, column_default
                FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = %s
                ORDER BY ordinal_position
                """,
                (table,),
            )
            cols = cur.fetchall()
            lines.append("| Column | Type | Nullable | Default |")
            lines.append("| --- | --- | --- | --- |")
            for col in cols:
                col_type = (
                    col["udt_name"] if col["data_type"] == "USER-DEFINED" else col["data_type"]
                )
                default = f"`{col['column_default']}`" if col["column_default"] else "—"
                lines.append(
                    f"| `{col['column_name']}` | `{col_type}` | {col['is_nullable']} | {default} |"
                )
            lines.append("")

            cur.execute(
                """
                SELECT indexname, indexdef
                FROM pg_indexes
                WHERE schemaname = 'public' AND tablename = %s
                ORDER BY indexname
                """,
                (table,),
            )
            indexes = cur.fetchall()
            if indexes:
                lines.append("Indexes:")
                for idx in indexes:
                    lines.append(f"- `{idx['indexname']}`: `{idx['indexdef']}`")
                lines.append("")

    return "\n".join(lines)


def write_db_docs(conn: Any, output_path: Path) -> Path:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(build_db_docs_markdown(conn), encoding="utf-8")
    return output_path
