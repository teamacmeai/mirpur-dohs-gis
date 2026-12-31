import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getJointMemberIds,
  getPlotStyle,
  resolvePlotState,
} from "@/components/map/plotStyles";
import type { PlotFeatureCollection, PlotSummary } from "@/lib/types";

type EventHandler = (...args: unknown[]) => void;

const {
  mapHandlers,
  layerHandlers,
  layerStyles,
  mockFitBounds,
  mockStopPropagation,
  mockRemove,
  mockAddTo,
  mockMap,
} = vi.hoisted(() => {
  const mapHandlers = new Map<string, EventHandler[]>();
  const layerHandlers = new Map<number, Map<string, EventHandler[]>>();
  const layerStyles = new Map<number, unknown>();
  const mockFitBounds = vi.fn();
  const mockStopPropagation = vi.fn();
  const mockRemove = vi.fn();
  const mockAddTo = vi.fn();

  const mockMap = {
    on: vi.fn((event: string, handler: EventHandler) => {
      const list = mapHandlers.get(event) ?? [];
      list.push(handler);
      mapHandlers.set(event, list);
    }),
    off: vi.fn((event: string, handler: EventHandler) => {
      const list = mapHandlers.get(event) ?? [];
      mapHandlers.set(
        event,
        list.filter((h) => h !== handler)
      );
    }),
    fitBounds: mockFitBounds,
  };

  return {
    mapHandlers,
    layerHandlers,
    layerStyles,
    mockFitBounds,
    mockStopPropagation,
    mockRemove,
    mockAddTo,
    mockMap,
  };
});

vi.mock("react-leaflet", () => ({
  useMap: () => mockMap,
}));

vi.mock("leaflet", () => {
  const geoJSON = vi.fn(
    (
      collection: PlotFeatureCollection,
      options: {
        renderer?: unknown;
        onEachFeature?: (feature: unknown, layer: unknown) => void;
      }
    ) => {
      for (const feature of collection.features) {
        const id = feature.properties.id;
        const handlers = new Map<string, EventHandler[]>();
        layerHandlers.set(id, handlers);

        const layer = {
          on: (event: string, handler: EventHandler) => {
            const list = handlers.get(event) ?? [];
            list.push(handler);
            handlers.set(event, list);
          },
          setStyle: (style: unknown) => {
            layerStyles.set(id, style);
          },
          bringToFront: vi.fn(),
          getBounds: () => ({
            isValid: () => true,
          }),
        };
        options.onEachFeature?.(feature, layer);
      }
      return {
        addTo: mockAddTo,
        remove: mockRemove,
      };
    }
  );

  const svg = vi.fn(() => ({ type: "svg" }));
  const DomEvent = { stopPropagation: mockStopPropagation };

  return {
    default: { geoJSON, svg, DomEvent },
    geoJSON,
    svg,
    DomEvent,
  };
});

import { PlotLayer } from "@/components/map/PlotLayer";

function makeSummary(overrides: Partial<PlotSummary> & { id: number }): PlotSummary {
  return {
    plot_key: `010${overrides.id}`,
    plot: `10${overrides.id}`,
    road: "4",
    avenue: "2",
    land_owner: `Owner ${overrides.id}`,
    is_joint: false,
    joint_members: [],
    ...overrides,
  };
}

const SAMPLE_COLLECTION: PlotFeatureCollection = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { id: 1, plot_key: "0101" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [90.36, 23.83],
            [90.361, 23.83],
            [90.361, 23.831],
            [90.36, 23.831],
            [90.36, 23.83],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: { id: 2, plot_key: "0102" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [90.362, 23.83],
            [90.363, 23.83],
            [90.363, 23.831],
            [90.362, 23.831],
            [90.362, 23.83],
          ],
        ],
      },
    },
  ],
};

function emitLayer(id: number, event: string, payload?: unknown) {
  const handlers = layerHandlers.get(id)?.get(event) ?? [];
  for (const h of handlers) {
    h(payload);
  }
}

function emitMap(event: string) {
  const handlers = mapHandlers.get(event) ?? [];
  for (const h of handlers) {
    h();
  }
}

