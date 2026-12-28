"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { PlotSummary } from "./types";

/**
 * Contract C5: map_selection v1
 */
export interface SelectionContextValue {
  selectedId: number | null;
  hoveredId: number | null;
  selectPlot: (id: number | null) => void;
  setHovered: (id: number | null) => void;
  notFoundPlotParam: string | null;
  clearNotFoundPlotParam: () => void;
}

const SelectionContext = createContext<SelectionContextValue | null>(null);

export interface SelectionProviderProps {
  children: ReactNode;
  byKey: ReadonlyMap<string, PlotSummary>;
  byId: ReadonlyMap<number, PlotSummary>;
  summariesReady?: boolean;
  /** Optional trigger element to restore focus to when closing via Esc / close button. */
  lastTriggerRef?: React.MutableRefObject<HTMLElement | null>;
}

function readPlotParamFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const value = params.get("plot");
  return value && value.trim() !== "" ? value.trim() : null;
}

function writePlotParamToUrl(plotKey: string | null): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (plotKey) {
    url.searchParams.set("plot", plotKey);
  } else {
    url.searchParams.delete("plot");
  }
  const next = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState(null, "", next);
}

export function SelectionProvider({
  children,
  byKey,
  byId,
  summariesReady = true,
}: SelectionProviderProps) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [notFoundPlotParam, setNotFoundPlotParam] = useState<string | null>(null);
  const syncedInitialUrlRef = useRef(false);

  const selectPlot = useCallback(
    (id: number | null) => {
      setSelectedId(id);
      setNotFoundPlotParam(null);
      if (id === null) {
        writePlotParamToUrl(null);
        return;
      }
      const summary = byId.get(id);
      if (summary?.plot_key) {
        writePlotParamToUrl(summary.plot_key);
      } else {
        writePlotParamToUrl(String(id));
      }
    },
    [byId]
  );

  const setHovered = useCallback((id: number | null) => {
    setHoveredId(id);
  }, []);

  const clearNotFoundPlotParam = useCallback(() => {
    setNotFoundPlotParam(null);
    writePlotParamToUrl(null);
  }, []);

  // Sync URL -> selection once summaries are loaded
  useEffect(() => {
    if (!summariesReady || syncedInitialUrlRef.current) return;
    syncedInitialUrlRef.current = true;
    const param = readPlotParamFromUrl();
    if (!param) return;

    const match = byKey.get(param) ?? byKey.get(param.toUpperCase());
    if (match) {
      setSelectedId(match.id);
      setNotFoundPlotParam(null);
      return;
    }

    const numericId = Number(param);
    if (Number.isInteger(numericId) && byId.has(numericId)) {
      setSelectedId(numericId);
      setNotFoundPlotParam(null);
      return;
    }

    setSelectedId(null);
    setNotFoundPlotParam(param);
  }, [summariesReady, byKey, byId]);

  // Listen for browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      const param = readPlotParamFromUrl();
      if (!param) {
        setSelectedId(null);
        setNotFoundPlotParam(null);
        return;
      }
      const match = byKey.get(param) ?? byKey.get(param.toUpperCase());
      if (match) {
        setSelectedId(match.id);
        setNotFoundPlotParam(null);
      } else {
        setSelectedId(null);
        setNotFoundPlotParam(param);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [byKey]);

  const value = useMemo<SelectionContextValue>(
    () => ({
      selectedId,
      hoveredId,
      selectPlot,
      setHovered,
      notFoundPlotParam,
      clearNotFoundPlotParam,
    }),
    [
      selectedId,
      hoveredId,
      selectPlot,
      setHovered,
      notFoundPlotParam,
      clearNotFoundPlotParam,
    ]
  );

  return (
    <SelectionContext.Provider value={value}>
      {children}
    </SelectionContext.Provider>
  );
}

export function useSelection(): SelectionContextValue {
  const ctx = useContext(SelectionContext);
  if (!ctx) {
    throw new Error("useSelection must be used within a SelectionProvider");
  }
  return ctx;
}
