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
