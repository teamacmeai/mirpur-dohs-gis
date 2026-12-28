"use client";

import { displayValue } from "@/lib/format";

export interface PlotTooltipCardProps {
  plot: string | null;
  plotKey: string | null;
  landOwner: string | null;
  road: string | null;
  avenue: string | null;
  className?: string;
}

/**
 * Presentational tooltip card used by PH-14 when hovering polygons.
 * Positioned by its parent.
 */
export function PlotTooltipCard({
  plot,
  plotKey,
  landOwner,
  road,
  avenue,
  className = "",
}: PlotTooltipCardProps) {
  return (
    <div
      className={`max-w-xs rounded-card bg-slate-900 px-3 py-2 text-sm text-white shadow-panel ${className}`}
    >
      <p className="font-bold">Plot {displayValue(plot ?? plotKey)}</p>
      <p className="mt-0.5 truncate text-xs text-slate-200">
        {displayValue(landOwner)}
      </p>
      <p className="mt-0.5 text-xs text-slate-300">
        Road {displayValue(road)} - Avenue {displayValue(avenue)}
      </p>
    </div>
  );
}
