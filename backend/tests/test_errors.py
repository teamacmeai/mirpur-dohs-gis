from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config import Settings
from app.errors import AppError
from app.main import create_app


def test_not_found_error_envelope_and_no_store_header(client: TestClient) -> None:
    response = client.get("/api/v1/does-not-exist")
    assert response.status_code == 404
    assert response.json() == {
        "error": {
            "code": "NOT_FOUND",
            "message": "Not Found",
        }
    }
    assert response.headers.get("Cache-Control") == "no-store"


def test_app_error_envelope(test_app: FastAPI) -> None:
    @test_app.get("/api/v1/test-app-error")
    def _raise_app_error() -> None:
        raise AppError(409, "CONFLICT_PLOT_KEY", "Plot key already exists.")

    with TestClient(test_app) as test_client:
        response = test_client.get("/api/v1/test-app-error")

    assert response.status_code == 409
    assert response.json() == {
        "error": {
            "code": "CONFLICT_PLOT_KEY",
            "message": "Plot key already exists.",
        }
    }
    assert response.headers.get("Cache-Control") == "no-store"


def test_prod_disables_docs_and_openapi() -> None:
    settings = Settings(
        ENV="prod",
        JWT_SECRET="p" * 40,
        DATABASE_URL="postgresql://user:pass@db:5432/app",
        _env_file=None,
    )
    prod_app = create_app(settings=settings, init_db_pool=False)
    with TestClient(prod_app) as prod_client:
        assert prod_client.get("/docs").status_code == 404
        assert prod_client.get("/openapi.json").status_code == 404
