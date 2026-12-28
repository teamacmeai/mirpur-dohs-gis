from typing import Annotated, Any
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, Request
from psycopg import Connection

from app.config import Settings
from app.db import get_conn
from app.errors import AppError
from app.repositories import admin_users
from app.repositories.admin_users import AdminUser
from app.services.auth import decode_access_token

SESSION_COOKIE_NAME = "dohs_session"
UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _verify_origin(request: Request) -> None:
    if request.method not in UNSAFE_METHODS:
        return
    origin = request.headers.get("origin")
    if not origin:
        return
    origin_host = urlparse(origin).netloc.lower()
    forwarded_host = request.headers.get("x-forwarded-host", "").split(",")[0].strip().lower()
    request_host = forwarded_host or request.headers.get("host", "").lower()
    if not origin_host or origin_host != request_host:
        raise AppError(403, "FORBIDDEN", "Origin does not match host.")


def require_admin(
    request: Request,
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
) -> AdminUser:
    _verify_origin(request)

    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        raise AppError(401, "UNAUTHENTICATED", "Authentication required.")

    settings: Settings = request.app.state.settings
    user_id = decode_access_token(token, settings.JWT_SECRET)
    if user_id is None:
        raise AppError(401, "UNAUTHENTICATED", "Authentication required.")

    user = admin_users.get_by_id(conn, user_id)
    if user is None or not user.is_active or user.role != "admin":
        raise AppError(401, "UNAUTHENTICATED", "Authentication required.")

    return user


admin_router = APIRouter(
    prefix="/api/v1/admin",
    dependencies=[Depends(require_admin)],
)
