"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MapClientLoader } from "@/components/map/MapClientLoader";
import { DeleteRestoreDialog } from "@/components/plot/DeleteRestoreDialog";
import { EditPlotDrawer } from "@/components/plot/EditPlotDrawer";
import { HistoryDrawer } from "@/components/plot/HistoryDrawer";
import { PlotActions } from "@/components/plot/PlotActions";
import { PlotSidebar } from "@/components/plot/PlotSidebar";
import { PlotSearch } from "@/components/search/PlotSearch";
import { ErrorState } from "@/components/ui/ErrorState";
import { apiFetch, ApiError } from "@/lib/api";
import { SelectionProvider, useSelection } from "@/lib/selection";
import { usePlotFeatures } from "@/lib/usePlotFeatures";
import { useSummaries } from "@/lib/useSummaries";
import type { PlotDetail } from "@/lib/types";

function AdminMapWorkspace({
  summaries,
  byId,
  byKey,
  summariesLoading,
  summariesError,
  refreshSummaries,
}: {
  summaries: ReturnType<typeof useSummaries>["summaries"];
  byId: ReturnType<typeof useSummaries>["byId"];
  byKey: ReturnType<typeof useSummaries>["byKey"];
  summariesLoading: boolean;
  summariesError: string | null;
  refreshSummaries: () => Promise<void>;
}) {
  const {
    selectedId,
    hoveredId,
    selectPlot,
    setHovered,
    notFoundPlotParam,
    clearNotFoundPlotParam,
  } = useSelection();

  const { collection: plotFeatures } = usePlotFeatures();
  const [detail, setDetail] = useState<PlotDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailNotFound, setDetailNotFound] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const loadDetail = useCallback(async (id: number) => {
    setDetailLoading(true);
    setDetailError(null);
    setDetailNotFound(false);
    try {
      const data = await apiFetch<PlotDetail>(`/admin/plots/${id}`);
      setDetail(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setDetail(null);
        setDetailNotFound(true);
      } else {
        setDetailError(
          err instanceof ApiError
            ? err.message
            : "Could not load plot details. Please try again."
        );
      }
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId === null) {
      setDetail(null);
      setDetailError(null);
      setDetailNotFound(false);
      return;
    }
    void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const panelOpen = selectedId !== null || Boolean(notFoundPlotParam);

  const handlePlotSaved = useCallback(
    async (updated: PlotDetail) => {
      setDetail(updated);
      await refreshSummaries();
      await loadDetail(updated.id);
    },
    [refreshSummaries, loadDetail]
  );

  const handleClose = useCallback(() => {
    if (notFoundPlotParam) {
      clearNotFoundPlotParam();
    } else {
      selectPlot(null);
    }
  }, [notFoundPlotParam, clearNotFoundPlotParam, selectPlot]);

  return (
    <div className="flex h-[calc(100vh-81px)] w-full flex-col overflow-hidden md:flex-row">
      <PlotSidebar
        open={panelOpen}
        plot={detail}
        loading={detailLoading}
        error={detailError}
        notFound={detailNotFound || Boolean(notFoundPlotParam)}
        notFoundLabel={notFoundPlotParam}
        byKey={byKey}
        onSelectPlot={selectPlot}
        onClose={handleClose}
        onRetry={selectedId !== null ? () => void loadDetail(selectedId) : undefined}
        returnFocusRef={searchInputRef}
        actions={
          detail ? (
            <PlotActions
              isDeleted={detail.deleted_at !== null}
              onEdit={() => setEditOpen(true)}
              onViewHistory={() => setHistoryOpen(true)}
              onDeleteOrRestore={() => setDeleteDialogOpen(true)}
            />
          ) : null
        }
      />

      <EditPlotDrawer
        open={editOpen}
        plot={detail}
        onClose={() => setEditOpen(false)}
        onSaved={(updated) => void handlePlotSaved(updated)}
      />

      <HistoryDrawer
        open={historyOpen}
        plotId={detail?.id ?? null}
        plotLabel={detail?.plot ?? detail?.plot_key ?? null}
        onClose={() => setHistoryOpen(false)}
      />

      <DeleteRestoreDialog
        open={deleteDialogOpen}
        mode={detail?.deleted_at ? "restore" : "delete"}
        plotId={detail?.id ?? null}
        plotLabel={detail?.plot ?? detail?.plot_key ?? null}
        onClose={() => setDeleteDialogOpen(false)}
        onDone={(updated) => void handlePlotSaved(updated)}
      />

      <div className="relative flex-1 min-h-0">
        <div className="pointer-events-auto absolute left-3 right-16 top-3 z-[400] max-w-md space-y-2">
          <PlotSearch
            summaries={summaries}
            onSelect={selectPlot}
            disabled={summariesLoading && summaries.length === 0}
            inputRef={searchInputRef}
          />
          {summariesError ? (
            <ErrorState
              title="Plot list unavailable"
              message={summariesError}
              onRetry={() => void refreshSummaries()}
            />
          ) : null}
        </div>

        <MapClientLoader
          plotLayerProps={{
            collection: plotFeatures,
            summaries: byId,
            selectedId,
            hoveredId,
            onHover: setHovered,
            onSelect: selectPlot,
          }}
        />
      </div>
    </div>
  );
}

export function AdminMapShell() {
  const { summaries, byId, byKey, loading, error, ready, refresh } =
    useSummaries();

  return (
    <SelectionProvider byKey={byKey} byId={byId} summariesReady={ready}>
      <AdminMapWorkspace
        summaries={summaries}
        byId={byId}
        byKey={byKey}
        summariesLoading={loading}
        summariesError={error}
        refreshSummaries={refresh}
      />
    </SelectionProvider>
  );
}
