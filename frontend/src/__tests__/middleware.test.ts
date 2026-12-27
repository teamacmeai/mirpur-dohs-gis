import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

describe("middleware", () => {
  it("redirects /admin to /admin/login when session cookie is missing", () => {
    const req = new NextRequest("http://localhost:3000/admin");
    const res = middleware(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/admin/login");
  });

  it("allows /admin/login without cookie and sets nonce CSP without unsafe-eval", () => {
    const req = new NextRequest("http://localhost:3000/admin/login");
    const res = middleware(req);
    expect(res.status).toBe(200);
    const csp = res.headers.get("Content-Security-Policy") || "";
    expect(csp).toContain("nonce-");
    expect(csp).not.toContain("unsafe-eval");
  });
});
