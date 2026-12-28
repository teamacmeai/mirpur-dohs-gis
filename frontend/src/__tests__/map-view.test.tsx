import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

const fitBounds = vi.fn();
const setMinZoom = vi.fn();
const getBoundsZoom = vi.fn(() => 16.25);
const setView = vi.fn();
const invalidateSize = vi.fn();
const panInsideBounds = vi.fn();
const getZoom = vi.fn(() => 15.5);
const setZoom = vi.fn();
const containerEl = document.createElement("div");

const mapContainerProps: Record<string, unknown>[] = [];
const tileLayerProps: Record<string, unknown>[] = [];

vi.mock("react-leaflet", () => ({
  MapContainer: ({
    children,
    ...props
  }: {
    children?: ReactNode;
    [key: string]: unknown;
  }) => {
    mapContainerProps.push(props);
    return <div data-testid="map-container">{children}</div>;
  },
  TileLayer: (props: Record<string, unknown>) => {
    tileLayerProps.push(props);
    return <div data-testid="tile-layer" />;
  },
  ZoomControl: () => null,
  ScaleControl: () => null,
  useMap: () => ({
    fitBounds,
    setMinZoom,
    getBoundsZoom,
    setView,
    invalidateSize,
    panInsideBounds,
    getZoom,
    setZoom,
    getContainer: () => containerEl,
  }),
}));

import { MapView } from "@/components/map/MapView";

describe("MapView", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    mapContainerProps.length = 0;
    tileLayerProps.length = 0;
    fitBounds.mockClear();
    setMinZoom.mockClear();
    getBoundsZoom.mockClear();
    setView.mockClear();
    invalidateSize.mockClear();
    panInsideBounds.mockClear();
    getZoom.mockClear();
    setZoom.mockClear();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("uses cover fit by default when NEXT_PUBLIC_MAP_MAX_BOUNDS is set", () => {
    process.env.NEXT_PUBLIC_MAP_MAX_BOUNDS =
      "23.832578,90.360746,23.843452,90.377913";
    process.env.NEXT_PUBLIC_MAP_MAX_ZOOM = "18";
    delete process.env.NEXT_PUBLIC_MAP_FIT_MODE;

    render(<MapView />);

    const expectedBounds = [
      [23.832578, 90.360746],
      [23.843452, 90.377913],
    ];
    const expectedCenter = [
      (23.832578 + 23.843452) / 2,
      (90.360746 + 90.377913) / 2,
    ];

    expect(mapContainerProps[0].maxBounds).toEqual(expectedBounds);
    expect(mapContainerProps[0].maxBoundsViscosity).toBe(1.0);
    expect(mapContainerProps[0].maxZoom).toBe(18);
    expect(mapContainerProps[0].zoomSnap).toBe(0.25);
    expect(mapContainerProps[0].zoomDelta).toBe(0.5);
    expect(String(mapContainerProps[0].className)).toContain("!bg-bg");

    expect(tileLayerProps[0].bounds).toEqual(expectedBounds);
    expect(tileLayerProps[0].maxZoom).toBe(18);

    expect(invalidateSize).toHaveBeenCalledTimes(1);
    expect(getBoundsZoom).toHaveBeenCalledWith(expectedBounds, true);
    expect(setMinZoom).toHaveBeenCalledWith(16.25);
    expect(setView).toHaveBeenCalledWith(expectedCenter, 16.25, {
      animate: false,
    });
    expect(fitBounds).not.toHaveBeenCalled();

    fireEvent(window, new Event("resize"));
    expect(invalidateSize).toHaveBeenCalledTimes(2);
    expect(setZoom).toHaveBeenCalledWith(16.25, { animate: false });
    expect(panInsideBounds).toHaveBeenCalledWith(expectedBounds, {
      animate: false,
    });

    fireEvent.click(screen.getByRole("button", { name: "Reset map view" }));
    expect(setView).toHaveBeenLastCalledWith(expectedCenter, 16.25);
  });

  it("uses contain fit when NEXT_PUBLIC_MAP_FIT_MODE=contain", () => {
    process.env.NEXT_PUBLIC_MAP_MAX_BOUNDS =
      "23.832578,90.360746,23.843452,90.377913";
    process.env.NEXT_PUBLIC_MAP_FIT_MODE = "contain";

    render(<MapView />);

    const expectedBounds = [
      [23.832578, 90.360746],
      [23.843452, 90.377913],
    ];

    expect(fitBounds).toHaveBeenCalledWith(expectedBounds);
    expect(getBoundsZoom).toHaveBeenCalledWith(expectedBounds);
    expect(setMinZoom).toHaveBeenCalledWith(16.25);

    fireEvent.click(screen.getByRole("button", { name: "Reset map view" }));
    expect(fitBounds).toHaveBeenCalledTimes(2);
  });

  it("behaves as unbounded when NEXT_PUBLIC_MAP_MAX_BOUNDS is empty", () => {
    process.env.NEXT_PUBLIC_MAP_MAX_BOUNDS = "";
    process.env.NEXT_PUBLIC_MAP_CENTER = "23.8375,90.3695";
    process.env.NEXT_PUBLIC_MAP_ZOOM = "15";

    render(<MapView />);

    expect(mapContainerProps[0].maxBounds).toBeUndefined();
    expect(tileLayerProps[0].bounds).toBeUndefined();
    expect(fitBounds).not.toHaveBeenCalled();
    expect(setMinZoom).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Reset map view" }));
    expect(setView).toHaveBeenCalledWith([23.8375, 90.3695], 15);
  });
});
