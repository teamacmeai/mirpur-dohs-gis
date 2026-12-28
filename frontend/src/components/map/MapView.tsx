"use client";

import "leaflet/dist/leaflet.css";
import { useMemo } from "react";
import {
  MapContainer,
  ScaleControl,
  TileLayer,
  ZoomControl,
  useMap,
} from "react-leaflet";
import type { LatLngBoundsExpression, LatLngTuple } from "leaflet";
import { PlotLayer, type PlotLayerProps } from "./PlotLayer";

const DEFAULT_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const DEFAULT_TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const DEFAULT_CENTER: LatLngTuple = [23.8375, 90.3695];
const DEFAULT_ZOOM = 15;

function parseCenter(raw: string | undefined): LatLngTuple {
  if (!raw) return DEFAULT_CENTER;
  const parts = raw.split(",").map((p) => Number(p.trim()));
  if (
    parts.length === 2 &&
    Number.isFinite(parts[0]) &&
    Number.isFinite(parts[1])
  ) {
    return [parts[0], parts[1]];
  }
  return DEFAULT_CENTER;
}

function parseZoom(raw: string | undefined): number {
  if (!raw) return DEFAULT_ZOOM;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 && n <= 22 ? n : DEFAULT_ZOOM;
}

function parseMaxBounds(raw: string | undefined): LatLngBoundsExpression | undefined {
  if (!raw || raw.trim() === "") return undefined;
  const parts = raw.split(",").map((p) => Number(p.trim()));
  if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
    return [
      [parts[0], parts[1]],
      [parts[2], parts[3]],
    ];
  }
  return undefined;
}

function ResetViewControl({
  center,
  zoom,
}: {
  center: LatLngTuple;
  zoom: number;
}) {
  const map = useMap();
  return (
    <div className="pointer-events-auto absolute bottom-6 right-3 z-[400]">
      <button
        type="button"
        onClick={() => map.setView(center, zoom)}
        aria-label="Reset map view"
        className="flex h-12 items-center rounded-card border border-border bg-surface px-4 text-sm font-semibold text-ink shadow-card hover:bg-bg focus:outline-none focus:ring-2 focus:ring-primary"
      >
        Reset view
      </button>
    </div>
  );
}

export interface MapViewProps {
  /** When true, renders the disabled layer toggle panel (admin only). */
  showLayerPanel?: boolean;
  /** Optional C5 PlotLayer props (renders nothing until PH-13/PH-14). */
  plotLayerProps?: PlotLayerProps;
  className?: string;
}

const LAYER_TOGGLES = [
  { id: "boundary", label: "DOHS Boundary" },
  { id: "plots", label: "Plots" },
  { id: "roads", label: "Roads" },
  { id: "avenues", label: "Avenues" },
] as const;

export function MapView({
  showLayerPanel = false,
  plotLayerProps,
  className = "h-full w-full",
}: MapViewProps) {
  const tileUrl = process.env.NEXT_PUBLIC_TILE_URL || DEFAULT_TILE_URL;
  const tileAttribution =
    process.env.NEXT_PUBLIC_TILE_ATTRIBUTION || DEFAULT_TILE_ATTRIBUTION;

  const center = useMemo(
    () => parseCenter(process.env.NEXT_PUBLIC_MAP_CENTER),
    []
  );
  const zoom = useMemo(
    () => parseZoom(process.env.NEXT_PUBLIC_MAP_ZOOM),
    []
  );
  const maxBounds = useMemo(
    () => parseMaxBounds(process.env.NEXT_PUBLIC_MAP_MAX_BOUNDS),
    []
  );

  return (
    <div className={`relative ${className}`}>
      <MapContainer
        center={center}
        zoom={zoom}
        maxBounds={maxBounds}
        zoomControl={false}
        className="h-full w-full z-0"
      >
        <TileLayer url={tileUrl} attribution={tileAttribution} />
        <ZoomControl position="topright" />
        <ScaleControl position="bottomleft" imperial={false} />
        <ResetViewControl center={center} zoom={zoom} />
        {plotLayerProps ? <PlotLayer {...plotLayerProps} /> : null}
      </MapContainer>

      {showLayerPanel ? (
        <aside
          aria-label="Map layers"
          className="absolute right-3 top-28 z-[400] w-56 rounded-card border border-border bg-surface p-3 shadow-card"
        >
          <p className="text-sm font-semibold text-ink">Map Layers</p>
          <p className="mt-0.5 text-xs text-ink-muted">
            Available when map shapes are added.
          </p>
          <ul className="mt-2 space-y-2">
            {LAYER_TOGGLES.map((layer) => (
              <li key={layer.id}>
                <label className="flex cursor-not-allowed items-center gap-2 text-sm text-ink-muted">
                  <input
                    type="checkbox"
                    disabled
                    aria-disabled="true"
                    className="h-4 w-4 rounded border-border"
                  />
                  <span>{layer.label}</span>
                </label>
              </li>
            ))}
          </ul>
        </aside>
      ) : null}
    </div>
  );
}
