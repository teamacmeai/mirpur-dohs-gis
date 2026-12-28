"use client";

import { Chip } from "@/components/ui/Chip";
import type { PlotSummary } from "@/lib/types";

export interface JoiningPlotsProps {
  members: string[];
  byKey: ReadonlyMap<string, PlotSummary>;
  onSelectPlot: (id: number) => void;
}

export function JoiningPlots({
  members,
  byKey,
  onSelectPlot,
}: JoiningPlotsProps) {
  if (!members || members.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Joining plots"
      className="rounded-card border border-border bg-bg p-3"
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
        Joining plots
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {members.map((member) => {
          const target = byKey.get(member) ?? byKey.get(member.toUpperCase());
          if (target) {
            return (
              <button
                key={member}
                type="button"
                onClick={() => onSelectPlot(target.id)}
                className="inline-flex min-h-[40px] items-center rounded-full border border-primary bg-primary-soft px-3 text-sm font-semibold text-primary hover:bg-primary hover:text-white focus:outline-none focus:ring-2 focus:ring-primary"
              >
                {member}
              </button>
            );
          }
          return (
            <Chip key={member} tone="neutral">
              {member}
            </Chip>
          );
        })}
      </div>
    </section>
  );
}
