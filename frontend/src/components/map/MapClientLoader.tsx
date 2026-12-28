"use client";

import dynamic from "next/dynamic";
import type { MapViewProps } from "./MapView";

const DynamicMapView = dynamic(
  () => import("./MapView").then((mod) => mod.MapView),
  {
    ssr: false,
    loading: () => (
      <div
        className="flex h-full w-full items-center justify-center bg-bg text-ink-muted"
        role="status"
        aria-live="polite"
      >
        Loading map...
      </div>
    ),
  }
);

export function MapClientLoader(props: MapViewProps) {
  return <DynamicMapView {...props} />;
}
