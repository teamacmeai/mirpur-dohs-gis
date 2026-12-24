from collections.abc import Iterator
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config import Settings
from app.db import get_conn
from app.main import create_app


class FakeCursor:
    def __init__(self, row: dict[str, Any] | None = None, *, fail: bool = False) -> None:
        self._row = row
        self._fail = fail

    def __enter__(self) -> "FakeCursor":
        return self

    def __exit__(self, *_args: object) -> None:
        return None

    def execute(self, _sql: str) -> None:
        if self._fail:
            raise RuntimeError("db down")

    def fetchone(self) -> dict[str, Any] | None:
        return self._row


class FakeConnection:
    def __init__(self, row: dict[str, Any] | None = None, *, fail: bool = False) -> None:
        self._row = row
        self._fail = fail

    def cursor(self) -> FakeCursor:
        return FakeCursor(self._row, fail=self._fail)


@pytest.fixture()
def test_app() -> FastAPI:
    settings = Settings(ENV="test", DATABASE_URL="postgresql://test:test@localhost/test")
    app = create_app(settings=settings, init_db_pool=False)

    def _override_conn() -> Iterator[Any]:
        yield FakeConnection(row={"ok": 1})

    app.dependency_overrides[get_conn] = _override_conn
    return app


@pytest.fixture()
def client(test_app: FastAPI) -> Iterator[TestClient]:
    with TestClient(test_app) as test_client:
        yield test_client
