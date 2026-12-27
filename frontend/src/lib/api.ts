import type { ApiErrorBody } from "./types";

export const API_BASE = "/api/v1";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

type UnauthorizedHandler = () => void;

let onUnauthorized: UnauthorizedHandler | null = null;

/**
 * Register a client-side handler invoked when any API call returns 401.
 * Used to redirect to /admin/login with a "session expired" notice.
 */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  onUnauthorized = handler;
}

function defaultMessageForStatus(status: number): string {
  if (status === 401) return "Your session has ended. Please sign in again.";
  if (status === 403) return "You do not have permission to do that.";
  if (status === 404) return "The requested item could not be found.";
  if (status === 429) return "Too many attempts. Please wait a moment and try again.";
  if (status >= 500) return "Something went wrong on the server. Please try again.";
  return "The request could not be completed.";
}

function parseErrorBody(body: unknown, status: number): { code: string; message: string } {
  if (body && typeof body === "object" && "error" in body) {
    const err = (body as ApiErrorBody).error;
    if (err && typeof err === "object") {
      const code = typeof err.code === "string" ? err.code : "ERROR";
      const message =
        typeof err.message === "string" && err.message.trim() !== ""
          ? err.message
          : defaultMessageForStatus(status);
      return { code, message };
    }
  }
  return {
    code: status === 401 ? "UNAUTHENTICATED" : "ERROR",
    message: defaultMessageForStatus(status),
  };
}

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  skipUnauthorizedHandler?: boolean;
}

export async function apiFetch<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { body, headers, skipUnauthorizedHandler = false, ...rest } = options;

  const finalHeaders = new Headers(headers);
  let serializedBody: BodyInit | undefined;

  if (body instanceof FormData) {
    serializedBody = body;
  } else if (body !== undefined) {
    if (!finalHeaders.has("Content-Type")) {
      finalHeaders.set("Content-Type", "application/json");
    }
    serializedBody = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: finalHeaders,
    body: serializedBody,
    credentials: "same-origin",
    cache: "no-store",
  });

  if (!response.ok) {
    let parsed: unknown = null;
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
    const { code, message } = parseErrorBody(parsed, response.status);
    if (response.status === 401 && !skipUnauthorizedHandler && onUnauthorized) {
      onUnauthorized();
    }
    throw new ApiError(response.status, code, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
