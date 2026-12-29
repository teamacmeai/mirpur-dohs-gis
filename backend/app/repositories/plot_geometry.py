"""Repository for plot_geometry PostGIS operations and C4 map queries."""

from __future__ import annotations

import json
from typing import Any

from psycopg import Connection


def list_active_properties_by_plot_key(
    conn: Connection[dict[str, Any]],
) -> dict[str, int]:
    """Return mapping of plot_key -> property_id for non-deleted properties."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, plot_key
            FROM property
            WHERE deleted_at IS NULL AND plot_key IS NOT NULL
            """
        )
        return {str(row["plot_key"]): int(row["id"]) for row in cur.fetchall()}


def list_existing_geometry_sources(
    conn: Connection[dict[str, Any]],
) -> dict[int, str]:
    """Return mapping of property_id -> source for existing plot geometries."""
    with conn.cursor() as cur:
        cur.execute("SELECT property_id, source FROM plot_geometry")
        return {int(row["property_id"]): str(row["source"]) for row in cur.fetchall()}


def validate_geometry(
    conn: Connection[dict[str, Any]],
    geom_json: str,
    *,
    make_valid: bool,
) -> dict[str, Any]:
    """Validate GeoJSON Polygon/MultiPolygon via PostGIS.

    Returns dict with keys: is_valid, was_repaired, reason, geom_json (normalized MultiPolygon).
    """
    with conn.cursor() as cur:
        cur.execute(
            """
            WITH raw AS (
                SELECT ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326) AS g
            )
            SELECT
                ST_IsValid(g) AS is_valid,
                ST_IsValidReason(g) AS reason,
                ST_IsEmpty(g) AS is_empty,
                ST_AsGeoJSON(
                    ST_Multi(ST_CollectionExtract(g, 3))
                ) AS multi_json
            FROM raw
            """,
            (geom_json,),
        )
        row = cur.fetchone()

    if row is None or row["is_empty"]:
        return {
            "is_valid": False,
            "was_repaired": False,
            "reason": "Empty geometry",
            "geom_json": None,
        }

    if row["is_valid"] and row["multi_json"] is not None:
        return {
            "is_valid": True,
            "was_repaired": False,
            "reason": None,
            "geom_json": str(row["multi_json"]),
        }

    if not make_valid:
        return {
            "is_valid": False,
            "was_repaired": False,
            "reason": str(row["reason"] or "Invalid geometry"),
            "geom_json": None,
        }

    with conn.cursor() as cur:
        cur.execute(
            """
            WITH repaired AS (
                SELECT ST_Multi(
                    ST_CollectionExtract(
                        ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326)),
                        3
                    )
                ) AS g
            )
            SELECT
                ST_IsValid(g) AS is_valid,
                ST_IsValidReason(g) AS reason,
                ST_IsEmpty(g) AS is_empty,
                ST_AsGeoJSON(g) AS multi_json
            FROM repaired
            """,
            (geom_json,),
        )
        rep = cur.fetchone()

    if rep is None or rep["is_empty"] or not rep["is_valid"] or rep["multi_json"] is None:
        return {
            "is_valid": False,
            "was_repaired": False,
            "reason": str(rep["reason"] if rep else "Could not repair geometry"),
            "geom_json": None,
        }

    return {
        "is_valid": True,
        "was_repaired": True,
        "reason": None,
        "geom_json": str(rep["multi_json"]),
    }


def upsert_geometry(
    conn: Connection[dict[str, Any]],
    property_id: int,
    geom_json: str,
    *,
    source: str = "qgis_import",
) -> str:
    """Upsert a valid MultiPolygon GeoJSON string into plot_geometry.

    Returns 'inserted', 'updated', or 'unchanged'.
    """
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT source, ST_Equals(geom, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326))) AS eq
            FROM plot_geometry
            WHERE property_id = %s
            """,
            (geom_json, property_id),
        )
        existing = cur.fetchone()

    if existing is None:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO plot_geometry (property_id, geom, source, updated_at)
                VALUES (%s, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326)), %s, NOW())
                """,
                (property_id, geom_json, source),
            )
        return "inserted"

    if bool(existing["eq"]) and str(existing["source"]) == source:
        return "unchanged"

    with conn.cursor() as cur:
        cur.execute(
            """
            UPDATE plot_geometry
            SET geom = ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326)),
                source = %s,
                updated_at = NOW()
            WHERE property_id = %s
            """,
            (geom_json, source, property_id),
        )
    return "updated"


def list_map_features(conn: Connection[dict[str, Any]]) -> list[dict[str, Any]]:
    """Return C4 GeoJSON features for non-deleted properties with id and plot_key only."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT p.id, p.plot_key, ST_AsGeoJSON(g.geom) AS geometry
            FROM plot_geometry g
            JOIN property p ON p.id = g.property_id
            WHERE p.deleted_at IS NULL
            ORDER BY p.plot_key ASC NULLS LAST, p.id ASC
            """
        )
        rows = cur.fetchall()

    return [
        {
            "type": "Feature",
            "geometry": json.loads(str(row["geometry"])),
            "properties": {
                "id": int(row["id"]),
                "plot_key": row["plot_key"],
            },
        }
        for row in rows
    ]
