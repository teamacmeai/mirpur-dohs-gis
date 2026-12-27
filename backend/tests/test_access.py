"""Deny-by-default access tests for C3 (route-table walk, 401 guard, no-store)."""

from __future__ import annotations

import re
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from app.api.deps import SESSION_COOKIE_NAME
from app.config import Settings
from app.db import get_conn
from app.main import create_app
from app.repositories.admin_users import AdminUser
from app.services.auth import create_access_token

TEST_SECRET = "test-access-secret-key-with-plenty-of-length-123456"
DOCS_PATHS = frozenset({"/openapi.json", "/docs", "/docs/oauth2-redirect", "/redoc"})


def _make_settings() -> Settings:
    return Settings(
        ENV="dev",
        DATABASE_URL="postgresql+psycopg://u:p@localhost:5432/db",
        JWT_SECRET=TEST_SECRET,
        JWT_TTL_MINUTES=60,
        COOKIE_SECURE=False,
    )


def _dummy_conn() -> Iterator[Any]:
    yield object()


def _substitute_params(path: str) -> str:
    return re.sub(r"\{[^}]+\}", "1", path)


def test_route_table_only_allows_health_auth_and_admin() -> None:
    app = create_app(settings=_make_settings(), init_db_pool=False)
    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue
        path = route.path
        if path in DOCS_PATHS:
            continue
        if path.startswith("/api/v1/health"):
            continue
        if path.startswith("/api/v1/auth/"):
            continue
        assert path.startswith("/api/v1/admin/"), f"Unexpected non-admin route: {path}"


def test_every_admin_route_returns_401_without_cookie_and_no_store() -> None:
    app = create_app(settings=_make_settings(), init_db_pool=False)
    app.dependency_overrides[get_conn] = _dummy_conn
    client = TestClient(app)

    admin_routes = [
        route
        for route in app.routes
        if isinstance(route, APIRoute) and route.path.startswith("/api/v1/admin/")
    ]
    assert len(admin_routes) > 0

    for route in admin_routes:
        url = _substitute_params(route.path)
        for method in sorted(route.methods - {"HEAD", "OPTIONS"}):
            resp = client.request(method, url)
            assert resp.status_code == 401, f"{method} {url} returned {resp.status_code}"
            assert resp.headers.get("cache-control") == "no-store", (
                f"{method} {url} missing Cache-Control: no-store"
            )
            body = resp.json()
            assert body.get("error", {}).get("code") == "UNAUTHENTICATED"


def test_every_admin_route_returns_401_for_deactivated_user(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app = create_app(settings=_make_settings(), init_db_pool=False)
    app.dependency_overrides[get_conn] = _dummy_conn

    inactive_admin = AdminUser(
        id=99,
        username="inactive_admin",
        password_hash="not-used",
        role="admin",
        is_active=False,
        created_at=datetime.now(UTC),
        last_login_at=None,
    )
    monkeypatch.setattr(
        "app.repositories.admin_users.get_by_id",
        lambda _conn, _uid: inactive_admin,
    )

    token = create_access_token(99, TEST_SECRET, 60)
    client = TestClient(app, cookies={SESSION_COOKIE_NAME: token})

    admin_routes = [
        route
        for route in app.routes
        if isinstance(route, APIRoute) and route.path.startswith("/api/v1/admin/")
    ]
    assert len(admin_routes) > 0

    for route in admin_routes:
        url = _substitute_params(route.path)
        for method in sorted(route.methods - {"HEAD", "OPTIONS"}):
            resp = client.request(method, url)
            assert resp.status_code == 401, f"{method} {url} returned {resp.status_code}"
            assert resp.headers.get("cache-control") == "no-store"
