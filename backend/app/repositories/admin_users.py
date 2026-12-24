from dataclasses import dataclass
from datetime import datetime
from typing import Any

from psycopg import Connection


@dataclass(frozen=True)
class AdminUser:
    id: int
    username: str
    password_hash: str
    role: str
    is_active: bool
    last_login_at: datetime | None
    created_at: datetime


def _row_to_admin_user(row: dict[str, Any]) -> AdminUser:
    return AdminUser(
        id=row["id"],
        username=row["username"],
        password_hash=row["password_hash"],
        role=row["role"],
        is_active=row["is_active"],
        last_login_at=row["last_login_at"],
        created_at=row["created_at"],
    )


def get_by_username(conn: Connection[dict[str, Any]], username: str) -> AdminUser | None:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, username, password_hash, role, is_active, last_login_at, created_at
            FROM admin_user
            WHERE LOWER(username) = LOWER(%s)
            """,
            (username,),
        )
        row = cur.fetchone()
    return _row_to_admin_user(row) if row else None


def get_by_id(conn: Connection[dict[str, Any]], user_id: int) -> AdminUser | None:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, username, password_hash, role, is_active, last_login_at, created_at
            FROM admin_user
            WHERE id = %s
            """,
            (user_id,),
        )
        row = cur.fetchone()
    return _row_to_admin_user(row) if row else None


def create_admin_user(
    conn: Connection[dict[str, Any]], username: str, password_hash: str
) -> AdminUser:
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO admin_user (username, password_hash, role, is_active)
            VALUES (%s, %s, 'admin', TRUE)
            RETURNING id, username, password_hash, role, is_active, last_login_at, created_at
            """,
            (username, password_hash),
        )
        row = cur.fetchone()
    assert row is not None
    return _row_to_admin_user(row)


def set_password(
    conn: Connection[dict[str, Any]], username: str, password_hash: str
) -> AdminUser | None:
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE admin_user
            SET password_hash = %s
            WHERE LOWER(username) = LOWER(%s)
            RETURNING id, username, password_hash, role, is_active, last_login_at, created_at
            """,
            (password_hash, username),
        )
        row = cur.fetchone()
    return _row_to_admin_user(row) if row else None


def set_active(
    conn: Connection[dict[str, Any]], username: str, is_active: bool
) -> AdminUser | None:
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE admin_user
            SET is_active = %s
            WHERE LOWER(username) = LOWER(%s)
            RETURNING id, username, password_hash, role, is_active, last_login_at, created_at
            """,
            (is_active, username),
        )
        row = cur.fetchone()
    return _row_to_admin_user(row) if row else None


def touch_last_login(conn: Connection[dict[str, Any]], user_id: int) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE admin_user
            SET last_login_at = NOW()
            WHERE id = %s
            """,
            (user_id,),
        )
