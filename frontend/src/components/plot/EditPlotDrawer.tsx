"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Sheet } from "@/components/ui/Sheet";
import { ApiError } from "@/lib/api";
import { displayValue } from "@/lib/format";
import {
  EDITABLE_PLOT_FIELDS,
  getCurrentFieldValue,
  getRawFieldValue,
  patchPlot,
  validatePlotFields,
} from "@/lib/plotsApi";
import type { PlotDetail } from "@/lib/types";

export interface EditPlotDrawerProps {
  open: boolean;
  plot: PlotDetail | null;
  onClose: () => void;
  onSaved: (updated: PlotDetail) => void;
}

export function EditPlotDrawer({
  open,
  plot,
  onClose,
  onSaved,
}: EditPlotDrawerProps) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [initialValues, setInitialValues] = useState<Record<string, string>>({});
  const [revertedFields, setRevertedFields] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !plot) return;
    const next: Record<string, string> = {};
    for (const field of EDITABLE_PLOT_FIELDS) {
      next[field.key] = getCurrentFieldValue(plot, field.key);
    }
    setValues(next);
    setInitialValues(next);
    setRevertedFields(new Set());
    setReason("");
    setFieldErrors({});
    setSubmitError(null);
  }, [open, plot]);

  if (!plot) {
    return null;
  }

  const handleChange = (key: string, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setRevertedFields((prev) => {
      if (!prev.has(key)) return prev;
      const copy = new Set(prev);
      copy.delete(key);
      return copy;
    });
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    setSubmitError(null);
  };

  const handleRevert = (key: string, rawKey: string) => {
    const rawVal = getRawFieldValue(plot, rawKey) ?? "";
    setValues((prev) => ({ ...prev, [key]: rawVal }));
    setRevertedFields((prev) => {
      const copy = new Set(prev);
      copy.add(key);
      return copy;
    });
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    setSubmitError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors = validatePlotFields(values, reason, false);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const setPayload: Record<string, string | null> = {};
    const revertList: string[] = [];

    for (const field of EDITABLE_PLOT_FIELDS) {
      const key = field.key;
      if (revertedFields.has(key)) {
        revertList.push(key);
        continue;
      }
      const nextVal = (values[key] ?? "").trim();
      const prevVal = (initialValues[key] ?? "").trim();
      if (nextVal !== prevVal) {
        setPayload[key] = nextVal === "" ? null : nextVal;
      }
    }

    if (Object.keys(setPayload).length === 0 && revertList.length === 0) {
      setSubmitError("No changes were made.");
      return;
    }

    setSaving(true);
    setSubmitError(null);
    try {
      const updated = await patchPlot(plot.id, {
        set: setPayload,
        revert: revertList,
        reason: reason.trim() === "" ? null : reason.trim(),
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === "CONFLICT_PLOT_KEY") {
        setSubmitError(
          "Another active plot already uses this plot number. Please check and try again."
        );
      } else if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else {
        setSubmitError("Could not save changes. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Edit Property">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
        <p className="text-sm text-ink-muted">
          Committee values stay saved safely. Changes you make here are kept
          even when a new committee file is uploaded.
        </p>

        {submitError ? (
          <div
            role="alert"
            className="rounded-card border border-danger bg-red-50 px-4 py-3 text-base text-danger"
          >
            {submitError}
          </div>
        ) : null}

        <div className="space-y-4">
          {EDITABLE_PLOT_FIELDS.map((field) => {
            const rawVal = getRawFieldValue(plot, field.rawKey);
            const hasSavedChange = Object.prototype.hasOwnProperty.call(
              plot.overrides,
              field.key
            );
            const isQueuedRevert = revertedFields.has(field.key);
            const inputId = `edit-plot-${field.key}`;
            const error = fieldErrors[field.key];

            return (
              <div
                key={field.key}
                className="space-y-2 rounded-card border border-border bg-bg/40 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={inputId}
                    className="text-base font-semibold text-ink"
                  >
                    {field.label}
                  </label>
                  <div className="flex items-center gap-2">
                    {isQueuedRevert ? (
                      <Chip tone="amber">Will revert</Chip>
                    ) : hasSavedChange ? (
                      <Chip tone="blue">Edited</Chip>
                    ) : null}
                  </div>
                </div>

                <div className="text-sm text-ink-muted">
                  <span>Committee value: </span>
                  <span className="font-medium text-ink">
                    {displayValue(rawVal)}
                  </span>
                </div>

                {field.type === "textarea" ? (
                  <textarea
                    id={inputId}
                    rows={2}
                    value={values[field.key] ?? ""}
                    onChange={(e) => handleChange(field.key, e.target.value)}
                    aria-invalid={Boolean(error)}
                    className="w-full rounded-card border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                ) : (
                  <input
                    id={inputId}
                    type={field.type === "count" ? "text" : field.type}
                    inputMode={field.type === "count" ? "numeric" : undefined}
                    value={values[field.key] ?? ""}
                    onChange={(e) => handleChange(field.key, e.target.value)}
                    aria-invalid={Boolean(error)}
                    className="min-h-[48px] w-full rounded-card border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                )}

                {error ? (
                  <p role="alert" className="text-sm font-medium text-danger">
                    {error}
                  </p>
                ) : null}

                {hasSavedChange && !isQueuedRevert ? (
                  <Button
                    variant="secondary"
                    onClick={() => handleRevert(field.key, field.rawKey)}
                  >
                    Revert to committee value
                  </Button>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="space-y-2">
          <label
            htmlFor="edit-plot-reason"
            className="block text-base font-semibold text-ink"
          >
            Reason for change (optional)
          </label>
          <textarea
            id="edit-plot-reason"
            rows={2}
            maxLength={200}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setFieldErrors((prev) => {
                if (!prev.reason) return prev;
                const copy = { ...prev };
                delete copy.reason;
                return copy;
              });
            }}
            placeholder="Example: Updated phone number per owner request"
            className="w-full rounded-card border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          {fieldErrors.reason ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {fieldErrors.reason}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? "Saving..." : "Save changes"}
          </Button>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
