"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { login } from "@/lib/session";
import { Button } from "@/components/ui/Button";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const expired = searchParams.get("expired") === "1";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      router.replace("/admin");
      router.refresh();
    } catch {
      setError("Could not sign in. Please check your username and password.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-bg p-6">
      <div className="w-full max-w-md rounded-card border border-border bg-surface p-8 shadow-card">
        <h1 className="text-2xl font-bold text-ink">Committee Sign In</h1>
        <p className="mt-2 text-base text-ink-muted">
          Enter your admin username and password to continue.
        </p>

        {expired && !error ? (
          <div
            role="status"
            className="mt-4 rounded-card border border-amber/30 bg-amber-soft px-4 py-3 text-base text-ink"
          >
            Your session expired. Please sign in again.
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="mt-4 rounded-card border border-danger/30 bg-danger-soft px-4 py-3 text-base text-danger-hover"
          >
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="username"
              className="block text-base font-medium text-ink"
            >
              Username
            </label>
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              required
              disabled={submitting}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1.5 block min-h-[48px] w-full rounded-card border border-border bg-surface px-4 text-base text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-base font-medium text-ink"
            >
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              disabled={submitting}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 block min-h-[48px] w-full rounded-card border border-border bg-surface px-4 text-base text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          <Button type="submit" fullWidth disabled={submitting}>
            {submitting ? "Signing in..." : "Sign in"}
          </Button>
        </form>
      </div>
    </main>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-bg" />}>
      <LoginForm />
    </Suspense>
  );
}
