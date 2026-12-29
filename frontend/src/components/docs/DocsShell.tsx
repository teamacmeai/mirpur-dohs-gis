"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import type { DocHeading, DocNav, DocNavItem, DocSearchEntry } from "@/lib/docs";

interface DocsShellProps {
  nav: DocNav;
  currentSlug: string;
  headings: DocHeading[];
  prev: DocNavItem | null;
  next: DocNavItem | null;
  searchIndex: DocSearchEntry[];
  children: ReactNode;
}

export function DocsShell({
  nav,
  currentSlug,
  headings,
  prev,
  next,
  searchIndex,
  children,
}: DocsShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return searchIndex
      .filter(
        (entry) =>
          entry.title.toLowerCase().includes(q) ||
          entry.section.toLowerCase().includes(q) ||
          entry.headings.some((h) => h.toLowerCase().includes(q))
      )
      .slice(0, 12);
  }, [query, searchIndex]);

  return (
    <div className="min-h-screen bg-bg text-ink">
      <header className="sticky top-0 z-30 border-b border-border bg-surface print:hidden">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-controls="docs-sidebar"
              className="inline-flex min-h-[44px] items-center rounded-card border border-border px-3 text-sm font-semibold lg:hidden"
            >
              Menu
            </button>
            <Link href="/docs" className="text-lg font-bold text-ink">
              Mirpur DOHS Docs
            </Link>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/admin"
              className="inline-flex min-h-[44px] items-center rounded-card border border-border px-4 text-sm font-semibold text-ink hover:bg-bg"
            >
              Back to Admin
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[260px_minmax(0,1fr)_220px] print:block">
        <aside
          id="docs-sidebar"
          className={`${menuOpen ? "block" : "hidden"} lg:block print:hidden`}
        >
          <div className="sticky top-20 space-y-4">
            <div className="relative">
              <label htmlFor="docs-search" className="sr-only">
                Search docs
              </label>
              <input
                id="docs-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search titles & headings..."
                className="w-full rounded-card border border-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
              />
              {query.trim().length > 0 && (
                <div className="absolute left-0 right-0 z-20 mt-1 max-h-72 overflow-y-auto rounded-card border border-border bg-surface p-2 shadow-lg">
                  {results.length === 0 ? (
                    <p className="px-2 py-1 text-sm text-ink-muted">No matching pages.</p>
                  ) : (
                    <ul className="space-y-1">
                      {results.map((entry) => (
                        <li key={entry.slug}>
                          <Link
                            href={`/docs/${entry.slug}`}
                            onClick={() => {
                              setQuery("");
                              setMenuOpen(false);
                            }}
                            className="block rounded-lg px-2 py-1.5 text-sm hover:bg-bg"
                          >
                            <span className="block font-semibold text-ink">{entry.title}</span>
                            <span className="block text-xs text-ink-muted">{entry.section}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <nav aria-label="Documentation navigation" className="space-y-5">
              {nav.sections.map((section) => (
                <div key={section.title}>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
                    {section.title}
                  </p>
                  <ul className="space-y-1">
                    {section.items.map((item) => {
                      const active = item.slug === currentSlug;
                      return (
                        <li key={item.slug}>
                          <Link
                            href={`/docs/${item.slug}`}
                            onClick={() => setMenuOpen(false)}
                            aria-current={active ? "page" : undefined}
                            className={`block rounded-lg px-3 py-2 text-sm font-medium ${
                              active
                                ? "bg-primary text-white"
                                : "text-ink hover:bg-surface"
                            }`}
                          >
                            {item.title}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>
          </div>
        </aside>

        <main className="min-w-0 overflow-hidden rounded-card border border-border bg-surface p-6 sm:p-8 print:overflow-visible print:border-0 print:p-0">
          {children}
          {(prev || next) && (
            <nav
              aria-label="Previous and next pages"
              className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6 print:hidden"
            >
              {prev ? (
                <Link
                  href={`/docs/${prev.slug}`}
                  className="rounded-card border border-border px-4 py-2 text-sm font-semibold text-ink hover:bg-bg"
                >
                  &larr; {prev.title}
                </Link>
              ) : (
                <span />
              )}
              {next ? (
                <Link
                  href={`/docs/${next.slug}`}
                  className="rounded-card border border-border px-4 py-2 text-sm font-semibold text-ink hover:bg-bg"
                >
                  {next.title} &rarr;
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </main>

        <aside className="hidden lg:block print:hidden">
          {headings.length > 0 && (
            <div className="sticky top-20">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
                On this page
              </p>
              <ul className="space-y-1.5 text-sm">
                {headings.map((h) => (
                  <li key={h.id} className={h.depth === 3 ? "pl-3" : ""}>
                    <a
                      href={`#${h.id}`}
                      className="block break-words text-ink-muted hover:text-ink hover:underline"
                    >
                      {h.text}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
