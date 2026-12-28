"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch, ApiError } from "./api";
import type { PlotSummary } from "./types";

export interface UseSummariesResult {
  summaries: PlotSummary[];
  byId: ReadonlyMap<number, PlotSummary>;
  byKey: ReadonlyMap<string, PlotSummary>;
  loading: boolean;
  error: string | null;
  ready: boolean;
  refresh: () => Promise<void>;
}

/**
 * Fetches GET /api/v1/admin/plots/summary once per session and keeps
 * id and plot_key indexes in memory. Call refresh() after edits or imports.
 */
export function useSummaries(): UseSummariesResult {
  const [summaries, setSummaries] = useState<PlotSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState<boolean>(false);
  const fetchedRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<PlotSummary[]>("/admin/plots/summary");
      setSummaries(Array.isArray(data) ? data : []);
      setReady(true);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "Could not load the list of plots. Please try again.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    void load();
  }, [load]);

  const byId = useMemo(() => {
    const map = new Map<number, PlotSummary>();
    for (const item of summaries) {
      map.set(item.id, item);
    }
    return map;
  }, [summaries]);

  const byKey = useMemo(() => {
    const map = new Map<string, PlotSummary>();
    for (const item of summaries) {
      if (item.plot_key) {
        map.set(item.plot_key, item);
        map.set(item.plot_key.toUpperCase(), item);
      }
    }
    return map;
  }, [summaries]);

  return {
    summaries,
    byId,
    byKey,
    loading,
    error,
    ready,
    refresh: load,
  };
}
