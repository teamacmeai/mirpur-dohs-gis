import React from "react";

export type ChipTone = "neutral" | "green" | "amber" | "red" | "blue";

export interface ChipProps {
  children: React.ReactNode;
  tone?: ChipTone;
  className?: string;
}

const TONE_CLASSES: Record<ChipTone, string> = {
  neutral: "bg-bg text-ink-muted border-border",
  green: "bg-primary-soft text-primary border-primary/20",
  amber: "bg-amber-soft text-amber-hover border-amber/20",
  red: "bg-danger-soft text-danger-hover border-danger/20",
  blue: "bg-info-soft text-info border-info/20",
};

export function Chip({ children, tone = "neutral", className = "" }: ChipProps) {
  return (
    <span
      className={[
        "inline-flex items-center rounded-control border px-3 py-0.5 text-sm font-medium",
        TONE_CLASSES[tone],
        className,
      ].join(" ")}
    >
      {children}
    </span>
  );
}
