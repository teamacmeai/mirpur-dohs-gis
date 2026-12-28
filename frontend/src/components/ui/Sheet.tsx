"use client";

import React, { useEffect, useRef } from "react";
import { Button } from "./Button";

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  closeLabel?: string;
}

/**
 * Accessible side panel on desktop and bottom sheet on mobile.
 * Closes on Escape and restores focus to the previously focused element.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  closeLabel = "Close",
}: SheetProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[600] flex items-end md:items-stretch md:justify-start">
      <div
        className="fixed inset-0 bg-slate-900/30"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={[
          "relative z-10 flex max-h-[85vh] w-full flex-col rounded-t-card border border-border bg-surface shadow-panel outline-none",
          "md:max-h-full md:w-[420px] md:rounded-l-none md:rounded-r-card",
        ].join(" ")}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <h2 className="text-xl font-bold text-ink">{title}</h2>
          <Button variant="ghost" onClick={onClose} aria-label={closeLabel}>
            {closeLabel}
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}
