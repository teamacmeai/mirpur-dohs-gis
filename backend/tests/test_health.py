from collections.abc import Iterator
from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.db import get_conn
from tests.conftest import FakeConnection


def test_health_live(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert "X-Request-ID" in response.headers


def test_health_ready_ok(client: TestClient) -> None:
    response = client.get("/api/v1/health/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready"}
    assert "X-Request-ID" in response.headers


def test_health_ready_db_failure(test_app: FastAPI) -> None:
    def _failing_conn() -> Iterator[Any]:
        yield FakeConnection(fail=True)

    test_app.dependency_overrides[get_conn] = _failing_conn
    with TestClient(test_app) as failing_client:
        response = failing_client.get("/api/v1/health/ready")

    assert response.status_code == 503
    assert response.json() == {
        "error": {
            "code": "SERVICE_UNAVAILABLE",
            "message": "Database is not reachable.",
        }
    }
