import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/admin/LogoutButton";
import { AdminSessionWatcher } from "@/components/admin/AdminSessionWatcher";
import type { AdminUser } from "@/lib/types";

const SESSION_COOKIE_NAME = "dohs_session";

async function fetchServerSession(): Promise<AdminUser | null> {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME);
  if (!sessionCookie) {
    return null;
  }

  const backendUrl =
    process.env.BACKEND_INTERNAL_URL || "http://backend:8000";

  try {
    const res = await fetch(`${backendUrl}/api/v1/auth/me`, {
      method: "GET",
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${sessionCookie.value}`,
      },
      cache: "no-store",
    });
    if (!res.ok) {
      return null;
    }
    return (await res.json()) as AdminUser;
  } catch {
    return null;
  }
}

export default async function ProtectedAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await fetchServerSession();
  if (!user) {
    redirect("/admin/login?expired=1");
  }

  return (
    <AdminSessionWatcher>
      <div className="min-h-screen bg-bg">
        <header className="border-b border-border bg-surface">
          <div className="flex items-center justify-between gap-4 px-6 py-4">
            <div className="flex items-center gap-6">
              <div>
                <p className="text-xl font-bold text-ink">Mirpur DOHS Admin</p>
                <p className="text-sm text-ink-muted">Signed in as {user.username}</p>
              </div>
              <nav aria-label="Admin navigation" className="flex flex-wrap items-center gap-2">
                <Link
                  href="/admin"
                  className="inline-flex min-h-[48px] items-center rounded-card px-4 text-base font-semibold text-ink hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  Map
                </Link>
                <Link
                  href="/admin/plots"
                  className="inline-flex min-h-[48px] items-center rounded-card px-4 text-base font-semibold text-ink hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  Plots
                </Link>
                <Link
                  href="/admin/review"
                  className="inline-flex min-h-[48px] items-center rounded-card px-4 text-base font-semibold text-ink hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  Review
                </Link>
                <Link
                  href="/admin/imports"
                  className="inline-flex min-h-[48px] items-center rounded-card bg-primary px-5 text-base font-semibold text-white hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  Update data from Excel
                </Link>
                {process.env.DOCS_ENABLED !== "false" && (
                  <Link
                    href="/docs"
                    className="inline-flex min-h-[48px] items-center rounded-card px-4 text-base font-semibold text-ink-muted hover:bg-bg hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    Developer docs
                  </Link>
                )}
              </nav>
            </div>
            <LogoutButton />
          </div>
        </header>
        <main className="w-full">{children}</main>
      </div>
    </AdminSessionWatcher>
  );
}
