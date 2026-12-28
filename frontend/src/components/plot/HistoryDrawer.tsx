"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Sheet } from "@/components/ui/Sheet";
import { Skeleton } from "@/components/ui/Skeleton";
import { ApiError } from "@/lib/api";
import { displayValue } from "@/lib/format";
import { formatHistoryFieldLabel, getPlotHistory } from "@/lib/plotsApi";
import type { PlotHistoryItem } from "@/lib/types";

export interface HistoryDrawerProps {
  open: boolean;
  plotId: number | null;
  plotLabel?: string | null;
  onClose: () => void;
}

const PAGE_SIZE = 20;

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function HistoryDrawer({
  open,
  plotId,
  plotLabel,
  onClose,
}: HistoryDrawerProps) {
  const [items, setItems] = useState<PlotHistoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (id: number, targetPage: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await getPlotHistory(id, targetPage, PAGE_SIZE);
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not load history. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open || plotId === null) return;
    setPage(1);
    void load(plotId, 1);
  }, [open, plotId, load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const goToPage = (nextPage: number) => {
    if (plotId === null || nextPage < 1 || nextPage > totalPages) return;
    setPage(nextPage);
    void load(plotId, nextPage);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={plotLabel ? `History: Plot ${plotLabel}` : "Property History"}
    >
      {loading ? (
        <div className="space-y-3" role="status" aria-label="Loading history">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : error ? (
        <ErrorState
          title="Could not load history"
          message={error}
          onRetry={plotId !== null ? () => void load(plotId, page) : undefined}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="No changes recorded yet"
          description="Updates from committee files or admin edits will appear here."
        />
      ) : (
        <div className="space-y-4">
          <ol className="space-y-3" aria-label="Change timeline">
            {items.map((item) => {
              const isImport = item.source === "import";
              return (
                <li
                  key={item.id}
                  className="space-y-2 rounded-card border border-border bg-bg/40 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Chip tone={isImport ? "blue" : "amber"}>
                      {isImport ? "Committee file" : "Admin change"}
                    </Chip>
                    <span className="text-sm text-ink-muted">
                      {formatTimestamp(item.changed_at)}
                    </span>
                  </div>

                  <p className="text-base font-semibold text-ink">
                    {formatHistoryFieldLabel(item.field)}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 text-base">
                    <span className="rounded bg-surface px-2 py-0.5 text-ink-muted line-through">
                      {displayValue(item.old_value)}
                    </span>
                    <span aria-hidden="true" className="text-ink-muted">
                      →
                    </span>
                    <span className="rounded bg-surface px-2 py-0.5 font-medium text-ink">
                      {displayValue(item.new_value)}
                    </span>
                  </div>

                  <div className="flex flex-wrap justify-between gap-2 text-sm text-ink-muted">
                    <span>
                      By:{" "}
                      {item.changed_by !== null
                        ? `Admin #${item.changed_by}`
                        : "System"}
                    </span>
                    {item.reason ? <span>Reason: {item.reason}</span> : null}
                  </div>
                </li>
              );
            })}
          </ol>

          {totalPages > 1 ? (
            <div className="flex items-center justify-between gap-2 pt-2">
              <Button
                variant="secondary"
                disabled={page <= 1}
                onClick={() => goToPage(page - 1)}
              >
                Previous
              </Button>
              <span className="text-sm text-ink-muted">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="secondary"
                disabled={page >= totalPages}
                onClick={() => goToPage(page + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </Sheet>
  );
}
