from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request, Response
from psycopg import Connection
from pydantic import BaseModel

from app.api.deps import SESSION_COOKIE_NAME, require_admin
from app.config import Settings
from app.db import get_conn
from app.errors import AppError
from app.repositories import admin_users
from app.repositories.admin_users import AdminUser
from app.services.auth import (
    create_access_token,
    verify_dummy_password,
    verify_password,
)
from app.services.ratelimit import SlidingWindowRateLimiter, get_client_ip

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

GENERIC_LOGIN_ERROR = "Invalid username or password."


class LoginRequest(BaseModel):
    username: str
    password: str


class AuthUserResponse(BaseModel):
    username: str


@router.post("/login", response_model=AuthUserResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    conn: Annotated[Connection[dict[str, Any]], Depends(get_conn)],
) -> AuthUserResponse:
    settings: Settings = request.app.state.settings
    limiter: SlidingWindowRateLimiter = request.app.state.login_rate_limiter

    username = payload.username.strip()
    client_ip = get_client_ip(request, trust_proxy=settings.TRUST_PROXY)
    rate_key = f"{client_ip}:{username.lower()}"

    if not limiter.is_allowed(rate_key):
        raise AppError(429, "RATE_LIMITED", "Too many login attempts. Please try again later.")

    user = admin_users.get_by_username(conn, username)
    if user is None:
        verify_dummy_password(payload.password)
        limiter.record_failure(rate_key)
        raise AppError(401, "UNAUTHENTICATED", GENERIC_LOGIN_ERROR)

    if not verify_password(payload.password, user.password_hash) or not user.is_active:
        limiter.record_failure(rate_key)
        raise AppError(401, "UNAUTHENTICATED", GENERIC_LOGIN_ERROR)

    limiter.reset(rate_key)
    admin_users.touch_last_login(conn, user.id)
    conn.commit()

    token = create_access_token(user.id, settings.JWT_SECRET, settings.JWT_TTL_MINUTES)
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="strict",
        secure=settings.COOKIE_SECURE,
        path="/",
        max_age=settings.JWT_TTL_MINUTES * 60,
    )
    return AuthUserResponse(username=user.username)


@router.post("/logout")
def logout(request: Request, response: Response) -> dict[str, bool]:
    settings: Settings = request.app.state.settings
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        httponly=True,
        samesite="strict",
        secure=settings.COOKIE_SECURE,
        path="/",
    )
    return {"ok": True}


@router.get("/me", response_model=AuthUserResponse)
def me(user: Annotated[AdminUser, Depends(require_admin)]) -> AuthUserResponse:
    return AuthUserResponse(username=user.username)
