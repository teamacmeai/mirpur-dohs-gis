import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/admin/LogoutButton";
import { AdminSessionWatcher } from "@/components/admin/AdminSessionWatcher";
import { AdminNavLinks } from "@/components/admin/AdminNavLinks";
import type { AdminUser } from "@/lib/types";
import logo from "../../../../assets/logo.png";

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
        <header className="border-b-[3px] border-brass bg-navy text-white">
          <div className="flex items-center justify-between gap-4 px-6 py-4">
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={logo.src}
                  alt="Mirpur DOHS logo"
                  className="h-10 w-10 shrink-0 rounded-control object-contain"
                />
                <div>
                  <p className="text-xl font-semibold text-white">Mirpur DOHS Admin</p>
                  <p className="text-sm text-navy-50">Signed in as {user.username}</p>
                </div>
              </div>
              <AdminNavLinks docsEnabled={process.env.DOCS_ENABLED !== "false"} />
            </div>
            <LogoutButton />
          </div>
        </header>
        <main className="w-full">{children}</main>
      </div>
    </AdminSessionWatcher>
  );
}
