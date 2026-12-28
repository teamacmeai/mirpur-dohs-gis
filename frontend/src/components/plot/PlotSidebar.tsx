"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import type { PlotDetail, PlotSummary } from "@/lib/types";
import { JoiningPlots } from "./JoiningPlots";
import { PlotDetailsList } from "./PlotDetailsList";
import { PlotHeader } from "./PlotHeader";
import { PlotStats } from "./PlotStats";

export interface PlotSidebarProps {
  open: boolean;
  plot: PlotDetail | null;
  loading: boolean;
  error: string | null;
  notFound?: boolean;
  notFoundLabel?: string | null;
  byKey: ReadonlyMap<string, PlotSummary>;
  onSelectPlot: (id: number) => void;
  onClose: () => void;
  onRetry?: () => void;
  /** Slot filled by PH-10 (Edit / History / Delete actions). */
  actions?: ReactNode;
  /** Element to return focus to when closing the panel. */
  returnFocusRef?: React.RefObject<HTMLElement | null>;
}

export function PlotSidebar({
  open,
  plot,
  loading,
  error,
  notFound = false,
  notFoundLabel = null,
  byKey,
  onSelectPlot,
  onClose,
  onRetry,
  actions,
  returnFocusRef,
}: PlotSidebarProps) {
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const wasOpenRef = useRef(false);

  // Move focus into heading on open; restore focus on close
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      headingRef.current?.focus();
    } else if (!open && wasOpenRef.current) {
      returnFocusRef?.current?.focus();
    }
    wasOpenRef.current = open;
  }, [open, returnFocusRef]);

  // Also focus heading when plot data finishes loading while open
  useEffect(() => {
    if (open && !loading && plot) {
      headingRef.current?.focus();
    }
  }, [open, loading, plot]);

  // Esc closes the panel
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <aside
      aria-label="Plot details"
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 z-[450] flex max-h-[92vh] min-h-[60vh] flex-col overflow-hidden rounded-t-card border-t border-border bg-surface shadow-panel md:static md:h-full md:max-h-none md:min-h-0 md:w-[400px] md:shrink-0 md:rounded-none md:border-r md:border-t-0 md:shadow-none"
    >
      <div className="flex-1 overflow-y-auto p-5">
        {loading ? (
          <div className="space-y-4" role="status" aria-label="Loading plot details">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-5 w-1/2" />
            <div className="grid grid-cols-3 gap-2">
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
            </div>
            <Skeleton className="h-48 w-full" />
          </div>
        ) : error ? (
          <ErrorState
            title="Could not load plot"
            message={error}
            onRetry={onRetry}
          />
        ) : notFound ? (
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close property panel"
                className="flex h-12 w-12 items-center justify-center rounded-card border border-border bg-surface text-xl text-ink hover:bg-bg focus:outline-none focus:ring-2 focus:ring-primary"
              >
                &times;
              </button>
            </div>
            <EmptyState
              title="Plot not found"
              description={
                notFoundLabel
                  ? `We could not find plot "${notFoundLabel}".`
                  : "The requested plot could not be found."
              }
            />
          </div>
        ) : plot ? (
          <div className="space-y-4">
            <PlotHeader
              plot={plot.plot}
              plotKey={plot.plot_key}
              road={plot.road}
              avenue={plot.avenue}
              landOwner={plot.land_owner}
              isJoint={plot.is_joint}
              onClose={onClose}
              headingRef={headingRef}
            />

            <PlotStats
              floors={plot.floors}
              apartments={plot.apartments}
              isJoint={plot.is_joint}
            />

            <JoiningPlots
              members={plot.joint_members}
              byKey={byKey}
              onSelectPlot={onSelectPlot}
            />

            <PlotDetailsList plot={plot} />
          </div>
        ) : null}
      </div>

      {actions ? (
        <div className="border-t border-border bg-surface p-4">{actions}</div>
      ) : null}
    </aside>
  );
}
