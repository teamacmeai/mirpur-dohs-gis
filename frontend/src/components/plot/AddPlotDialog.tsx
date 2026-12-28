"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ApiError } from "@/lib/api";
import {
  createPlot,
  EDITABLE_PLOT_FIELDS,
  validatePlotFields,
} from "@/lib/plotsApi";
import type { PlotCreateRequest, PlotDetail } from "@/lib/types";

export interface AddPlotDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: (created: PlotDetail) => void;
}

export function AddPlotDialog({
  open,
  onClose,
  onCreated,
}: AddPlotDialogProps) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setValues({});
    setReason("");
    setFieldErrors({});
    setSubmitError(null);
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors = validatePlotFields(values, reason, false);
    const hasAnyValue = EDITABLE_PLOT_FIELDS.some(
      (f) => (values[f.key] ?? "").trim() !== ""
    );
    if (!hasAnyValue) {
      errors.plot = "Please fill in at least a plot number or owner name.";
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const payload: PlotCreateRequest = {};
    for (const field of EDITABLE_PLOT_FIELDS) {
      const trimmed = (values[field.key] ?? "").trim();
      if (trimmed !== "") {
        (payload as Record<string, string>)[field.key] = trimmed;
      }
    }
    if (reason.trim() !== "") {
      payload.reason = reason.trim();
    }

    setSaving(true);
    setSubmitError(null);
    try {
      const created = await createPlot(payload);
      onCreated(created);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === "CONFLICT_PLOT_KEY") {
        setSubmitError(
          "Another active plot already uses this plot number. Please check and try again."
        );
      } else if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else {
        setSubmitError("Could not add this plot. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add Plot"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="add-plot-form"
            variant="primary"
            disabled={saving}
          >
            {saving ? "Adding..." : "Add plot"}
          </Button>
        </>
      }
    >
      <form
        id="add-plot-form"
        onSubmit={(e) => void handleSubmit(e)}
        className="max-h-[60vh] space-y-4 overflow-y-auto pr-1"
        noValidate
      >
        <p className="text-sm text-ink-muted">
          Add a new property record by hand. You can edit it anytime later.
        </p>

        {submitError ? (
          <div
            role="alert"
            className="rounded-card border border-danger bg-red-50 px-4 py-3 text-base text-danger"
          >
            {submitError}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {EDITABLE_PLOT_FIELDS.map((field) => {
            const inputId = `add-plot-${field.key}`;
            const error = fieldErrors[field.key];
            return (
              <div
                key={field.key}
                className={field.type === "textarea" ? "sm:col-span-2" : ""}
              >
                <label
                  htmlFor={inputId}
                  className="mb-1 block text-sm font-semibold text-ink"
                >
                  {field.label}
                </label>
                {field.type === "textarea" ? (
                  <textarea
                    id={inputId}
                    rows={2}
                    value={values[field.key] ?? ""}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="w-full rounded-card border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                ) : (
                  <input
                    id={inputId}
                    type={field.type === "count" ? "text" : field.type}
                    inputMode={field.type === "count" ? "numeric" : undefined}
                    value={values[field.key] ?? ""}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="min-h-[48px] w-full rounded-card border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                )}
                {error ? (
                  <p role="alert" className="mt-1 text-sm text-danger">
                    {error}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>

        <div>
          <label
            htmlFor="add-plot-reason"
            className="mb-1 block text-sm font-semibold text-ink"
          >
            Note / reason (optional)
          </label>
          <textarea
            id="add-plot-reason"
            rows={2}
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-card border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
      </form>
    </Dialog>
  );
}
