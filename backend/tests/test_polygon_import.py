"""DB tests for polygon ingestion, matching report, modes, and C4 map output (PH-13)."""

from __future__ import annotations

import os
from collections.abc import Generator
from typing import Any

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

from app.config import get_settings
from app.main import create_app
from app.repositories import admin_users
from app.services.auth import create_access_token, hash_password
from app.services.polygon_import import PolygonImportError, import_polygons


def _square(lon: float, lat: float, size: float = 0.001) -> dict[str, Any]:
    return {
        "type": "Polygon",
        "coordinates": [
            [
                [lon, lat],
                [lon + size, lat],
                [lon + size, lat + size],
                [lon, lat + size],
                [lon, lat],
            ]
        ],
    }


def _bowtie(lon: float, lat: float, size: float = 0.001) -> dict[str, Any]:
    """Self-intersecting invalid polygon."""
    return {
        "type": "Polygon",
        "coordinates": [
            [
                [lon, lat],
                [lon + size, lat + size],
                [lon + size, lat],
                [lon, lat + size],
                [lon, lat],
            ]
        ],
    }


@pytest.fixture()
def db_url() -> str:
    url = os.environ.get("TEST_DATABASE_URL") or os.environ.get("DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL / DATABASE_URL not set")
    return url


@pytest.fixture()
def migrated_conn(db_url: str) -> Generator[psycopg.Connection[dict[str, Any]], None, None]:
    cfg = Config("alembic.ini")
    cfg.set_main_option("sqlalchemy.url", db_url.replace("postgresql://", "postgresql+psycopg://"))
    command.upgrade(cfg, "head")
    with psycopg.connect(db_url, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                TRUNCATE plot_geometry, property_history, property,
                         import_warning, import_row, import_batch, admin_user
                RESTART IDENTITY CASCADE
                """
            )
        conn.commit()
        yield conn
        conn.rollback()
        with conn.cursor() as cur:
            cur.execute(
                """
                TRUNCATE plot_geometry, property_history, property,
                         import_warning, import_row, import_batch, admin_user
                RESTART IDENTITY CASCADE
                """
            )
        conn.commit()


def _seed_property(
    conn: psycopg.Connection[dict[str, Any]],
    *,
    identity_key: str,
    plot_key: str | None,
    raw_plot: str,
) -> int:
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO property (identity_key, source, plot_key_derived, plot_key, raw_plot)
            VALUES (%s, 'import', %s, %s, %s)
            RETURNING id
            """,
            (identity_key, plot_key, plot_key, raw_plot),
        )
        row = cur.fetchone()
    assert row is not None
    return int(row["id"])


@pytest.mark.db
def test_polygon_import_happy_path_and_idempotent(
    migrated_conn: psycopg.Connection[dict[str, Any]],
) -> None:
    p1 = _seed_property(migrated_conn, identity_key="0101", plot_key="0101", raw_plot="101")
    _seed_property(migrated_conn, identity_key="0102", plot_key="0102", raw_plot="102")
    _seed_property(migrated_conn, identity_key="0103", plot_key="0103", raw_plot="103")

    fc = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"plot_no": "101"},
                "geometry": _square(90.369, 23.837),
            },
            {
                "type": "Feature",
                "properties": {"plot": 102},
                "geometry": _square(90.371, 23.837),
            },
            {
                "type": "Feature",
                "properties": {"plot_key": "0999"},
                "geometry": _square(90.373, 23.837),
            },
            {
                "type": "Feature",
                "properties": {"plot_no": "101"},
                "geometry": _square(90.375, 23.837),
            },
            {
                "type": "Feature",
                "properties": {"plot_no": "0104"},
                "geometry": None,
            },
            {
                "type": "Feature",
                "properties": {},
                "geometry": _square(90.377, 23.837),
            },
        ],
    }

    report = import_polygons(migrated_conn, fc, dry_run=False, mode="fill-missing")
    assert report.matched == 2
    assert report.written == 2
    assert report.polygons_without_property == ["0999"]
    assert report.properties_without_polygon == ["0103"]
    assert report.duplicate_keys == ["0101"]
    assert report.skipped_null_geometry == 1
    assert report.skipped_missing_key == 1

    with migrated_conn.cursor() as cur:
        cur.execute(
            """
            SELECT field, old_value, new_value, source
            FROM property_history
            WHERE property_id = %s AND field = '__geometry__'
            """,
            (p1,),
        )
        hist = cur.fetchall()
    assert len(hist) == 1
    assert hist[0]["old_value"] is None
    assert hist[0]["new_value"] == "qgis_import"

    # Re-run in fill-missing is idempotent
    report2 = import_polygons(migrated_conn, fc, dry_run=False, mode="fill-missing")
    assert report2.written == 0
    assert len(report2.skipped_existing) == 2

    # Re-run in update-imported reports unchanged and writes no duplicate history
    report3 = import_polygons(migrated_conn, fc, dry_run=False, mode="update-imported")
    assert report3.written == 0
    assert report3.unchanged == 2


