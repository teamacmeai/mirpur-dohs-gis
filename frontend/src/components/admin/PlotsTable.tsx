"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AddPlotDialog } from "@/components/plot/AddPlotDialog";
import { DeleteRestoreDialog } from "@/components/plot/DeleteRestoreDialog";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiFetch, ApiError } from "@/lib/api";
import { displayValue } from "@/lib/format";
import { listPlots } from "@/lib/plotsApi";
import type { PlotListStatus, PlotRow, PlotSummary } from "@/lib/types";

const PAGE_SIZE = 20;

export function PlotsTable() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [status, setStatus] = useState<PlotListStatus>("active");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<PlotRow[]>([]);
  const [total, setTotal] = useState(0);
  const [jointMemberKeys, setJointMemberKeys] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [actionTarget, setActionTarget] = useState<PlotRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listPlots({
        q: submittedQuery,
        status,
        page,
        pageSize: PAGE_SIZE,
      });
      setRows(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not load plots. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [submittedQuery, status, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let active = true;
    apiFetch<PlotSummary[]>("/admin/plots/summary")
      .then((summaries) => {
        if (!active) return;
        const keys = new Set<string>();
        for (const s of summaries) {
          if (!s.is_joint || s.joint_members.length === 0) continue;
          if (s.plot_key) keys.add(s.plot_key.trim().toUpperCase());
          for (const m of s.joint_members) {
            const norm = m.trim().toUpperCase();
            if (norm) keys.add(norm);
          }
        }
        setJointMemberKeys(keys);
      })
      .catch(() => {
        // Non-blocking: table still shows each row's own is_joint flag.
      });
    return () => {
      active = false;
    };
  }, []);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSubmittedQuery(query.trim());
  };

  const openOnMap = (row: PlotRow) => {
    if (row.plot_key) {
      router.push(`/admin?plot=${encodeURIComponent(row.plot_key)}`);
    } else {
      router.push("/admin");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink">All Plots</h1>
          <p className="text-base text-ink-muted">
            Search, view, add, or restore property records.
          </p>
        </div>
        <Button variant="primary" onClick={() => setAddOpen(true)}>
          Add plot
        </Button>
      </div>

      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-wrap items-end gap-3 rounded-card border border-border bg-surface p-4"
      >
        <div className="min-w-[220px] flex-1">
          <label
            htmlFor="plots-table-search"
            className="mb-1 block text-sm font-semibold text-ink"
          >
            Search by plot, road, or owner name
          </label>
          <input
            id="plots-table-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Example: 12 or Rahman"
            className="min-h-[48px] w-full rounded-card border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>

        <div>
          <label
            htmlFor="plots-table-status"
            className="mb-1 block text-sm font-semibold text-ink"
          >
            Status
          </label>
          <select
            id="plots-table-status"
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value as PlotListStatus);
            }}
            className="min-h-[48px] rounded-card border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="active">Active</option>
            <option value="deleted">Deleted</option>
            <option value="all">All</option>
          </select>
        </div>

        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      {loading ? (
        <div className="space-y-3" role="status" aria-label="Loading plots">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : error ? (
        <ErrorState
          title="Could not load plots"
          message={error}
          onRetry={() => void load()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No plots found"
          description="Try a different search or status filter."
        />
      ) : (
        <div className="overflow-x-auto rounded-card border border-border bg-surface">
          <table className="w-full min-w-[640px] border-collapse text-left text-base">
            <thead>
              <tr className="border-b border-border bg-bg/60 text-sm font-semibold text-ink-muted">
                <th className="px-4 py-3">Plot</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3">Road</th>
                <th className="px-4 py-3">Avenue</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const isDeleted = row.deleted_at !== null;
                return (
                  <tr
                    key={row.id}
                    onClick={() => openOnMap(row)}
                    className="cursor-pointer border-b border-border last:border-b-0 hover:bg-bg/50"
                  >
                    <td className="px-4 py-3 font-semibold text-ink">
                      {displayValue(row.plot ?? row.plot_key)}
                    </td>
                    <td className="px-4 py-3 text-ink">
                      {displayValue(row.name)}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {displayValue(row.road)}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {displayValue(row.avenue)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {isDeleted ? (
                          <Chip tone="red">Deleted</Chip>
                        ) : (
                          <Chip tone="green">Active</Chip>
                        )}
                        {row.is_joint ||
                        (row.plot_key &&
                          jointMemberKeys.has(row.plot_key.trim().toUpperCase())) ? (
                          <Chip tone="blue">Joint</Chip>
                        ) : null}
                      </div>
                    </td>
                    <td
                      className="px-4 py-3 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isDeleted ? (
                        <Button
                          variant="secondary"
                          onClick={() => setActionTarget(row)}
                        >
                          Restore
                        </Button>
                      ) : (
                        <Button
                          variant="danger"
                          onClick={() => setActionTarget(row)}
                        >
                          Delete
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !error && total > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-muted">
            Showing {rows.length} of {total} plots (Page {page} of {totalPages})
          </p>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      <AddPlotDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={() => void load()}
      />

      <DeleteRestoreDialog
        open={actionTarget !== null}
        mode={actionTarget?.deleted_at ? "restore" : "delete"}
        plotId={actionTarget?.id ?? null}
        plotLabel={actionTarget?.plot ?? actionTarget?.plot_key ?? null}
        onClose={() => setActionTarget(null)}
        onDone={() => void load()}
      />
    </div>
  );
}
