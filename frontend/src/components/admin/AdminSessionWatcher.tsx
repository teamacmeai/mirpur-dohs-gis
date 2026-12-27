"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { setUnauthorizedHandler } from "@/lib/api";

/**
 * Registers the global client-side 401 handler so expired sessions
 * redirect to /admin/login with a plain-language notice.
 */
export function AdminSessionWatcher({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  useEffect(() => {
    setUnauthorizedHandler(() => {
      router.replace("/admin/login?expired=1");
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [router]);

  return <>{children}</>;
}
