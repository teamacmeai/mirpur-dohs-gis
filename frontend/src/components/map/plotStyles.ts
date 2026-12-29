import type { PathOptions } from "leaflet";
import type { PlotSummary } from "@/lib/types";

export type PlotVisualState = "default" | "hover" | "selected" | "joint";

const PLOT_STYLES: Record<PlotVisualState, PathOptions> = {
  default: {
    color: "#64748b",
    weight: 1,
    opacity: 0.7,
    fillColor: "#94a3b8",
    fillOpacity: 0.12,
    className: "plot-polygon",
  },
  hover: {
    color: "#15803d",
    weight: 2.5,
    opacity: 1,
    fillColor: "#15803d",
    fillOpacity: 0.25,
    className: "plot-polygon plot-polygon--hover",
  },
  selected: {
    color: "#2563eb",
    weight: 3,
    opacity: 1,
    fillColor: "#2563eb",
    fillOpacity: 0.35,
    className: "plot-polygon plot-polygon--selected",
  },
  joint: {
    color: "#d97706",
    weight: 2.5,
    opacity: 0.95,
    dashArray: "6 4",
    fillColor: "#d97706",
    fillOpacity: 0.18,
    className: "plot-polygon plot-polygon--joint",
  },
};

export function getPlotStyle(state: PlotVisualState): PathOptions {
  return { ...PLOT_STYLES[state] };
}

export function getJointMemberIds(
  selectedId: number | null,
  summaries: ReadonlyMap<number, PlotSummary>
): Set<number> {
  const result = new Set<number>();
  if (selectedId === null) return result;
  const selected = summaries.get(selectedId);
  if (!selected || !selected.is_joint || selected.joint_members.length === 0) {
    return result;
  }
  const memberKeys = new Set(
    selected.joint_members.map((k) => k.trim().toUpperCase()).filter(Boolean)
  );
  if (memberKeys.size === 0) return result;

  summaries.forEach((summary, id) => {
    if (id === selectedId) return;
    if (summary.plot_key && memberKeys.has(summary.plot_key.toUpperCase())) {
      result.add(id);
    }
  });
  return result;
}

export function resolvePlotState(
  id: number,
  selectedId: number | null,
  hoveredId: number | null,
  jointIds: ReadonlySet<number>
): PlotVisualState {
  if (selectedId !== null && id === selectedId) return "selected";
  if (hoveredId !== null && id === hoveredId) return "hover";
  if (jointIds.has(id)) return "joint";
  return "default";
}
