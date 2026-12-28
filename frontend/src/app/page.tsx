import Link from "next/link";
import { MapClientLoader } from "@/components/map/MapClientLoader";

/**
 * Plain public map page (contract C3).
 * Must make NO /api data requests, show NO search or layer panel,
 * and embed NO plot, owner, or polygon data in the bundle.
 */
export default function PublicHomePage() {
  return (
    <div className="flex h-screen flex-col">
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-surface px-6">
        <h1 className="text-xl font-bold text-ink">Mirpur DOHS Map</h1>
        <Link
          href="/admin/login"
          className="inline-flex min-h-[48px] items-center rounded-card px-4 text-sm font-semibold text-primary hover:bg-primary-soft focus:outline-none focus:ring-2 focus:ring-primary"
        >
          Admin login
        </Link>
      </header>
      <main className="relative flex-1 min-h-0">
        <MapClientLoader showLayerPanel={false} />
      </main>
    </div>
  );
}
