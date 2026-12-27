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
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
            <div>
              <p className="text-xl font-bold text-ink">Mirpur DOHS Admin</p>
              <p className="text-sm text-ink-muted">Signed in as {user.username}</p>
            </div>
            <LogoutButton />
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
      </div>
    </AdminSessionWatcher>
  );
}
