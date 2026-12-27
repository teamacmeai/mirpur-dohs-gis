import { apiFetch } from "./api";
import type { AdminUser } from "./types";

export const SESSION_COOKIE_NAME = "dohs_session";

export async function login(username: string, password: string): Promise<AdminUser> {
  return apiFetch<AdminUser>("/auth/login", {
    method: "POST",
    body: { username, password },
    skipUnauthorizedHandler: true,
  });
}

export async function logout(): Promise<void> {
  await apiFetch<void>("/auth/logout", {
    method: "POST",
    skipUnauthorizedHandler: true,
  });
}

export async function getCurrentUser(): Promise<AdminUser> {
  return apiFetch<AdminUser>("/auth/me", {
    method: "GET",
    skipUnauthorizedHandler: true,
  });
}
