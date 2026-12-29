import argparse
import getpass
import json
import sys
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

from app.config import get_settings
from app.repositories import admin_users
from app.services.auth import hash_password, validate_password_length
from app.services.docs_export import write_api_docs, write_db_docs
from app.services.polygon_import import PolygonImportError, import_polygons


def _prompt_password() -> str:
    password = getpass.getpass("Password: ")
    confirm = getpass.getpass("Confirm password: ")
    if password != confirm:
        print("Error: passwords do not match.", file=sys.stderr)
        raise SystemExit(1)
    try:
        validate_password_length(password)
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc
    return password


def cmd_create_admin(username: str) -> None:
    password = _prompt_password()
    password_hash = hash_password(password)
    settings = get_settings()
    with psycopg.connect(settings.DATABASE_URL, row_factory=dict_row) as conn:
        existing = admin_users.get_by_username(conn, username)
        if existing is not None:
            print(f"Error: admin user '{username}' already exists.", file=sys.stderr)
            raise SystemExit(1)
        admin_users.create_admin_user(conn, username, password_hash)
        conn.commit()
    print(f"Created admin user '{username}'.")


def cmd_set_password(username: str) -> None:
    password = _prompt_password()
    password_hash = hash_password(password)
    settings = get_settings()
    with psycopg.connect(settings.DATABASE_URL, row_factory=dict_row) as conn:
        updated = admin_users.set_password(conn, username, password_hash)
        if updated is None:
            print(f"Error: admin user '{username}' not found.", file=sys.stderr)
            raise SystemExit(1)
        conn.commit()
    print(f"Updated password for admin user '{username}'.")


def cmd_deactivate(username: str) -> None:
    settings = get_settings()
    with psycopg.connect(settings.DATABASE_URL, row_factory=dict_row) as conn:
        updated = admin_users.set_active(conn, username, False)
        if updated is None:
            print(f"Error: admin user '{username}' not found.", file=sys.stderr)
            raise SystemExit(1)
        conn.commit()
    print(f"Deactivated admin user '{username}'.")


def cmd_import_polygons(
    file_path: str,
    *,
    dry_run: bool,
    make_valid: bool,
    mode: str,
    yes: bool,
) -> None:
    path = Path(file_path)
    if not path.is_file():
        print(f"Error: file not found: {file_path}", file=sys.stderr)
        raise SystemExit(1)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"Error: could not read GeoJSON file: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc

    settings = get_settings()
    try:
        with psycopg.connect(settings.DATABASE_URL, row_factory=dict_row) as conn:
            report = import_polygons(
                conn,
                data,
                dry_run=dry_run,
                make_valid=make_valid,
                mode=mode,
                yes=yes,
            )
    except PolygonImportError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc

    print(report.format_text())


def cmd_export_api_docs(output: str) -> None:
    out = write_api_docs(Path(output))
    print(f"Wrote API docs to {out}")


def cmd_export_db_docs(output: str) -> None:
    settings = get_settings()
    with psycopg.connect(settings.DATABASE_URL, row_factory=dict_row) as conn:
        out = write_db_docs(conn, Path(output))
    print(f"Wrote database docs to {out}")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Mirpur DOHS admin CLI")
    subparsers = parser.add_subparsers(dest="command", required=True)

    p_create = subparsers.add_parser("create-admin", help="Create a new admin user")
    p_create.add_argument("username", help="Admin username")

    p_set_pw = subparsers.add_parser("set-password", help="Set password for an admin user")
    p_set_pw.add_argument("username", help="Admin username")

    p_deact = subparsers.add_parser("deactivate", help="Deactivate an admin user")
    p_deact.add_argument("username", help="Admin username")

    p_poly = subparsers.add_parser("import-polygons", help="Import C4 GeoJSON polygons")
    p_poly.add_argument("file", help="Path to EPSG:4326 GeoJSON file")
    p_poly.add_argument("--dry-run", action="store_true", help="Report only; write nothing")
    p_poly.add_argument(
        "--make-valid", action="store_true", help="Repair invalid geometries with ST_MakeValid"
    )
    p_poly.add_argument(
        "--mode",
        choices=("fill-missing", "update-imported", "replace-all"),
        default="fill-missing",
        help="Import mode (default: fill-missing)",
    )
    p_poly.add_argument(
        "--yes",
        action="store_true",
        help="Confirm overwriting existing shapes (required for --mode replace-all)",
    )

    p_api_docs = subparsers.add_parser(
        "export-api-docs", help="Write docs/API.generated.md from the FastAPI route table"
    )
    p_api_docs.add_argument(
        "--output",
        default="docs/API.generated.md",
        help="Output Markdown path (default: docs/API.generated.md)",
    )

    p_db_docs = subparsers.add_parser(
        "export-db-docs", help="Write docs/DATABASE.generated.md from the live DB schema"
    )
    p_db_docs.add_argument(
        "--output",
        default="docs/DATABASE.generated.md",
        help="Output Markdown path (default: docs/DATABASE.generated.md)",
    )

    args = parser.parse_args(argv)
    if args.command == "export-api-docs":
        cmd_export_api_docs(args.output)
        return
    if args.command == "export-db-docs":
        cmd_export_db_docs(args.output)
        return
    if args.command == "import-polygons":
        cmd_import_polygons(
            args.file,
            dry_run=args.dry_run,
            make_valid=args.make_valid,
            mode=args.mode,
            yes=args.yes,
        )
        return

    username = args.username.strip()
    if not username:
        print("Error: username must not be empty.", file=sys.stderr)
        raise SystemExit(1)

    if args.command == "create-admin":
        cmd_create_admin(username)
    elif args.command == "set-password":
        cmd_set_password(username)
    elif args.command == "deactivate":
        cmd_deactivate(username)


if __name__ == "__main__":
    main()
