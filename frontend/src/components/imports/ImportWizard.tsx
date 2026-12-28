"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Dialog } from "@/components/ui/Dialog";
import { Spinner } from "@/components/ui/Spinner";
import { ApiError } from "@/lib/api";
import { displayValue } from "@/lib/format";
import {
  applyImport,
  discardImport,
  getImport,
  getImportDiff,
  getImportWarnings,
  listImports,
  undoImport,
  uploadImport,
  validateExcelFile,
  type ImportChangeItem,
  type ImportRecord,
  type ImportWarningItem,
} from "@/lib/importsApi";
import {
  attentionRowsSentence,
  changedPlotsSentence,
  fieldLabel,
  formatCount,
  friendlyImportError,
  missingPlotsSentence,
  newPlotsSentence,
  samePlotsSentence,
  statusLabel,
} from "@/lib/importCopy";
import { getWarningInfo } from "@/lib/warningCatalog";

type WizardStep = "choose" | "review" | "done";

function readCounts(c: Record<string, number | undefined> | undefined): {
  added: number;
  changed: number;
  unchanged: number;
  missing: number;
} {
  if (!c) return { added: 0, changed: 0, unchanged: 0, missing: 0 };
  return {
    added: c.ADDED ?? c.added ?? 0,
    changed: c.CHANGED ?? c.changed ?? 0,
    unchanged: c.UNCHANGED ?? c.unchanged ?? 0,
    missing: c.MISSING ?? c.missing ?? 0,
  };
}

function extractCounts(record: ImportRecord): {
  added: number;
  changed: number;
  unchanged: number;
  missing: number;
} {
  return readCounts(record.summary?.counts ?? record.summary?.applied);
}

function normalizeChanges(
  changes: ImportChangeItem["changes"] | undefined
): Array<{ field: string; before: string | null; after: string | null; overridden?: boolean }> {
  if (!changes) return [];
  if (Array.isArray(changes)) return changes;
  return Object.entries(changes).map(([field, val]) => ({
    field,
    before: val?.before ?? null,
    after: val?.after ?? null,
  }));
}

