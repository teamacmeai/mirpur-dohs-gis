"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { displayValue } from "@/lib/format";
import type { PlotSummary } from "@/lib/types";

const MAX_RESULTS = 20;

function foldText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export interface PlotSearchProps {
  summaries: PlotSummary[];
  onSelect: (id: number) => void;
  disabled?: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export function PlotSearch({
  summaries,
  onSelect,
  disabled = false,
  inputRef,
}: PlotSearchProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const internalRef = useRef<HTMLInputElement | null>(null);
  const ref = inputRef ?? internalRef;
  const listboxId = useId();

  const indexed = useMemo(() => {
    return summaries.map((item) => {
      const hay = foldText(
        [
          item.plot ?? "",
          item.plot_key ?? "",
          item.land_owner ?? "",
          item.road ?? "",
          item.avenue ?? "",
        ].join(" ")
      );
      return { item, hay };
    });
  }, [summaries]);

  const results = useMemo(() => {
    const q = foldText(query);
    if (!q) return [];
    const matches: PlotSummary[] = [];
    for (const entry of indexed) {
      if (entry.hay.includes(q)) {
        matches.push(entry.item);
        if (matches.length >= MAX_RESULTS) break;
      }
    }
    return matches;
  }, [indexed, query]);

  const showList = open && query.trim() !== "";

  function choose(item: PlotSummary) {
    setQuery(item.plot ?? item.plot_key ?? "");
    setOpen(false);
    setActiveIndex(-1);
    onSelect(item.id);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!showList) {
      if (e.key === "ArrowDown" && query.trim() !== "") {
        setOpen(true);
        setActiveIndex(0);
        e.preventDefault();
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length === 0 ? -1 : (prev + 1) % results.length
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length === 0
          ? -1
          : prev <= 0
            ? results.length - 1
            : prev - 1
      );
    } else if (e.key === "Enter") {
      if (activeIndex >= 0 && activeIndex < results.length) {
        e.preventDefault();
        choose(results[activeIndex]);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  const activeOptionId =
    showList && activeIndex >= 0 && activeIndex < results.length
      ? `${listboxId}-opt-${results[activeIndex].id}`
      : undefined;

  return (
    <div className="relative w-full max-w-md">
      <label htmlFor={`${listboxId}-input`} className="sr-only">
        Search plots
      </label>
      <input
        ref={ref}
        id={`${listboxId}-input`}
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={activeOptionId}
        disabled={disabled}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActiveIndex(0);
        }}
        onFocus={() => {
          if (query.trim() !== "") setOpen(true);
        }}
        onBlur={() => {
          // Delay close so option clicks register cleanly
          window.setTimeout(() => setOpen(false), 120);
        }}
        onKeyDown={handleKeyDown}
        placeholder="Search by plot, owner, road, or avenue..."
        className="h-12 w-full rounded-card border border-border bg-surface px-4 text-base text-ink shadow-card placeholder:text-ink-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
      />

      {showList ? (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 top-14 z-[500] max-h-80 overflow-y-auto rounded-card border border-border bg-surface py-1 shadow-panel"
        >
          {results.length === 0 ? (
            <li
              role="presentation"
              className="px-4 py-3 text-sm text-ink-muted"
            >
              No matching plots found.
            </li>
          ) : (
            results.map((item, idx) => {
              const isActive = idx === activeIndex;
              return (
                <li
                  key={item.id}
                  id={`${listboxId}-opt-${item.id}`}
                  role="option"
                  aria-selected={isActive}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(item);
                  }}
                  className={`cursor-pointer px-4 py-2.5 text-sm ${
                    isActive ? "bg-primary-soft text-ink" : "text-ink hover:bg-bg"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">
                      Plot {displayValue(item.plot ?? item.plot_key)}
                    </span>
                    <span className="text-xs text-ink-muted">
                      Road {displayValue(item.road)} · Ave {displayValue(item.avenue)}
                    </span>
                  </div>
                  <p className="truncate text-xs text-ink-muted">
                    {displayValue(item.land_owner)}
                  </p>
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </div>
  );
}
