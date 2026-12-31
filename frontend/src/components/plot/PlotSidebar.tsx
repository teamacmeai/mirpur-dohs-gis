"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { displayValue } from "@/lib/format";
import type { PlotDetail, PlotSummary } from "@/lib/types";
import { getJointMemberIds } from "@/components/map/plotStyles";
import { JoiningPlots } from "./JoiningPlots";
import { PlotDetailsList } from "./PlotDetailsList";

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

/** Displays text that scrolls horizontally like a news headline when it overflows. */
function MarqueeValue({ value, className = "" }: { value: string; className?: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const text = textRef.current;
    if (!container || !text) return;

    const update = () => {
      const overflow = text.scrollWidth - container.clientWidth;
      if (overflow > 4) {
        text.style.setProperty("--scroll-distance", `-${overflow + 12}px`);
        text.classList.add("headline-marquee-text");
      } else {
        text.style.removeProperty("--scroll-distance");
        text.classList.remove("headline-marquee-text");
      }
    };

    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [value]);

  return (
    <div ref={containerRef} className={`headline-marquee ${className}`} title={value}>
      <span ref={textRef} className="inline-block whitespace-nowrap">
        {value}
      </span>
    </div>
  );
}

function CompactField({
  label,
  value,
  marquee = false,
  className = "bg-bg",
}: {
  label: string;
  value: string;
  marquee?: boolean;
  className?: string;
}) {
  return (
    <div className={`min-w-0 rounded-card border border-border px-3 py-2 ${className}`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
        {label}
      </p>
      {marquee ? (
        <MarqueeValue value={value} className="mt-0.5 text-sm font-semibold tabular-nums text-ink" />
      ) : (
        <p className="mt-0.5 truncate text-sm font-semibold tabular-nums text-ink" title={value}>
          {value}
        </p>
      )}
    </div>
  );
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

  // Derive symmetric joint group so plots 2..4 also show the join in the sidebar.
  const summariesById = new Map<number, PlotSummary>();
  byKey.forEach((s) => summariesById.set(s.id, s));
  const linkedIds = plot ? getJointMemberIds(plot.id, summariesById) : new Set<number>();
  const linkedKeys = Array.from(linkedIds)
    .map((id) => summariesById.get(id)?.plot_key)
    .filter((k): k is string => Boolean(k));
  const effectiveJointMembers = plot
    ? Array.from(new Set([...plot.joint_members, ...linkedKeys]))
    : [];
  const effectiveIsJoint = plot ? plot.is_joint || effectiveJointMembers.length > 0 : false;
  const effectiveJointStatus = plot
    ? effectiveIsJoint
      ? "Yes"
      : displayValue(plot.joint_flag ?? "No")
    : "";

  return (
    <aside
      aria-label="Plot details"
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 z-[450] flex max-h-[92vh] min-h-[60vh] flex-col overflow-hidden rounded-t-card border-t border-border bg-surface shadow-panel md:static md:h-full md:max-h-none md:min-h-0 md:w-[520px] md:shrink-0 md:rounded-none md:border-r md:border-t-0 md:shadow-none"
    >
      <div className="flex-1 overflow-y-auto p-4">
        {loading ? (
          <div className="space-y-3" role="status" aria-label="Loading plot details">
            <div className="grid grid-cols-3 gap-2">
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
            <Skeleton className="h-14 w-full" />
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
          <div className="space-y-3">
            {/* Dossier header strip matching navbar */}
            <div className="-mx-4 -mt-4 flex items-center justify-between gap-2 border-b-2 border-brass bg-navy px-4 py-3 text-white">
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="text-base font-semibold tracking-wide text-white focus:outline-none"
              >
                Plot Details
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close property panel"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-white/25 bg-transparent text-lg text-white hover:bg-navy-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-navy"
              >
                &times;
              </button>
            </div>

            {/* Status chips */}
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone={plot.deleted_at ? "red" : "green"}>
                {plot.deleted_at ? "Deleted" : "Active"}
              </Chip>
              {effectiveIsJoint ? <Chip tone="blue">Joint</Chip> : null}
              {plot.status_flags.map((flag) => (
                <Chip key={flag} tone="amber">
                  {flag}
                </Chip>
              ))}
            </div>

            {/* Row 1: Plot No (featured), Road No, Avenue (neutral) */}
            <div className="grid grid-cols-3 gap-2">
              <div className="min-w-0 rounded-card border border-navy bg-navy px-3 py-2 text-white">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-navy-50">
                  Plot No
                </p>
                <p
                  className="mt-0.5 truncate text-sm font-semibold tabular-nums text-white"
                  title={displayValue(plot.plot ?? plot.plot_key)}
                >
                  {displayValue(plot.plot ?? plot.plot_key)}
                </p>
              </div>
              <CompactField
                label="Road No"
                value={displayValue(plot.road)}
                className="bg-bg"
              />
              <CompactField
                label="Avenue"
                value={displayValue(plot.avenue)}
                className="bg-bg"
              />
            </div>

            {/* Row 2: Land Owner (marquee), Owners Flat */}
            <div className="grid grid-cols-2 gap-2">
              <CompactField
                label="Land Owner"
                value={displayValue(plot.land_owner)}
                marquee
              />
              <CompactField
                label="Owners Flat"
                value={displayValue(plot.owners_flat)}
              />
            </div>

            {/* Row 3: Phone Number (marquee), Email (marquee) */}
            <div className="grid grid-cols-2 gap-2">
              <CompactField
                label="Phone Number"
                value={displayValue(plot.phone)}
                marquee
              />
              <CompactField
                label="Email"
                value={displayValue(plot.email)}
                marquee
              />
            </div>

            {/* Row 4: Floors, Apartments, Joint Plot Status */}
            <div className="grid grid-cols-3 gap-2">
              <CompactField label="Floors" value={displayValue(plot.floors)} />
              <CompactField
                label="Apartments"
                value={displayValue(plot.apartments)}
              />
              <CompactField
                label="Joint Plot Status"
                value={effectiveJointStatus}
              />
            </div>

            {/* Row 5: Joining Plots */}
            <div className="rounded-card border border-border bg-bg px-3 py-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Joining Plots
              </p>
              {effectiveJointMembers.length > 0 ? (
                <div className="mt-1">
                  <JoiningPlots
                    members={effectiveJointMembers}
                    byKey={byKey}
                    onSelectPlot={onSelectPlot}
                  />
                </div>
              ) : (
                <p className="mt-0.5 text-sm font-semibold text-ink">
                  {displayValue(plot.joining_plots)}
                </p>
              )}
            </div>

            <PlotDetailsList
              plot={plot}
              effectiveIsJoint={effectiveIsJoint}
              effectiveJointMembers={effectiveJointMembers}
            />
          </div>
        ) : null}
      </div>

      {actions ? (
        <div className="border-t border-border bg-surface px-3 pt-3 pb-7 md:pb-8">{actions}</div>
      ) : null}
    </aside>
  );
}