function itemPlotLabel(item: ImportChangeItem): string {
  return displayValue(item.plot ?? item.plot_key ?? (item.row_number ? `Row ${item.row_number}` : null));
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ImportWizard() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<WizardStep>("choose");
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeRecord, setActiveRecord] = useState<ImportRecord | null>(null);
  const [changeHash, setChangeHash] = useState<string>("");
  const [counts, setCounts] = useState({
    added: 0,
    changed: 0,
    unchanged: 0,
    missing: 0,
  });
  const [addedItems, setAddedItems] = useState<ImportChangeItem[]>([]);
  const [changedItems, setChangedItems] = useState<ImportChangeItem[]>([]);
  const [missingItems, setMissingItems] = useState<ImportChangeItem[]>([]);
  const [warnings, setWarnings] = useState<ImportWarningItem[]>([]);
  const [warningsTotal, setWarningsTotal] = useState(0);

  const [showDetails, setShowDetails] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [deactivateMissing, setDeactivateMissing] = useState(false);

  const [confirmApplyOpen, setConfirmApplyOpen] = useState(false);
  const [confirmUndoTarget, setConfirmUndoTarget] = useState<ImportRecord | null>(null);

  const [pastUpdates, setPastUpdates] = useState<ImportRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadPastUpdates = useCallback(async () => {
    setLoadingHistory(true);
    setHistoryError(null);
    try {
      const res = await listImports(1, 50);
      setPastUpdates(res.items);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "ERROR";
      setHistoryError(friendlyImportError(code, err instanceof Error ? err.message : undefined));
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadPastUpdates();
  }, [loadPastUpdates]);

  const latestAppliedId =
    pastUpdates.find((item) => item.status === "applied")?.id ?? null;

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return;
    setError(null);

    const validation = validateExcelFile(file);
    if (!validation.valid) {
      setError(validation.error ?? "Please choose a valid .xlsx Excel file.");
      return;
    }

    setUploading(true);
    try {
      const staged = await uploadImport(file);
      const [detail, diffRes, warnRes, addedRes, changedRes, missingRes] =
        await Promise.all([
          getImport(staged.id),
          getImportDiff(staged.id, { page: 1, pageSize: 1 }),
          getImportWarnings(staged.id, { page: 1, pageSize: 100 }),
          getImportDiff(staged.id, { category: "ADDED", page: 1, pageSize: 100 }),
          getImportDiff(staged.id, { category: "CHANGED", page: 1, pageSize: 100 }),
          getImportDiff(staged.id, { category: "MISSING", page: 1, pageSize: 100 }),
        ]);

      setActiveRecord(detail);
      setChangeHash(diffRes.diff_hash);
      setCounts(readCounts(diffRes.counts));
      setAddedItems(addedRes.items);
      setChangedItems(changedRes.items);
      setMissingItems(missingRes.items);
      setWarnings(warnRes.items);
      setWarningsTotal(warnRes.total);
      setShowDetails(false);
      setShowAdvanced(false);
      setDeactivateMissing(false);
      setStep("review");
      void loadPastUpdates();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "ERROR";
      setError(friendlyImportError(code, err instanceof Error ? err.message : undefined));
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const totalActionableChanges =
    counts.added + counts.changed + (deactivateMissing ? counts.missing : 0);

  const handleConfirmApply = async () => {
    if (!activeRecord) return;
    setConfirmApplyOpen(false);
    setBusy(true);
    setError(null);
    try {
      const applied = await applyImport(
        activeRecord.id,
        changeHash,
        deactivateMissing
      );
      setActiveRecord(applied);
      setStep("done");
      await loadPastUpdates();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "ERROR";
      setError(friendlyImportError(code, err instanceof Error ? err.message : undefined));
    } finally {
      setBusy(false);
    }
  };

  const handleDiscard = async () => {
    if (!activeRecord) return;
    setBusy(true);
    setError(null);
    try {
      await discardImport(activeRecord.id);
      setActiveRecord(null);
      setChangeHash("");
      setStep("choose");
      await loadPastUpdates();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "ERROR";
      setError(friendlyImportError(code, err instanceof Error ? err.message : undefined));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmUndo = async () => {
    const target = confirmUndoTarget;
    if (!target) return;
    setConfirmUndoTarget(null);
    setBusy(true);
    setError(null);
    try {
      await undoImport(target.id);
      if (activeRecord && activeRecord.id === target.id) {
        setStep("choose");
        setActiveRecord(null);
      }
      await loadPastUpdates();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "ERROR";
      setError(friendlyImportError(code, err instanceof Error ? err.message : undefined));
    } finally {
      setBusy(false);
    }
  };

  const stepNumber = step === "choose" ? 1 : step === "review" ? 2 : 3;

  return (
    <div className="mx-auto max-w-4xl px-6 py-8 text-[18px]">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink">Update data from Excel</h1>
          <p className="mt-1 text-base text-ink-muted">
            Step {stepNumber} of 3
          </p>
        </div>
        <Link
          href="/admin/review"
          className="inline-flex min-h-[48px] items-center rounded-card border border-border bg-surface px-4 text-base font-semibold text-ink hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Rows needing attention
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-6 rounded-card border border-danger bg-red-50 p-4 text-danger"
        >
          <p className="font-semibold">{error}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setError(null);
                if (step === "review") {
                  setStep("choose");
                  setActiveRecord(null);
                }
              }}
            >
              Retry
            </Button>
          </div>
        </div>
      )}

      {step === "choose" && (
        <section className="rounded-card border border-border bg-surface p-6 shadow-sm">
          <h2 className="text-xl font-bold text-ink">Choose your Excel file</h2>
          <p className="mt-2 text-ink-muted">
            Select the committee&apos;s saved Excel workbook (.xlsx). Nothing changes until you review and press Apply.
          </p>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void handleFile(e.dataTransfer.files?.[0]);
            }}
            className={`mt-6 flex flex-col items-center justify-center rounded-card border-2 border-dashed px-6 py-12 text-center transition-colors ${
              dragging ? "border-primary bg-green-50" : "border-border bg-bg"
            }`}
          >
            {uploading ? (
              <div className="flex flex-col items-center gap-3">
                <Spinner />
                <p className="font-semibold text-ink">Reading your Excel file…</p>
              </div>
            ) : (
              <>
                <p className="text-lg font-semibold text-ink">
                  Drag and drop your .xlsx file here
                </p>
                <p className="mt-2 text-base text-ink-muted">or</p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx"
                  className="sr-only"
                  aria-label="Choose Excel file"
                  onChange={(e) => void handleFile(e.target.files?.[0])}
                />
                <div className="mt-4">
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Choose file
                  </Button>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {step === "review" && activeRecord && (
        <section className="rounded-card border border-border bg-surface p-6 shadow-sm">
          <h2 className="text-xl font-bold text-ink">Here is what will change</h2>
          <p className="mt-1 text-base text-ink-muted">
            File: <span className="font-semibold text-ink">{activeRecord.filename}</span>
          </p>

          {activeRecord.identical_to_last_applied && (
            <div className="mt-4 rounded-card border border-amber-400 bg-amber-50 p-4 text-amber-900">
              <p className="font-semibold">This is the same file as last time</p>
              <p className="text-base">
                You can review the summary below or cancel if no update is needed.
              </p>
            </div>
          )}

          <ul className="mt-5 space-y-2 rounded-card bg-bg p-4 text-ink">
            <li>• {newPlotsSentence(counts.added)}</li>
            <li>• {changedPlotsSentence(counts.changed)}</li>
            <li>• {samePlotsSentence(counts.unchanged)}</li>
            <li>• {attentionRowsSentence(warningsTotal)}</li>
          </ul>

          {counts.missing > 0 && (
            <div className="mt-5 rounded-card border border-border bg-bg p-4">
              <p className="text-ink">{missingPlotsSentence(counts.missing)}</p>
              <button
                type="button"
                aria-expanded={showAdvanced}
                onClick={() => setShowAdvanced((v) => !v)}
                className="mt-2 inline-flex min-h-[48px] items-center text-base font-semibold text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {showAdvanced ? "Hide Advanced" : "Advanced"}
              </button>
              {showAdvanced && (
                <label className="mt-2 flex cursor-pointer items-start gap-3 rounded-card border border-border bg-surface p-3 text-base text-ink">
                  <input
                    type="checkbox"
                    checked={deactivateMissing}
                    onChange={(e) => setDeactivateMissing(e.target.checked)}
                    className="mt-1 h-5 w-5"
                  />
                  <span>
                    Deactivate {formatCount(counts.missing)}{" "}
                    {counts.missing === 1 ? "plot" : "plots"} missing from this file (off by default)
                  </span>
                </label>
              )}
            </div>
          )}

          <div className="mt-5">
            <Button
              type="button"
              variant="secondary"
              aria-expanded={showDetails}
              onClick={() => setShowDetails((v) => !v)}
            >
              {showDetails ? "Hide details" : "Show details"}
            </Button>

            {showDetails && (
              <div className="mt-4 space-y-6">
                {addedItems.length > 0 && (
                  <div>
                    <h3 className="text-lg font-bold text-ink">
                      {newPlotsSentence(counts.added)}
                    </h3>
                    <div className="mt-2 overflow-x-auto rounded-card border border-border">
                      <table className="w-full text-left text-base">
                        <thead className="bg-bg text-ink">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Plot</th>
                            <th className="px-4 py-3 font-semibold">Land Owner</th>
                          </tr>
                        </thead>
                        <tbody>
                          {addedItems.map((item, idx) => (
                            <tr key={`add-${idx}`} className="border-t border-border">
                              <td className="px-4 py-3">{itemPlotLabel(item)}</td>
                              <td className="px-4 py-3">{displayValue(item.name)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {changedItems.length > 0 && (
                  <div>
                    <h3 className="text-lg font-bold text-ink">
                      {changedPlotsSentence(counts.changed)}
                    </h3>
                    <div className="mt-2 overflow-x-auto rounded-card border border-border">
                      <table className="w-full text-left text-base">
                        <thead className="bg-bg text-ink">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Plot</th>
                            <th className="px-4 py-3 font-semibold">Field</th>
                            <th className="px-4 py-3 font-semibold">Was</th>
                            <th className="px-4 py-3 font-semibold">Now</th>
                            <th className="px-4 py-3 font-semibold">Note</th>
                          </tr>
                        </thead>
                        <tbody>
                          {changedItems.flatMap((item, iIdx) =>
                            normalizeChanges(item.changes).map((chg, cIdx) => {
                              const hasManualEdit =
                                chg.overridden ||
                                (item.overridden_fields?.includes(chg.field) ?? false);
                              return (
                                <tr
                                  key={`chg-${iIdx}-${cIdx}`}
                                  className="border-t border-border"
                                >
                                  <td className="px-4 py-3">{itemPlotLabel(item)}</td>
                                  <td className="px-4 py-3">{fieldLabel(chg.field)}</td>
                                  <td className="px-4 py-3">{displayValue(chg.before)}</td>
                                  <td className="px-4 py-3 font-semibold">
                                    {displayValue(chg.after)}
                                  </td>
                                  <td className="px-4 py-3">
                                    {hasManualEdit ? (
                                      <Chip tone="amber">Your manual edit stays</Chip>
                                    ) : (
                                      "—"
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {missingItems.length > 0 && (
                  <div>
                    <h3 className="text-lg font-bold text-ink">
                      Plots not in this file
                    </h3>
                    <div className="mt-2 overflow-x-auto rounded-card border border-border">
                      <table className="w-full text-left text-base">
                        <thead className="bg-bg text-ink">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Plot</th>
                            <th className="px-4 py-3 font-semibold">Land Owner</th>
                          </tr>
                        </thead>
                        <tbody>
                          {missingItems.map((item, idx) => (
                            <tr key={`miss-${idx}`} className="border-t border-border">
                              <td className="px-4 py-3">{itemPlotLabel(item)}</td>
                              <td className="px-4 py-3">{displayValue(item.name)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {warningsTotal > 0 && (
            <div className="mt-6 rounded-card border border-amber-300 bg-amber-50 p-4">
              <h3 className="text-lg font-bold text-amber-900">
                Rows that need attention ({formatCount(warningsTotal)})
              </h3>
              <p className="mt-1 text-base text-amber-900">
                These notes do not stop you from updating the data.
              </p>
              <ul className="mt-3 space-y-2 text-base text-ink">
                {warnings.slice(0, 10).map((w) => {
                  const info = getWarningInfo(w.code);
                  return (
                    <li
                      key={w.id}
                      className="rounded-card border border-amber-200 bg-surface p-3"
                    >
                      <p className="font-semibold">
                        {w.row_number ? `Row ${w.row_number}: ` : ""}
                        {info.title}
                      </p>
                      <p className="text-ink-muted">{info.whatHappens}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => void handleDiscard()}
            >
              Cancel this update
            </Button>

            {totalActionableChanges > 0 ? (
              <Button
                type="button"
                variant="primary"
                disabled={busy}
                onClick={() => setConfirmApplyOpen(true)}
              >
                {busy
                  ? "Applying…"
                  : `Apply ${formatCount(totalActionableChanges)} ${
                      totalActionableChanges === 1 ? "change" : "changes"
                    }`}
              </Button>
            ) : (
              <p className="font-semibold text-ink-muted">Nothing to update</p>
            )}
          </div>
        </section>
      )}

      {step === "done" && activeRecord && (
        <section className="rounded-card border border-border bg-surface p-6 shadow-sm">
          <h2 className="text-2xl font-bold text-primary">Update complete</h2>
          <p className="mt-2 text-ink">
            {activeRecord.filename} has been applied.
          </p>
          <ul className="mt-4 space-y-1 rounded-card bg-bg p-4 text-ink">
            <li>• {newPlotsSentence(extractCounts(activeRecord).added)}</li>
            <li>• {changedPlotsSentence(extractCounts(activeRecord).changed)}</li>
            <li>• {samePlotsSentence(extractCounts(activeRecord).unchanged)}</li>
          </ul>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/admin/plots"
              className="inline-flex min-h-[48px] items-center rounded-card bg-primary px-5 text-base font-semibold text-white hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              See what changed
            </Link>
            {latestAppliedId === activeRecord.id && (
              <Button
                type="button"
                variant="danger"
                disabled={busy}
                onClick={() => setConfirmUndoTarget(activeRecord)}
              >
                Undo this update
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setActiveRecord(null);
                setStep("choose");
              }}
            >
              Update another file
            </Button>
          </div>
        </section>
      )}

      <section className="mt-10 rounded-card border border-border bg-surface p-6 shadow-sm">
        <h2 className="text-xl font-bold text-ink">Past updates</h2>
        {loadingHistory ? (
          <div className="mt-4 flex items-center gap-3 text-ink-muted">
            <Spinner />
            <span>Loading past updates…</span>
          </div>
        ) : historyError ? (
          <p className="mt-4 text-danger">{historyError}</p>
        ) : pastUpdates.length === 0 ? (
          <p className="mt-4 text-ink-muted">No Excel updates have been made yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-card border border-border">
            <table className="w-full text-left text-base">
              <thead className="bg-bg text-ink">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">File</th>
                  <th className="px-4 py-3 font-semibold">Who</th>
                  <th className="px-4 py-3 font-semibold">Summary</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {pastUpdates.map((item) => {
                  const c = extractCounts(item);
                  const isLatestApplied =
                    item.status === "applied" && item.id === latestAppliedId;
                  return (
                    <tr key={item.id} className="border-t border-border">
                      <td className="px-4 py-3 whitespace-nowrap">
                        {formatDate(item.applied_at ?? item.created_at)}
                      </td>
                      <td className="px-4 py-3">{displayValue(item.filename)}</td>
                      <td className="px-4 py-3">
                        {displayValue(
                          item.created_by_username ??
                            (item.created_by != null ? `Admin ${item.created_by}` : null)
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {formatCount(c.added)} new, {formatCount(c.changed)} changed
                      </td>
                      <td className="px-4 py-3">
                        <Chip
                          tone={
                            item.status === "applied"
                              ? "green"
                              : item.status === "undone"
                                ? "amber"
                                : "neutral"
                          }
                        >
                          {statusLabel(item.status)}
                        </Chip>
                      </td>
                      <td className="px-4 py-3">
                        {isLatestApplied ? (
                          <Button
                            type="button"
                            variant="danger"
                            disabled={busy}
                            onClick={() => setConfirmUndoTarget(item)}
                          >
                            Undo
                          </Button>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog
        open={confirmApplyOpen}
        title="Confirm update"
        onClose={() => setConfirmApplyOpen(false)}
      >
        <p className="text-ink">Are you sure you want to apply these changes?</p>
        <ul className="mt-3 space-y-1 text-base text-ink">
          <li>• {newPlotsSentence(counts.added)}</li>
          <li>• {changedPlotsSentence(counts.changed)}</li>
          <li>• {samePlotsSentence(counts.unchanged)}</li>
          {deactivateMissing && counts.missing > 0 && (
            <li className="font-semibold text-danger">
              • Deactivate {formatCount(counts.missing)} missing{" "}
              {counts.missing === 1 ? "plot" : "plots"}
            </li>
          )}
        </ul>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setConfirmApplyOpen(false)}
          >
            Go back
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => void handleConfirmApply()}
          >
            Yes, apply changes
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={confirmUndoTarget !== null}
        title="Undo this update?"
        onClose={() => setConfirmUndoTarget(null)}
      >
        <p className="text-ink">
          This will return the plot records to how they were before{" "}
          <span className="font-semibold">
            {confirmUndoTarget?.filename ?? "this update"}
          </span>{" "}
          was applied.
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setConfirmUndoTarget(null)}
          >
            Keep update
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={() => void handleConfirmUndo()}
          >
            Yes, undo update
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
