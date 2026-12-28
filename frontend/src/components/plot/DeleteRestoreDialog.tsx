"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ApiError } from "@/lib/api";
import { deletePlot, restorePlot } from "@/lib/plotsApi";
import type { PlotDetail } from "@/lib/types";

export interface DeleteRestoreDialogProps {
  open: boolean;
  mode: "delete" | "restore";
  plotId: number | null;
  plotLabel?: string | null;
  onClose: () => void;
  onDone: (updated: PlotDetail) => void;
}

export function DeleteRestoreDialog({
  open,
  mode,
  plotId,
  plotLabel,
  onClose,
  onDone,
}: DeleteRestoreDialogProps) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReason("");
    setError(null);
  }, [open]);

  const isDelete = mode === "delete";
  const title = isDelete ? "Delete Property" : "Restore Property";

  const handleConfirm = async () => {
    if (plotId === null) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      setError("Please enter a short reason before continuing.");
      return;
    }
    if (trimmed.length > 200) {
      setError("Please keep the reason under 200 characters.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const updated = isDelete
        ? await deletePlot(plotId, trimmed)
        : await restorePlot(plotId, trimmed);
      onDone(updated);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === "CONFLICT_PLOT_KEY") {
        setError(
          "Another active plot already uses this plot number. Please resolve the conflict first."
        );
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Could not update this property. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant={isDelete ? "danger" : "primary"}
            onClick={() => void handleConfirm()}
            disabled={submitting}
          >
            {submitting
              ? "Working..."
              : isDelete
                ? "Confirm delete"
                : "Confirm restore"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-base text-ink">
          {isDelete
            ? `This will remove ${plotLabel ? `Plot ${plotLabel}` : "this property"} from active searches. You can restore it later.`
            : `This will bring ${plotLabel ? `Plot ${plotLabel}` : "this property"} back into active searches.`}
        </p>

        <div className="space-y-2">
          <label
            htmlFor="delete-restore-reason"
            className="block text-base font-semibold text-ink"
          >
            Reason (required)
          </label>
          <textarea
            id="delete-restore-reason"
            rows={3}
            maxLength={200}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError(null);
            }}
            placeholder={
              isDelete
                ? "Example: Duplicate entry"
                : "Example: Removed by mistake"
            }
            className="w-full rounded-card border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          {error ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
