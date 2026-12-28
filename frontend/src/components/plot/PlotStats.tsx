"use client";

import { StatCard } from "@/components/ui/StatCard";
import { displayValue } from "@/lib/format";

export interface PlotStatsProps {
  floors: string | null;
  apartments: string | null;
  isJoint: boolean;
}

export function PlotStats({ floors, apartments, isJoint }: PlotStatsProps) {
  return (
    <div className="grid grid-cols-3 gap-2">
      <StatCard label="Floors" value={displayValue(floors)} />
      <StatCard label="Apartments" value={displayValue(apartments)} />
      <StatCard label="Joint Plot" value={isJoint ? "Yes" : "No"} />
    </div>
  );
}
