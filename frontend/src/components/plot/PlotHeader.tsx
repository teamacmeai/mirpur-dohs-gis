"use client";

import type { RefObject } from "react";
import { Chip } from "@/components/ui/Chip";
import { displayValue } from "@/lib/format";

export interface PlotHeaderProps {
  plot: string | null;
  plotKey: string | null;
  road: string | null;
  avenue: string | null;
  landOwner: string | null;
  isJoint: boolean;
  onClose: () => void;
  headingRef?: RefObject<HTMLHeadingElement | null>;
}

export function PlotHeader({
  plot,
  plotKey,
  road,
  avenue,
  landOwner,
  isJoint,
  onClose,
  headingRef,
}: PlotHeaderProps) {
  return (
    <div className="border-b border-border pb-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            PLOT
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="text-2xl font-bold text-ink focus:outline-none"
            >
              {displayValue(plot ?? plotKey)}
            </h2>
            {isJoint ? <Chip tone="blue">Joint plot</Chip> : null}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close property panel"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-card border border-border bg-surface text-xl text-ink hover:bg-bg focus:outline-none focus:ring-2 focus:ring-primary"
        >
          &times;
        </button>
      </div>

      <div className="mt-3 flex items-center gap-3 text-sm text-ink-muted">
        <span>
          Road <strong className="text-ink">{displayValue(road)}</strong>
        </span>
        <span aria-hidden="true">|</span>
        <span>
          Avenue <strong className="text-ink">{displayValue(avenue)}</strong>
        </span>
      </div>

      <div className="mt-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          Land Owner
        </p>
        <p className="mt-1 whitespace-normal break-words text-base font-medium text-ink">
          {displayValue(landOwner)}
        </p>
      </div>
    </div>
  );
}
