"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useState } from "react";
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
const DEFAULT_MAX_ZOOM = 19;

type FitMode = "cover" | "contain";

function parseFitMode(raw: string | undefined): FitMode {
  return raw?.trim().toLowerCase() === "contain" ? "contain" : "cover";
}

function getBoundsCenter(bounds: LatLngBoundsExpression): LatLngTuple {
  const b = bounds as [[number, number], [number, number]];
  return [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2];
}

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

function parseMaxZoom(raw: string | undefined): number {
  if (!raw) return DEFAULT_MAX_ZOOM;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 && n <= 22 ? n : DEFAULT_MAX_ZOOM;
}

function BoundsFitter({
  bounds,
  fitMode,
}: {
  bounds: LatLngBoundsExpression;
  fitMode: FitMode;
}) {
  const map = useMap();

  useEffect(() => {
    const apply = (initial: boolean) => {
      map.invalidateSize();
      if (fitMode === "cover") {
        const minZoom = map.getBoundsZoom(bounds, true);
        map.setMinZoom(minZoom);
        if (initial) {
          map.setView(getBoundsCenter(bounds), minZoom, { animate: false });
        } else {
          if (map.getZoom() < minZoom) {
            map.setZoom(minZoom, { animate: false });
          }
          map.panInsideBounds(bounds, { animate: false });
        }
      } else {
        map.fitBounds(bounds);
        map.setMinZoom(map.getBoundsZoom(bounds));
      }
    };

    apply(true);

    const onResize = () => apply(false);
    window.addEventListener("resize", onResize);

    const container =
      typeof map.getContainer === "function" ? map.getContainer() : null;
    const observer =
      container && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(onResize)
        : null;
    if (observer && container) {
      observer.observe(container);
    }

    return () => {
      window.removeEventListener("resize", onResize);
      observer?.disconnect();
    };
  }, [map, bounds, fitMode]);

  return null;
}

function ResetViewControl({
  center,
  zoom,
  bounds,
  fitMode,
}: {
  center: LatLngTuple;
  zoom: number;
  bounds?: LatLngBoundsExpression;
  fitMode: FitMode;
}) {
  const map = useMap();
  const handleReset = () => {
    if (!bounds) {
      map.setView(center, zoom);
      return;
    }
    if (fitMode === "cover") {
      const minZoom = map.getBoundsZoom(bounds, true);
      map.setMinZoom(minZoom);
      map.setView(getBoundsCenter(bounds), minZoom);
    } else {
      map.fitBounds(bounds);
    }
  };

  return (
    <div className="pointer-events-auto absolute bottom-6 right-3 z-[400]">
      <button
        type="button"
        onClick={handleReset}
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
  { id: "boundary", label: "DOHS Boundary", enabled: false },
  { id: "plots", label: "Plots", enabled: true },
  { id: "roads", label: "Roads", enabled: false },
  { id: "avenues", label: "Avenues", enabled: false },
] as const;

export function MapView({
  showLayerPanel = false,
  plotLayerProps,
  className = "h-full w-full",
}: MapViewProps) {
  const [plotsVisible, setPlotsVisible] = useState(true);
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
  const maxZoom = useMemo(
    () => parseMaxZoom(process.env.NEXT_PUBLIC_MAP_MAX_ZOOM),
    []
  );
  const maxBounds = useMemo(
    () => parseMaxBounds(process.env.NEXT_PUBLIC_MAP_MAX_BOUNDS),
    []
  );
  const fitMode = useMemo(
    () => parseFitMode(process.env.NEXT_PUBLIC_MAP_FIT_MODE),
    []
  );

  return (
    <div className={`relative ${className}`}>
      <MapContainer
        center={center}
        zoom={zoom}
        maxZoom={maxZoom}
        zoomSnap={0.25}
        zoomDelta={0.5}
        maxBounds={maxBounds}
        maxBoundsViscosity={1.0}
        zoomControl={false}
        className="h-full w-full z-0 !bg-bg"
      >
        <TileLayer
          url={tileUrl}
          attribution={tileAttribution}
          bounds={maxBounds}
          maxZoom={maxZoom}
        />
        {maxBounds ? (
          <BoundsFitter bounds={maxBounds} fitMode={fitMode} />
        ) : null}
        <ZoomControl position="topright" />
        <ScaleControl position="bottomleft" imperial={false} />
        <ResetViewControl
          center={center}
          zoom={zoom}
          bounds={maxBounds}
          fitMode={fitMode}
        />
        {plotLayerProps && (!showLayerPanel || plotsVisible) ? (
          <PlotLayer {...plotLayerProps} />
        ) : null}
      </MapContainer>

      {showLayerPanel ? (
        <aside
          aria-label="Map layers"
          className="absolute right-3 top-28 z-[400] w-56 rounded-card border border-border bg-surface p-3 shadow-card"
        >
          <p className="text-sm font-semibold text-ink">Map Layers</p>
          <ul className="mt-2 space-y-2">
            {LAYER_TOGGLES.map((layer) => {
              if (layer.id === "plots") {
                return (
                  <li key={layer.id}>
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
                      <input
                        type="checkbox"
                        checked={plotsVisible}
                        onChange={(e) => setPlotsVisible(e.target.checked)}
                        className="h-4 w-4 rounded border-border accent-primary"
                      />
                      <span>{layer.label}</span>
                    </label>
                  </li>
                );
              }
              return (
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
              );
            })}
          </ul>
        </aside>
      ) : null}
    </div>
  );
}
