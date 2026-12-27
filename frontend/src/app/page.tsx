/**
 * Placeholder public home page.
 * Must make NO API requests and bundle NO plot/owner/polygon data (contract C3).
 * Replaced by the plain basemap in PH-09.
 */
export default function PublicHomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-6 text-center">
      <h1 className="text-3xl font-bold text-ink">Mirpur DOHS Map</h1>
      <p className="mt-3 max-w-md text-base text-ink-muted">
        The plain map will appear here.
      </p>
    </main>
  );
}
