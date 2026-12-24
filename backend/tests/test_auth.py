import logging
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi import APIRouter, Depends
from fastapi.testclient import TestClient

from app import cli
from app.api.deps import SESSION_COOKIE_NAME, require_admin
from app.config import Settings
from app.db import get_conn
from app.main import create_app
from app.repositories import admin_users
from app.repositories.admin_users import AdminUser
from app.services.auth import (
    MIN_PASSWORD_LENGTH,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.services.ratelimit import SlidingWindowRateLimiter

SYNTHETIC_PASSWORD = "correct-horse-battery-staple"
TEST_SECRET = "test-secret-key-with-at-least-32-characters!!"


def _make_user(
    *,
    user_id: int = 1,
    username: str = "admin1",
    password: str = SYNTHETIC_PASSWORD,
    is_active: bool = True,
) -> AdminUser:
    return AdminUser(
        id=user_id,
        username=username,
        password_hash=hash_password(password),
        role="admin",
        is_active=is_active,
        last_login_at=None,
        created_at=datetime.now(UTC),
    )


class _DummyConn:
    def commit(self) -> None:
        pass


def _make_client(
    monkeypatch: pytest.MonkeyPatch,
    users: dict[str, AdminUser] | None = None,
    *,
    cookie_secure: bool = False,
    with_throwaway_admin_route: bool = False,
) -> TestClient:
    store = users or {}
    settings = Settings(ENV="test", JWT_SECRET=TEST_SECRET, COOKIE_SECURE=cookie_secure)
    app = create_app(settings=settings, init_db_pool=False)

    if with_throwaway_admin_route:
        extra = APIRouter(prefix="/api/v1/admin", dependencies=[Depends(require_admin)])

        @extra.get("/_throwaway")
        def _throwaway() -> dict[str, bool]:
            return {"ok": True}

        @extra.post("/_throwaway_post")
        def _throwaway_post() -> dict[str, bool]:
            return {"ok": True}

        app.include_router(extra)

    def _override_conn() -> _DummyConn:
        return _DummyConn()

    app.dependency_overrides[get_conn] = _override_conn

    monkeypatch.setattr(
        admin_users,
        "get_by_username",
        lambda _conn, uname: store.get(uname.lower()),
    )
    monkeypatch.setattr(
        admin_users,
        "get_by_id",
        lambda _conn, uid: next((u for u in store.values() if u.id == uid), None),
    )
    monkeypatch.setattr(admin_users, "touch_last_login", lambda _conn, _uid: None)

    return TestClient(app)


def test_password_hash_and_min_length() -> None:
    hashed = hash_password(SYNTHETIC_PASSWORD)
    assert hashed.startswith("$argon2id$")
    assert verify_password(SYNTHETIC_PASSWORD, hashed) is True
    assert verify_password("wrong-password-123", hashed) is False

    with pytest.raises(ValueError):
        hash_password("x" * (MIN_PASSWORD_LENGTH - 1))


def test_jwt_roundtrip_and_invalid_token() -> None:
    token = create_access_token(user_id=42, secret=TEST_SECRET, ttl_minutes=30)
    assert decode_access_token(token, TEST_SECRET) == 42
    assert decode_access_token(token, "wrong-secret") is None
    assert decode_access_token("not-a-jwt", TEST_SECRET) is None


def test_sliding_window_rate_limiter() -> None:
    now = [100.0]
    limiter = SlidingWindowRateLimiter(max_attempts=2, window_seconds=60, clock=lambda: now[0])

    assert limiter.is_allowed("ip:user") is True
    limiter.record_failure("ip:user")
    assert limiter.is_allowed("ip:user") is True
    limiter.record_failure("ip:user")
    assert limiter.is_allowed("ip:user") is False

    now[0] += 61.0
    assert limiter.is_allowed("ip:user") is True


def test_login_success_cookie_flags_and_no_secret_in_logs(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    user = _make_user()
    client = _make_client(monkeypatch, {"admin1": user}, cookie_secure=True)

    with caplog.at_level(logging.DEBUG):
        resp = client.post(
            "/api/v1/auth/login",
            json={"username": "admin1", "password": SYNTHETIC_PASSWORD},
        )

    assert resp.status_code == 200
    body = resp.json()
    assert body == {"username": "admin1"}
    assert "token" not in body

    set_cookie = resp.headers.get("set-cookie", "")
    assert f"{SESSION_COOKIE_NAME}=" in set_cookie
    assert "HttpOnly" in set_cookie
    assert "SameSite=strict" in set_cookie
    assert "Secure" in set_cookie
    assert "Path=/" in set_cookie

    cookie_val = resp.cookies.get(SESSION_COOKIE_NAME)
    assert cookie_val is not None
    assert SYNTHETIC_PASSWORD not in caplog.text
    assert cookie_val not in caplog.text

    me_resp = client.get("/api/v1/auth/me", cookies={SESSION_COOKIE_NAME: cookie_val})
    assert me_resp.status_code == 200
    assert me_resp.json() == {"username": "admin1"}

    logout_resp = client.post("/api/v1/auth/logout")
    assert logout_resp.status_code == 200
    assert logout_resp.json() == {"ok": True}


def test_login_failure_generic_message_and_lockout(monkeypatch: pytest.MonkeyPatch) -> None:
    active_user = _make_user(username="admin1", is_active=True)
    inactive_user = _make_user(user_id=2, username="inactive", is_active=False)
    client = _make_client(
        monkeypatch,
        {"admin1": active_user, "inactive": inactive_user},
    )

    r_unknown = client.post(
        "/api/v1/auth/login",
        json={"username": "nobody", "password": SYNTHETIC_PASSWORD},
    )
    r_wrong = client.post(
        "/api/v1/auth/login",
        json={"username": "admin1", "password": "wrong-password-123"},
    )
    r_inactive = client.post(
        "/api/v1/auth/login",
        json={"username": "inactive", "password": SYNTHETIC_PASSWORD},
    )

    assert r_unknown.status_code == 401
    assert r_wrong.status_code == 401
    assert r_inactive.status_code == 401
    assert (
        r_unknown.json()["error"]["message"]
        == r_wrong.json()["error"]["message"]
        == r_inactive.json()["error"]["message"]
    )

    # Exhaust 5 attempts for admin1
    for _ in range(4):
        client.post(
            "/api/v1/auth/login",
            json={"username": "admin1", "password": "wrong-password-123"},
        )
    r_locked = client.post(
        "/api/v1/auth/login",
        json={"username": "admin1", "password": SYNTHETIC_PASSWORD},
    )
    assert r_locked.status_code == 429
    assert r_locked.json()["error"]["code"] == "RATE_LIMITED"


def test_admin_router_rejects_unauthenticated_inactive_and_bad_origin(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user = _make_user(is_active=True)
    client = _make_client(
        monkeypatch,
        {"admin1": user},
        with_throwaway_admin_route=True,
    )

    assert client.get("/api/v1/admin/_throwaway").status_code == 401

    login_resp = client.post(
        "/api/v1/auth/login",
        json={"username": "admin1", "password": SYNTHETIC_PASSWORD},
    )
    assert login_resp.status_code == 200
    assert client.get("/api/v1/admin/_throwaway").status_code == 200

    bad_origin = client.post(
        "/api/v1/admin/_throwaway_post",
        headers={"Origin": "https://evil.example.com"},
    )
    assert bad_origin.status_code == 403

    # Deactivate user in store -> subsequent request rejected
    inactive = _make_user(is_active=False)
    monkeypatch.setattr(admin_users, "get_by_id", lambda _conn, _uid: inactive)
    assert client.get("/api/v1/admin/_throwaway").status_code == 401


def test_cli_create_admin_uses_argon2_hash(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, Any] = {}

    class _FakeConn:
        def __enter__(self) -> "_FakeConn":
            return self

        def __exit__(self, *_args: object) -> None:
            pass

        def commit(self) -> None:
            captured["committed"] = True

    monkeypatch.setattr(cli.getpass, "getpass", lambda _prompt: SYNTHETIC_PASSWORD)
    monkeypatch.setattr(cli.psycopg, "connect", lambda *_a, **_kw: _FakeConn())
    monkeypatch.setattr(admin_users, "get_by_username", lambda _conn, _u: None)

    def _fake_create(_conn: Any, username: str, password_hash: str) -> AdminUser:
        captured["username"] = username
        captured["password_hash"] = password_hash
        return _make_user(username=username)

    monkeypatch.setattr(admin_users, "create_admin_user", _fake_create)

    cli.main(["create-admin", "alice"])
    assert captured["username"] == "alice"
    assert str(captured["password_hash"]).startswith("$argon2id$")
    assert verify_password(SYNTHETIC_PASSWORD, captured["password_hash"]) is True
    assert captured.get("committed") is True
