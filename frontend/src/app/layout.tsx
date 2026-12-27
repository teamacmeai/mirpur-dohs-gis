import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

// Force dynamic rendering so Next.js attaches the per-request CSP nonce
// from middleware.ts to all inline hydration scripts.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mirpur DOHS Property Map",
  description: "Mirpur DOHS GIS and Property Information System",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await headers();
  return (
    <html lang="en">
      <body className="min-h-screen bg-bg text-ink antialiased">{children}</body>
    </html>
  );
}
