import React from "react";

export interface StatCardProps {
  label: string;
  value: React.ReactNode;
  hint?: string;
  className?: string;
}

export function StatCard({ label, value, hint, className = "" }: StatCardProps) {
  return (
    <div
      className={[
        "rounded-card border border-border bg-surface p-5 shadow-card",
        className,
      ].join(" ")}
    >
      <p className="text-sm font-medium text-ink-muted">{label}</p>
      <p className="mt-1 text-3xl font-bold text-ink">{value}</p>
      {hint ? <p className="mt-1 text-sm text-ink-muted">{hint}</p> : null}
    </div>
  );
}
