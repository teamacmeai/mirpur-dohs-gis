"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { ApiError } from "@/lib/api";
import {
  getImportWarnings,
  listImports,
  type ImportRecord,
  type ImportWarningItem,
} from "@/lib/importsApi";
import { formatCount, friendlyImportError } from "@/lib/importCopy";
import { getWarningInfo } from "@/lib/warningCatalog";

export function ReviewQueue() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [latestApplied, setLatestApplied] = useState<ImportRecord | null>(null);
  const [warnings, setWarnings] = useState<ImportWarningItem[]>([]);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await listImports(1, 50);
        const latest = res.items.find((item) => item.status === "applied") ?? null;
        if (!active) return;
        setLatestApplied(latest);
        if (latest) {
          const warnRes = await getImportWarnings(latest.id, { page: 1, pageSize: 200 });
          if (!active) return;
          setWarnings(warnRes.items);
        } else {
          setWarnings([]);
        }
      } catch (err) {
        if (!active) return;
        const code = err instanceof ApiError ? err.code : "ERROR";
        setError(friendlyImportError(code, err instanceof Error ? err.message : undefined));
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, []);

  const grouped = warnings.reduce<Record<string, ImportWarningItem[]>>((acc, w) => {
    if (!acc[w.code]) acc[w.code] = [];
    acc[w.code].push(w);
    return acc;
  }, {});

  const groupCodes = Object.keys(grouped);

  return (
    <div className="mx-auto max-w-4xl px-6 py-8 text-[18px]">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink">Rows needing attention</h1>
          <p className="mt-1 text-base text-ink-muted">
            Notes from the latest Excel update.
          </p>
        </div>
        <Link
          href="/admin/imports"
          className="inline-flex min-h-[48px] items-center rounded-card bg-primary px-5 text-base font-semibold text-white hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Update data from Excel
        </Link>
      </div>

      {loading ? (
        <div className="flex items-center gap-3 rounded-card border border-border bg-surface p-6 text-ink-muted">
          <Spinner />
          <span>Loading rows needing attention…</span>
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-card border border-danger bg-red-50 p-4 text-danger"
        >
          <p className="font-semibold">{error}</p>
        </div>
      ) : !latestApplied ? (
        <div className="rounded-card border border-border bg-surface p-6 text-ink-muted">
          No Excel update has been applied yet.
        </div>
      ) : warnings.length === 0 ? (
        <div className="rounded-card border border-border bg-surface p-6 text-ink">
          <p className="font-semibold text-primary">
            Everything looks good in {latestApplied.filename}.
          </p>
          <p className="mt-1 text-base text-ink-muted">
            There are no rows needing attention from the latest update.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <p className="text-base text-ink-muted">
            From file:{" "}
            <span className="font-semibold text-ink">{latestApplied.filename}</span>{" "}
            ({formatCount(warnings.length)}{" "}
            {warnings.length === 1 ? "item" : "items"})
          </p>

          {groupCodes.map((code) => {
            const info = getWarningInfo(code);
            const items = grouped[code];
            return (
              <section
                key={code}
                className="rounded-card border border-border bg-surface p-6 shadow-sm"
              >
                <h2 className="text-xl font-bold text-ink">
                  {info.title} ({formatCount(items.length)})
                </h2>
                <p className="mt-1 text-base text-ink-muted">{info.whatHappens}</p>
                <ul className="mt-4 divide-y divide-border rounded-card border border-border">
                  {items.map((item) => {
                    const href = item.plot_key
                      ? `/admin?plot=${encodeURIComponent(item.plot_key)}`
                      : "/admin";
                    return (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-base"
                      >
                        <div>
                          <p className="font-semibold text-ink">
                            {item.row_number ? `Row ${item.row_number}` : "File note"}
                          </p>
                          <p className="text-ink-muted">{item.message}</p>
                        </div>
                        <Link
                          href={href}
                          className="inline-flex min-h-[48px] items-center rounded-card border border-border bg-bg px-4 text-base font-semibold text-primary hover:bg-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          Open on map
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
