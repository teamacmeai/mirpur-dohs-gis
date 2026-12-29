"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, ApiError } from "./api";
import type { PlotFeatureCollection } from "./types";

export interface UsePlotFeaturesResult {
  collection: PlotFeatureCollection | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/**
 * Fetches GET /api/v1/admin/map/plots once on mount for the admin map.
 * Never used on the anonymous "/" page.
 */
export function usePlotFeatures(): UsePlotFeaturesResult {
  const [collection, setCollection] = useState<PlotFeatureCollection | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fetchedRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<PlotFeatureCollection>("/admin/map/plots");
      setCollection(data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not load plot shapes. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    void load();
  }, [load]);

  return { collection, loading, error, refresh: load };
}
