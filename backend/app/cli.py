import argparse
import getpass
import sys

import psycopg
from psycopg.rows import dict_row

from app.config import get_settings
from app.repositories import admin_users
from app.services.auth import hash_password, validate_password_length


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


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Mirpur DOHS admin user management CLI")
    subparsers = parser.add_subparsers(dest="command", required=True)

    p_create = subparsers.add_parser("create-admin", help="Create a new admin user")
    p_create.add_argument("username", help="Admin username")

    p_set_pw = subparsers.add_parser("set-password", help="Set password for an admin user")
    p_set_pw.add_argument("username", help="Admin username")

    p_deact = subparsers.add_parser("deactivate", help="Deactivate an admin user")
    p_deact.add_argument("username", help="Admin username")

    args = parser.parse_args(argv)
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
