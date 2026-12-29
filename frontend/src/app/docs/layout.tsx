import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { isDocsEnabled } from "@/lib/docs";
import type { AdminUser } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mirpur DOHS Developer Docs",
  robots: { index: false, follow: false },
};

const SESSION_COOKIE_NAME = "dohs_session";

async function fetchServerSession(): Promise<AdminUser | null> {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME);
  if (!sessionCookie) {
    return null;
  }

  const backendUrl = process.env.BACKEND_INTERNAL_URL || "http://backend:8000";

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

export default async function DocsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isDocsEnabled()) {
    notFound();
  }

  const user = await fetchServerSession();
  if (!user) {
    redirect("/admin/login?expired=1");
  }

  return <>{children}</>;
}
