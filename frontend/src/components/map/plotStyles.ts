import type { PathOptions } from "leaflet";
import type { PlotSummary } from "@/lib/types";

export type PlotVisualState = "default" | "hover" | "selected" | "joint";

const PLOT_STYLES: Record<PlotVisualState, PathOptions> = {
  default: {
    color: "var(--map-plot-default-stroke)",
    weight: 1,
    opacity: 0.75,
    fillColor: "var(--map-plot-default-fill)",
    fillOpacity: 0.1,
    className: "plot-polygon",
  },
  hover: {
    color: "var(--map-plot-hover-stroke)",
    weight: 3,
    opacity: 1,
    fillColor: "var(--map-plot-hover-fill)",
    fillOpacity: 0.28,
    className: "plot-polygon plot-polygon--hover",
  },
  selected: {
    color: "var(--map-plot-selected-stroke)",
    weight: 3,
    opacity: 1,
    fillColor: "var(--map-plot-selected-fill)",
    fillOpacity: 0.2,
    className: "plot-polygon plot-polygon--selected",
  },
  joint: {
    color: "var(--map-plot-joint-stroke)",
    weight: 1.5,
    opacity: 0.95,
    dashArray: "6 4",
    fillColor: "var(--map-plot-joint-fill)",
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
  if (!selected) return result;

  // Build undirected adjacency across plots so joint highlighting is symmetric:
  // if plot 1 lists plot 2..4, clicking any of 1..4 highlights the whole group.
  const idByKey = new Map<string, number>();
  summaries.forEach((summary, id) => {
    if (summary.plot_key) {
      idByKey.set(summary.plot_key.trim().toUpperCase(), id);
    }
  });

  const adjacency = new Map<number, Set<number>>();
  const addEdge = (a: number, b: number) => {
    if (a === b) return;
    let setA = adjacency.get(a);
    if (!setA) {
      setA = new Set<number>();
      adjacency.set(a, setA);
    }
    setA.add(b);

    let setB = adjacency.get(b);
    if (!setB) {
      setB = new Set<number>();
      adjacency.set(b, setB);
    }
    setB.add(a);
  };

  summaries.forEach((summary, id) => {
    if (!summary.is_joint || summary.joint_members.length === 0) return;
    for (const rawKey of summary.joint_members) {
      const targetId = idByKey.get(rawKey.trim().toUpperCase());
      if (targetId !== undefined) {
        addEdge(id, targetId);
      }
    }
  });

  const neighbors = adjacency.get(selectedId);
  if (!neighbors || neighbors.size === 0) return result;

  const visited = new Set<number>([selectedId]);
  const queue: number[] = [selectedId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const adj = adjacency.get(current);
    if (!adj) continue;
    adj.forEach((nextId) => {
      if (!visited.has(nextId)) {
        visited.add(nextId);
        result.add(nextId);
        queue.push(nextId);
      }
    });
  }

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
