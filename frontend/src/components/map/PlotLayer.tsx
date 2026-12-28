"use client";

import type { PlotFeatureCollection, PlotSummary } from "@/lib/types";

/**
 * Contract C5: map_selection v1
 * Extension point for the GeoJSON plot polygon layer.
 * Polygon rendering, hover glow, and click handlers are deferred to PH-14.
 */
export interface PlotLayerProps {
  collection: PlotFeatureCollection | null;
  summaries: ReadonlyMap<number, PlotSummary>;
  selectedId: number | null;
  hoveredId: number | null;
  onHover: (id: number | null) => void;
  onSelect: (id: number | null) => void;
}

export function PlotLayer(props: PlotLayerProps) {
  // Deferred to PH-14: intentionally renders nothing for null or empty collections.
  void props;
  return null;
}
