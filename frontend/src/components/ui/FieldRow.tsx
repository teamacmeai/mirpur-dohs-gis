import React from "react";
import { displayValue } from "@/lib/format";

export interface FieldRowProps {
  label: string;
  value: string | number | null | undefined;
  action?: React.ReactNode;
  className?: string;
}

export function FieldRow({ label, value, action, className = "" }: FieldRowProps) {
  return (
    <div
      className={[
        "flex items-start justify-between gap-4 border-b border-border/70 py-3 last:border-b-0",
        className,
      ].join(" ")}
    >
      <div className="min-w-0 flex-1">
        <dt className="text-sm font-medium text-ink-muted">{label}</dt>
        <dd className="mt-0.5 break-words text-base text-ink">{displayValue(value)}</dd>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
