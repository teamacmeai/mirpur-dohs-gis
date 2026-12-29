import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "dohs_session";

function buildCsp(nonce: string): string {
  // Note: Leaflet and Next.js inline runtime styles require 'unsafe-inline' in style-src.
  // script-src strictly forbids 'unsafe-eval' and uses a per-request nonce.
  const tileOrigin = process.env.NEXT_PUBLIC_TILE_ORIGIN || "https://tile.openstreetmap.org";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${tileOrigin} https://*.tile.openstreetmap.org`,
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    (pathname.startsWith("/admin") && pathname !== "/admin/login") ||
    pathname === "/docs" ||
    pathname.startsWith("/docs/")
  ) {
    const hasCookie = request.cookies.has(SESSION_COOKIE_NAME);
    if (!hasCookie) {
      const loginUrl = new URL("/admin/login", request.url);
      return NextResponse.redirect(loginUrl);
    }
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("Content-Security-Policy", csp);
  if (pathname === "/docs" || pathname.startsWith("/docs/")) {
    response.headers.set("X-Robots-Tag", "noindex");
  }
  return response;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
