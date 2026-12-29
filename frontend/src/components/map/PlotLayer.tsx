"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L, {
  type GeoJSON as LeafletGeoJSON,
  type Layer,
  type LeafletMouseEvent,
  type Path,
} from "leaflet";
import { useMap } from "react-leaflet";
import { PlotTooltipCard } from "@/components/plot/PlotTooltipCard";
import type {
  PlotFeature,
  PlotFeatureCollection,
  PlotSummary,
} from "@/lib/types";
import {
  getJointMemberIds,
  getPlotStyle,
  resolvePlotState,
} from "./plotStyles";

/**
 * Contract C5: map_selection v1
 * Renders GeoJSON plot polygons using Leaflet's SVG renderer so CSS drop-shadow glow works.
 * Only calls onHover / onSelect and reads props; never fetches details or touches the URL.
 */
export interface PlotLayerProps {
  collection: PlotFeatureCollection | null;
  summaries: ReadonlyMap<number, PlotSummary>;
  selectedId: number | null;
  hoveredId: number | null;
  onHover: (id: number | null) => void;
  onSelect: (id: number | null) => void;
}

const HOVER_THROTTLE_MS = 40;
const FIT_MAX_ZOOM = 18;
const FIT_PADDING: [number, number] = [48, 48];

function isTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.matchMedia === "function") {
    return window.matchMedia("(pointer: coarse)").matches;
  }
  return "ontouchstart" in window;
}

function getTooltipPosition(
  point: { x: number; y: number } | null
): { left: number; top: number } {
  if (!point) return { left: 16, top: 16 };
  return { left: point.x + 14, top: point.y + 14 };
}

export function PlotLayer({
  collection,
  summaries,
  selectedId,
  hoveredId,
  onHover,
  onSelect,
}: PlotLayerProps) {
  const map = useMap();
  const layerMapRef = useRef<Map<number, Path>>(new Map());
  const geoJsonRef = useRef<LeafletGeoJSON | null>(null);
  const lastHoverAtRef = useRef<number>(0);
  const hoveredIdRef = useRef<number | null>(hoveredId);
  const onHoverRef = useRef(onHover);
  const onSelectRef = useRef(onSelect);
  const lastFittedIdRef = useRef<number | null>(null);
  const [tooltipPoint, setTooltipPoint] = useState<{
    x: number;
    y: number;
  } | null>(null);

  hoveredIdRef.current = hoveredId;
  onHoverRef.current = onHover;
  onSelectRef.current = onSelect;

  const jointIds = useMemo(
    () => getJointMemberIds(selectedId, summaries),
    [selectedId, summaries]
  );

  // Build / rebuild GeoJSON layer with SVG renderer whenever collection changes
  useEffect(() => {
    const layerMap = layerMapRef.current;
    layerMap.clear();

    if (!collection || collection.features.length === 0) {
      if (geoJsonRef.current) {
        geoJsonRef.current.remove();
        geoJsonRef.current = null;
      }
      return;
    }

    const touch = isTouchDevice();
    const renderer = L.svg();

    const geoJsonLayer = L.geoJSON(
      collection as unknown as GeoJSON.FeatureCollection,
      {
        // @types/leaflet omits `renderer` from GeoJSONOptions, though Leaflet forwards it to child paths.
        renderer,
        style: () => getPlotStyle("default"),
        onEachFeature: (feature: GeoJSON.Feature, layer: Layer) => {
          const props = (feature as unknown as PlotFeature).properties;
          const id = props?.id;
          if (typeof id !== "number") return;

          const pathLayer = layer as Path;
          layerMap.set(id, pathLayer);

          pathLayer.on("mouseover", (e: LeafletMouseEvent) => {
            if (touch) return;
            if (e.containerPoint) {
              setTooltipPoint({
                x: e.containerPoint.x,
                y: e.containerPoint.y,
              });
            }
            hoveredIdRef.current = id;
            onHoverRef.current(id);
          });

          pathLayer.on("mousemove", (e: LeafletMouseEvent) => {
            if (touch || !e.containerPoint) return;
            if (hoveredIdRef.current !== id) {
              hoveredIdRef.current = id;
              onHoverRef.current(id);
            }
            const now = Date.now();
            if (now - lastHoverAtRef.current < HOVER_THROTTLE_MS) return;
            lastHoverAtRef.current = now;
            setTooltipPoint({
              x: e.containerPoint.x,
              y: e.containerPoint.y,
            });
          });

          pathLayer.on("mouseout", () => {
            if (touch) return;
            if (hoveredIdRef.current === id) {
              hoveredIdRef.current = null;
              setTooltipPoint(null);
              onHoverRef.current(null);
            }
          });

          pathLayer.on("click", (e: LeafletMouseEvent) => {
            L.DomEvent.stopPropagation(e);
            if (touch) {
              setTooltipPoint(null);
              onHoverRef.current(null);
            }
            onSelectRef.current(id);
          });
        },
      } as L.GeoJSONOptions
    );

    geoJsonLayer.addTo(map);
    geoJsonRef.current = geoJsonLayer;

    return () => {
      geoJsonLayer.remove();
      geoJsonRef.current = null;
      layerMap.clear();
    };
  }, [map, collection]);

  // Clear selection when clicking on empty map
  useEffect(() => {
    const handleMapClick = () => {
      onSelectRef.current(null);
    };
    map.on("click", handleMapClick);
    return () => {
      map.off("click", handleMapClick);
    };
  }, [map]);

  // Apply styles per visual state without recreating layers
  useEffect(() => {
    layerMapRef.current.forEach((layer, id) => {
      const state = resolvePlotState(id, selectedId, hoveredId, jointIds);
      layer.setStyle(getPlotStyle(state));
      if (state === "selected" || state === "hover") {
        if (typeof layer.bringToFront === "function") {
          layer.bringToFront();
        }
      }
    });
  }, [collection, selectedId, hoveredId, jointIds]);

  // Fit map bounds to newly selected polygon (e.g. from search or joining-plot chip)
  useEffect(() => {
    if (selectedId === null) {
      lastFittedIdRef.current = null;
      return;
    }
    if (lastFittedIdRef.current === selectedId) return;
    const layer = layerMapRef.current.get(selectedId);
    if (!layer) return;
    const boundsGetter = (layer as unknown as { getBounds?: () => L.LatLngBounds }).getBounds;
    if (typeof boundsGetter !== "function") return;
    const bounds = boundsGetter.call(layer);
    if (bounds && bounds.isValid()) {
      lastFittedIdRef.current = selectedId;
      map.fitBounds(bounds, { maxZoom: FIT_MAX_ZOOM, padding: FIT_PADDING });
    }
  }, [map, selectedId, collection]);

  const hoveredSummary =
    hoveredId !== null ? summaries.get(hoveredId) ?? null : null;

  if (!hoveredSummary || isTouchDevice() || !tooltipPoint) {
    return null;
  }

  const pos = getTooltipPosition(tooltipPoint);

  return (
    <div
      className="pointer-events-none absolute z-[450]"
      style={{ left: pos.left, top: pos.top }}
      aria-hidden="true"
    >
      <PlotTooltipCard
        plot={hoveredSummary.plot}
        plotKey={hoveredSummary.plot_key}
        landOwner={hoveredSummary.land_owner}
        road={hoveredSummary.road}
        avenue={hoveredSummary.avenue}
      />
    </div>
  );
}
