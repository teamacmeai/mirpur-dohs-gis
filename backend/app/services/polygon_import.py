"""Polygon ingestion and matching report service (PH-13, C4)."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any

from psycopg import Connection

from app.domain.plot_key import normalize_plot_key
from app.repositories import plot_geometry as geom_repo
from app.repositories import properties_write

VALID_MODES: frozenset[str] = frozenset({"fill-missing", "update-imported", "replace-all"})
_ALLOWED_CRS_NAMES: frozenset[str] = frozenset(
    {
        "EPSG:4326",
        "URN:OGC:DEF:CRS:OGC:1.3:CRS84",
        "URN:OGC:DEF:CRS:EPSG::4326",
        "OGC:1.3:CRS84",
    }
)
_KEY_ALIASES: tuple[str, ...] = ("plot_key", "plot_no", "plot")


class PolygonImportError(ValueError):
    """Raised when the GeoJSON file or import arguments are invalid."""


@dataclass
class PolygonImportReport:
    mode: str
    dry_run: bool
    total_features: int = 0
    matched: int = 0
    written: int = 0
    unchanged: int = 0
    repaired: int = 0
    skipped_null_geometry: int = 0
    skipped_missing_key: int = 0
    skipped_unparseable_keys: list[str] = field(default_factory=list)
    skipped_existing: list[dict[str, str]] = field(default_factory=list)
    polygons_without_property: list[str] = field(default_factory=list)
    properties_without_polygon: list[str] = field(default_factory=list)
    duplicate_keys: list[str] = field(default_factory=list)
    invalid_geometries: list[dict[str, Any]] = field(default_factory=list)

    def format_text(self) -> str:
        action = "Would write" if self.dry_run else "Written"
        lines = [
            f"Polygon import report (mode={self.mode}, dry_run={self.dry_run})",
            f"  Total features:             {self.total_features}",
            f"  Matched to properties:      {self.matched}",
            f"  {action}:{' ' * (27 - len(action))}{self.written}",
            f"  Unchanged (already equal):  {self.unchanged}",
            f"  Repaired (--make-valid):    {self.repaired}",
            f"  Skipped (null/bad geom):    {self.skipped_null_geometry}",
            f"  Skipped (missing key):      {self.skipped_missing_key}",
            f"  Skipped (unparseable key):  {len(self.skipped_unparseable_keys)}",
            f"  Skipped (existing shape):   {len(self.skipped_existing)}",
            f"  Polygons with no property:  {len(self.polygons_without_property)}",
            f"  Properties with no polygon: {len(self.properties_without_polygon)}",
            f"  Duplicate keys in file:     {len(self.duplicate_keys)}",
            f"  Invalid geometries:         {len(self.invalid_geometries)}",
        ]
        if self.skipped_unparseable_keys:
            lines.append(f"  Unparseable keys: {', '.join(self.skipped_unparseable_keys[:20])}")
        if self.duplicate_keys:
            lines.append(f"  Duplicate keys: {', '.join(self.duplicate_keys[:20])}")
        if self.polygons_without_property:
            lines.append(
                f"  Unmatched polygons: {', '.join(self.polygons_without_property[:20])}"
            )
        if self.properties_without_polygon:
            lines.append(
                f"  Properties missing polygon: {', '.join(self.properties_without_polygon[:20])}"
            )
        if self.skipped_existing:
            sample = ", ".join(
                f"{item['plot_key']} ({item['reason']})" for item in self.skipped_existing[:20]
            )
            lines.append(f"  Skipped existing: {sample}")
        if self.invalid_geometries:
            sample = ", ".join(
                f"{item.get('plot_key') or f'feature#{item['index']}'} ({item['reason']})"
                for item in self.invalid_geometries[:20]
            )
            lines.append(f"  Invalid geometries detail: {sample}")
        return "\n".join(lines)


def _check_crs(data: dict[str, Any]) -> None:
    crs = data.get("crs")
    if crs is None:
        return
    if not isinstance(crs, dict):
        raise PolygonImportError("Invalid GeoJSON 'crs' member; expected EPSG:4326.")
    props = crs.get("properties")
    name = props.get("name") if isinstance(props, dict) else None
    if not isinstance(name, str) or name.strip().upper() not in _ALLOWED_CRS_NAMES:
        raise PolygonImportError(
            f"Unsupported CRS '{name}'. Export the GeoJSON in EPSG:4326 (WGS84)."
        )


def _first_coord_pair(coords: Any) -> tuple[float, float] | None:
    if not isinstance(coords, list) or not coords:
        return None
    if (
        isinstance(coords[0], int | float)
        and len(coords) >= 2
        and isinstance(coords[1], int | float)
    ):
        return float(coords[0]), float(coords[1])
    return _first_coord_pair(coords[0])


def _extract_raw_key(properties: Any) -> str | None:
    if not isinstance(properties, dict):
        return None
    for alias in _KEY_ALIASES:
        if alias in properties and properties[alias] is not None:
            val = properties[alias]
            if isinstance(val, bool):
                continue
            if isinstance(val, int):
                return str(val)
            if isinstance(val, float):
                return str(int(val)) if val.is_integer() else repr(val)
            text = str(val).strip()
            if text:
                return text
    return None


def import_polygons(
    conn: Connection[dict[str, Any]],
    geojson_data: dict[str, Any],
    *,
    dry_run: bool = False,
    make_valid: bool = False,
    mode: str = "fill-missing",
    yes: bool = False,
) -> PolygonImportReport:
    """Validate, match, and optionally load C4 GeoJSON polygons into plot_geometry."""
    if mode not in VALID_MODES:
        raise PolygonImportError(
            f"Invalid mode '{mode}'. Choose one of: {', '.join(sorted(VALID_MODES))}."
        )
    if mode == "replace-all" and not yes:
        raise PolygonImportError("Mode 'replace-all' requires --yes to confirm overwriting shapes.")

    if not isinstance(geojson_data, dict) or geojson_data.get("type") != "FeatureCollection":
        raise PolygonImportError("GeoJSON root must be a FeatureCollection.")
    features = geojson_data.get("features")
    if not isinstance(features, list):
        raise PolygonImportError("GeoJSON FeatureCollection must contain a 'features' array.")

    _check_crs(geojson_data)

    active_props = geom_repo.list_active_properties_by_plot_key(conn)
    existing_sources = geom_repo.list_existing_geometry_sources(conn)

    report = PolygonImportReport(mode=mode, dry_run=dry_run, total_features=len(features))
    seen_keys: set[str] = set()
    dup_keys_seen: set[str] = set()

    for idx, feat in enumerate(features):
        if not isinstance(feat, dict):
            report.skipped_null_geometry += 1
            continue

        geom = feat.get("geometry")
        if not isinstance(geom, dict) or geom.get("type") not in {"Polygon", "MultiPolygon"}:
            report.skipped_null_geometry += 1
            continue

        pair = _first_coord_pair(geom.get("coordinates"))
        if pair is not None:
            lon, lat = pair
            if not (-180.0 <= lon <= 180.0 and -90.0 <= lat <= 90.0):
                raise PolygonImportError(
                    f"Feature #{idx} has coordinates ({lon}, {lat}) outside WGS84 lon/lat bounds. "
                    "Export the GeoJSON in EPSG:4326 (WGS84)."
                )

        raw_key = _extract_raw_key(feat.get("properties"))
        if raw_key is None:
            report.skipped_missing_key += 1
            continue

        plot_key, warning = normalize_plot_key(raw_key)
        if warning is not None or plot_key is None:
            report.skipped_unparseable_keys.append(raw_key)
            continue

        if plot_key in seen_keys:
            if plot_key not in dup_keys_seen:
                dup_keys_seen.add(plot_key)
                report.duplicate_keys.append(plot_key)
            continue
        seen_keys.add(plot_key)

        validation = geom_repo.validate_geometry(
            conn, json.dumps(geom), make_valid=make_valid
        )
        if not validation["is_valid"]:
            report.invalid_geometries.append(
                {
                    "index": idx,
                    "plot_key": plot_key,
                    "reason": validation["reason"],
                }
            )
            continue

        if validation["was_repaired"]:
            report.repaired += 1

        property_id = active_props.get(plot_key)
        if property_id is None:
            report.polygons_without_property.append(plot_key)
            continue

        report.matched += 1
        existing_source = existing_sources.get(property_id)

        if existing_source is not None:
            if mode == "fill-missing":
                report.skipped_existing.append({"plot_key": plot_key, "reason": "exists"})
                continue
            if mode == "update-imported" and existing_source == "app":
                report.skipped_existing.append({"plot_key": plot_key, "reason": "source=app"})
                continue

        normalized_geom_json = str(validation["geom_json"])
        if dry_run:
            report.written += 1
            continue

        outcome = geom_repo.upsert_geometry(
            conn,
            property_id,
            normalized_geom_json,
            source="qgis_import",
        )
        if outcome == "unchanged":
            report.unchanged += 1
        else:
            report.written += 1
            properties_write.insert_history(
                conn,
                property_id=property_id,
                changed_by=None,
                source="import",
                batch_id=None,
                field="__geometry__",
                old_value=existing_source,
                new_value="qgis_import",
                reason=f"polygon_import:{mode}",
            )

    report.properties_without_polygon = sorted(
        key for key in active_props if key not in seen_keys
    )

    if not dry_run:
        conn.commit()

    return report
