"""DB tests for PH-07 admin-only plots API (runs against disposable db_test only)."""

from __future__ import annotations

import os
from collections.abc import Iterator
from pathlib import Path

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

from app.api.deps import SESSION_COOKIE_NAME
from app.config import Settings
from app.main import create_app
from app.repositories import admin_users
from app.services.auth import create_access_token, hash_password

pytestmark = pytest.mark.db

BACKEND_DIR = Path(__file__).resolve().parent.parent
TEST_DB_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql://dohs_test:dohs_test_password@db_test:5432/mirpur_dohs_test",
)
PSYCOPG_URL = TEST_DB_URL.replace("postgresql+psycopg://", "postgresql://", 1)
TEST_SECRET = "test-plots-secret-key-with-plenty-of-length-123456"


def _alembic_cfg() -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", TEST_DB_URL)
    return cfg


@pytest.fixture()
def plots_client() -> Iterator[tuple[TestClient, int]]:
    with psycopg.connect(PSYCOPG_URL, autocommit=True) as conn:
        conn.execute("DROP SCHEMA IF EXISTS public CASCADE;")
        conn.execute("CREATE SCHEMA public;")

    previous_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = TEST_DB_URL
    try:
        command.upgrade(_alembic_cfg(), "head")
    finally:
        if previous_url is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = previous_url

    with psycopg.connect(PSYCOPG_URL, row_factory=dict_row) as conn:
        admin = admin_users.create_admin_user(
            conn,
            username="plots_admin",
            password_hash=hash_password("ValidPass12345"),
        )
        conn.commit()
        admin_id = admin.id

    settings = Settings(
        ENV="dev",
        DATABASE_URL=TEST_DB_URL,
        JWT_SECRET=TEST_SECRET,
        JWT_TTL_MINUTES=60,
        COOKIE_SECURE=False,
    )
    app = create_app(settings=settings, init_db_pool=True)
    token = create_access_token(admin_id, TEST_SECRET, 60)

    with TestClient(app, cookies={SESSION_COOKIE_NAME: token}) as client:
        yield client, admin_id


def test_map_plots_returns_empty_c4_feature_collection(
    plots_client: tuple[TestClient, int],
) -> None:
    client, _ = plots_client
    resp = client.get("/api/v1/admin/map/plots")
    assert resp.status_code == 200
    assert resp.headers.get("cache-control") == "no-store"
    assert resp.json() == {"type": "FeatureCollection", "features": []}


def test_create_summary_search_patch_revert_delete_restore_and_history(
    plots_client: tuple[TestClient, int],
) -> None:
    client, _ = plots_client

    # Create manual plot
    create_resp = client.post(
        "/api/v1/admin/plots",
        json={
            "plot": "101",
            "road": "5",
            "avenue": "2",
            "name": "Synthetic Owner Alpha",
            "floors": 6,
            "apartments": 12,
        },
    )
    assert create_resp.status_code == 201
    assert create_resp.headers.get("cache-control") == "no-store"
    created = create_resp.json()
    plot_id = created["id"]
    assert created["source"] == "manual"
    assert created["plot_key"] == "0101"
    assert created["raw"]["plot"] is None
    assert created["has_geometry"] is False

    # Summary endpoint (with gzip request)
    summary_resp = client.get(
        "/api/v1/admin/plots/summary",
        headers={"Accept-Encoding": "gzip"},
    )
    assert summary_resp.status_code == 200
    assert summary_resp.headers.get("cache-control") == "no-store"
    summaries = summary_resp.json()
    assert len(summaries) == 1
    assert summaries[0]["id"] == plot_id
    assert summaries[0]["plot_key"] == "0101"
    assert summaries[0]["land_owner"] == "Synthetic Owner Alpha"

    # Search endpoint
    search_resp = client.get("/api/v1/admin/plots", params={"q": "alpha", "status": "active"})
    assert search_resp.status_code == 200
    data = search_resp.json()
    assert data["total"] == 1
    assert data["items"][0]["id"] == plot_id

    # Patch override
    patch_resp = client.patch(
        f"/api/v1/admin/plots/{plot_id}",
        json={"set": {"name": "Synthetic Owner Beta"}, "reason": "Name correction"},
    )
    assert patch_resp.status_code == 200
    patched = patch_resp.json()
    assert patched["name"] == "Synthetic Owner Beta"
    assert patched["raw"]["name"] is None
    assert patched["overrides"]["name"] == "Synthetic Owner Beta"

    # Revert override
    revert_resp = client.patch(
        f"/api/v1/admin/plots/{plot_id}",
        json={"revert": ["name"], "reason": "Undo correction"},
    )
    assert revert_resp.status_code == 200
    reverted = revert_resp.json()
    assert reverted["name"] is None
    assert "name" not in reverted["overrides"]

    # Soft delete
    del_resp = client.request(
        "DELETE",
        f"/api/v1/admin/plots/{plot_id}",
        json={"reason": "Duplicate entry"},
    )
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted_at"] is not None

    # Active list excludes deleted plot; deleted list includes it
    assert client.get("/api/v1/admin/plots", params={"status": "active"}).json()["total"] == 0
    assert client.get("/api/v1/admin/plots", params={"status": "deleted"}).json()["total"] == 1

    # Restore
    restore_resp = client.post(f"/api/v1/admin/plots/{plot_id}/restore")
    assert restore_resp.status_code == 200
    assert restore_resp.json()["deleted_at"] is None

    # History contains admin entries
    hist_resp = client.get(f"/api/v1/admin/plots/{plot_id}/history")
    assert hist_resp.status_code == 200
    hist = hist_resp.json()
    assert hist["total"] >= 4
    fields = {item["field"] for item in hist["items"]}
    assert {"name", "deleted_at"}.issubset(fields)
    assert all(item["source"] == "admin" for item in hist["items"])


def test_plot_key_conflict_returns_409(plots_client: tuple[TestClient, int]) -> None:
    client, _ = plots_client

    r1 = client.post("/api/v1/admin/plots", json={"plot": "205", "name": "Owner One"})
    assert r1.status_code == 201

    r2 = client.post("/api/v1/admin/plots", json={"plot": "0205", "name": "Owner Two"})
    assert r2.status_code == 409
    assert r2.json()["error"]["code"] == "CONFLICT_PLOT_KEY"

    r3 = client.post("/api/v1/admin/plots", json={"plot": "206", "name": "Owner Three"})
    assert r3.status_code == 201
    p3_id = r3.json()["id"]

    r4 = client.patch(
        f"/api/v1/admin/plots/{p3_id}",
        json={"set": {"plot_key": "0205"}, "reason": "Test conflict"},
    )
    assert r4.status_code == 409
    assert r4.json()["error"]["code"] == "CONFLICT_PLOT_KEY"
