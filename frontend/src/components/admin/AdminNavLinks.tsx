"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface AdminNavLinksProps {
  docsEnabled: boolean;
}

export function AdminNavLinks({ docsEnabled }: AdminNavLinksProps) {
  const pathname = usePathname();

  const linkClass = (href: string, exact = false) => {
    const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
    return [
      "inline-flex min-h-[48px] items-center rounded-control border border-white/15 border-b-2 px-4 text-base font-semibold transition-colors",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-navy",
      active
        ? "border-b-brass bg-white/20 text-white"
        : "bg-white/10 text-navy-50 hover:bg-white/20 hover:text-white",
    ].join(" ");
  };

  return (
    <nav aria-label="Admin navigation" className="flex flex-wrap items-center gap-2">
      <Link href="/admin" className={linkClass("/admin", true)}>
        Map
      </Link>
      <Link href="/admin/plots" className={linkClass("/admin/plots")}>
        Plots
      </Link>
      <Link href="/admin/review" className={linkClass("/admin/review")}>
        Review
      </Link>
      <Link
        href="/admin/imports"
        className="inline-flex min-h-[48px] items-center rounded-control bg-primary px-5 text-base font-semibold text-white hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-navy"
      >
        Update data from Excel
      </Link>
      {docsEnabled && (
        <Link
          href="/docs"
          className={[
            "inline-flex min-h-[48px] items-center rounded-control border-b-2 bg-amber px-4 text-base font-semibold text-white transition-colors hover:bg-amber-hover",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-navy",
            pathname === "/docs" || pathname.startsWith("/docs/")
              ? "border-b-white"
              : "border-b-transparent",
          ].join(" ")}
        >
          Developer docs
        </Link>
      )}
    </nav>
  );
}