function mockCoarsePointer(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation(() => ({
      matches,
      media: "(pointer: coarse)",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("plotStyles", () => {
  it("returns expected styles for each visual state", () => {
    const def = getPlotStyle("default");
    const hover = getPlotStyle("hover");
    const selected = getPlotStyle("selected");
    const joint = getPlotStyle("joint");

    expect(def.weight).toBe(1);
    expect(def.fillOpacity).toBe(0.1);
    expect(hover.color).toBe("var(--map-plot-hover-stroke)");
    expect(hover.fillColor).toBe("var(--map-plot-hover-fill)");
    expect(hover.fillOpacity).toBe(0.28);
    expect(hover.className).toContain("plot-polygon--hover");
    expect(selected.color).toBe("var(--map-plot-selected-stroke)");
    expect(selected.weight).toBe(3);
    expect(selected.fillOpacity).toBe(0.2);
    expect(joint.weight).toBe(1.5);
    expect(joint.dashArray).toBe("6 4");
  });

  it("resolves state priority and joint member ids", () => {
    const summaries = new Map<number, PlotSummary>([
      [1, makeSummary({ id: 1, plot_key: "0101", is_joint: true, joint_members: ["0102"] })],
      [2, makeSummary({ id: 2, plot_key: "0102" })],
      [3, makeSummary({ id: 3, plot_key: "0103" })],
    ]);

    const jointIds = getJointMemberIds(1, summaries);
    expect(jointIds.has(2)).toBe(true);
    expect(jointIds.has(1)).toBe(false);
    expect(jointIds.has(3)).toBe(false);

    expect(resolvePlotState(1, 1, 1, jointIds)).toBe("selected");
    expect(resolvePlotState(2, 1, 2, jointIds)).toBe("hover");
    expect(resolvePlotState(2, 1, null, jointIds)).toBe("joint");
    expect(resolvePlotState(3, 1, null, jointIds)).toBe("default");
  });
});

describe("PlotLayer", () => {
  beforeEach(() => {
    mapHandlers.clear();
    layerHandlers.clear();
    layerStyles.clear();
    mockFitBounds.mockClear();
    mockStopPropagation.mockClear();
    mockRemove.mockClear();
    mockAddTo.mockClear();
    mockCoarsePointer(false);
  });

  it("wires hover, click, empty-map click, and makes no fetch calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const onHover = vi.fn();
    const onSelect = vi.fn();
    const summaries = new Map<number, PlotSummary>([
      [1, makeSummary({ id: 1 })],
      [2, makeSummary({ id: 2 })],
    ]);

    const { rerender } = render(
      <PlotLayer
        collection={SAMPLE_COLLECTION}
        summaries={summaries}
        selectedId={null}
        hoveredId={null}
        onHover={onHover}
        onSelect={onSelect}
      />
    );

    expect(mockAddTo).toHaveBeenCalledTimes(1);

    act(() => {
      emitLayer(1, "mouseover", { containerPoint: { x: 100, y: 120 } });
    });
    expect(onHover).toHaveBeenCalledWith(1);

    rerender(
      <PlotLayer
        collection={SAMPLE_COLLECTION}
        summaries={summaries}
        selectedId={null}
        hoveredId={1}
        onHover={onHover}
        onSelect={onSelect}
      />
    );
    expect(screen.getByText(/Plot 101/i)).toBeInTheDocument();

    act(() => {
      emitLayer(1, "mouseout");
    });
    expect(onHover).toHaveBeenCalledWith(null);

    act(() => {
      emitLayer(1, "click", {});
    });
    expect(mockStopPropagation).toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith(1);

    act(() => {
      emitMap("click");
    });
    expect(onSelect).toHaveBeenCalledWith(null);
    expect(fetchSpy).not.toHaveBeenCalled();

    fetchSpy.mockRestore();
  });

  it("highlights joint group members and fits bounds on selection", () => {
    const summaries = new Map<number, PlotSummary>([
      [1, makeSummary({ id: 1, plot_key: "0101", is_joint: true, joint_members: ["0102"] })],
      [2, makeSummary({ id: 2, plot_key: "0102" })],
    ]);

    render(
      <PlotLayer
        collection={SAMPLE_COLLECTION}
        summaries={summaries}
        selectedId={1}
        hoveredId={null}
        onHover={vi.fn()}
        onSelect={vi.fn()}
      />
    );

    expect(layerStyles.get(1)).toMatchObject({ color: "var(--map-plot-selected-stroke)", weight: 3 });
    expect(layerStyles.get(2)).toMatchObject({ dashArray: "6 4", color: "var(--map-plot-joint-stroke)" });
    expect(mockFitBounds).toHaveBeenCalledTimes(1);
  });

  it("skips hover state on touch devices and selects on tap", () => {
    mockCoarsePointer(true);
    const onHover = vi.fn();
    const onSelect = vi.fn();
    const summaries = new Map<number, PlotSummary>([[1, makeSummary({ id: 1 })]]);

    render(
      <PlotLayer
        collection={SAMPLE_COLLECTION}
        summaries={summaries}
        selectedId={null}
        hoveredId={null}
        onHover={onHover}
        onSelect={onSelect}
      />
    );

    act(() => {
      emitLayer(1, "mouseover", { containerPoint: { x: 10, y: 10 } });
    });
    expect(onHover).not.toHaveBeenCalled();

    act(() => {
      emitLayer(1, "click", {});
    });
    expect(onSelect).toHaveBeenCalledWith(1);
  });
});
