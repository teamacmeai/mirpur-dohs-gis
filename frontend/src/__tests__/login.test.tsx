import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AdminLoginPage from "@/app/admin/login/page";

const replaceMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, refresh: refreshMock }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("AdminLoginPage", () => {
  beforeEach(() => {
    replaceMock.mockReset();
    refreshMock.mockReset();
    vi.restoreAllMocks();
  });

  it("submits credentials and redirects to /admin on success", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({ id: 1, username: "admin", role: "admin", is_active: true }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(<AdminLoginPage />);
    await user.type(screen.getByLabelText("Username"), "admin");
    await user.type(screen.getByLabelText("Password"), "correct-password-123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(replaceMock).toHaveBeenCalledWith("/admin");
    expect(refreshMock).toHaveBeenCalled();
  });

  it("shows generic error text on failed login", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: "UNAUTHENTICATED", message: "Invalid credentials" },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    );

    render(<AdminLoginPage />);
    await user.type(screen.getByLabelText("Username"), "admin");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not sign in. Please check your username and password."
    );
    expect(replaceMock).not.toHaveBeenCalled();
  });
});