@pytest.mark.db
def test_polygon_import_dry_run_writes_nothing(
    migrated_conn: psycopg.Connection[dict[str, Any]],
) -> None:
    p1 = _seed_property(migrated_conn, identity_key="0201", plot_key="0201", raw_plot="201")
    fc = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"plot_no": "201"},
                "geometry": _square(90.369, 23.837),
            }
        ],
    }

    report = import_polygons(migrated_conn, fc, dry_run=True)
    assert report.written == 1
    with migrated_conn.cursor() as cur:
        cur.execute("SELECT COUNT(*) AS cnt FROM plot_geometry WHERE property_id = %s", (p1,))
        row = cur.fetchone()
    assert row is not None and int(row["cnt"]) == 0


@pytest.mark.db
def test_polygon_import_invalid_geometry_and_make_valid(
    migrated_conn: psycopg.Connection[dict[str, Any]],
) -> None:
    _seed_property(migrated_conn, identity_key="0301", plot_key="0301", raw_plot="301")
    fc = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"plot_key": "0301"},
                "geometry": _bowtie(90.369, 23.837),
            }
        ],
    }

    report_skip = import_polygons(migrated_conn, fc, dry_run=False, make_valid=False)
    assert report_skip.written == 0
    assert len(report_skip.invalid_geometries) == 1

    report_fix = import_polygons(migrated_conn, fc, dry_run=False, make_valid=True)
    assert report_fix.written == 1
    assert report_fix.repaired == 1


@pytest.mark.db
def test_polygon_import_modes_and_crs_rejection(
    migrated_conn: psycopg.Connection[dict[str, Any]],
) -> None:
    p1 = _seed_property(migrated_conn, identity_key="0401", plot_key="0401", raw_plot="401")
    bad_crs = {
        "type": "FeatureCollection",
        "crs": {"type": "name", "properties": {"name": "EPSG:32646"}},
        "features": [],
    }
    with pytest.raises(PolygonImportError, match="EPSG:4326"):
        import_polygons(migrated_conn, bad_crs)

    fc = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"plot_key": "0401"},
                "geometry": _square(90.369, 23.837),
            }
        ],
    }
    with pytest.raises(PolygonImportError, match="--yes"):
        import_polygons(migrated_conn, fc, mode="replace-all", yes=False)

    # Seed an app-edited shape
    import_polygons(migrated_conn, fc, mode="fill-missing")
    with migrated_conn.cursor() as cur:
        cur.execute("UPDATE plot_geometry SET source = 'app' WHERE property_id = %s", (p1,))

    fc_moved = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"plot_key": "0401"},
                "geometry": _square(90.370, 23.838),
            }
        ],
    }
    rep_upd = import_polygons(migrated_conn, fc_moved, mode="update-imported")
    assert rep_upd.written == 0
    assert rep_upd.skipped_existing == [{"plot_key": "0401", "reason": "source=app"}]

    rep_all = import_polygons(migrated_conn, fc_moved, mode="replace-all", yes=True)
    assert rep_all.written == 1


@pytest.mark.db
def test_map_plots_endpoint_c4_and_auth(
    migrated_conn: psycopg.Connection[dict[str, Any]],
) -> None:
    p1 = _seed_property(migrated_conn, identity_key="0501", plot_key="0501", raw_plot="501")
    admin = admin_users.create_admin_user(
        migrated_conn, "poly_admin_test", hash_password("TestPassword123!")
    )
    fc = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"plot_key": "0501", "extra_secret": "must_not_leak"},
                "geometry": _square(90.369, 23.837),
            }
        ],
    }
    import_polygons(migrated_conn, fc, mode="fill-missing")
    migrated_conn.commit()

    settings = get_settings()
    token = create_access_token(admin.id, settings.JWT_SECRET, settings.JWT_TTL_MINUTES)

    app = create_app()
    with TestClient(app) as client:
        unauth = client.get("/api/v1/admin/map/plots")
        assert unauth.status_code == 401

        client.cookies.set("dohs_session", token)
        res = client.get("/api/v1/admin/map/plots")
        assert res.status_code == 200
        body = res.json()
        assert body["type"] == "FeatureCollection"
        assert len(body["features"]) == 1
        props = body["features"][0]["properties"]
        assert set(props.keys()) == {"id", "plot_key"}
        assert props["id"] == p1
        assert props["plot_key"] == "0501"

        detail = client.get(f"/api/v1/admin/plots/{p1}")
        assert detail.status_code == 200
        assert detail.json()["has_geometry"] is True
