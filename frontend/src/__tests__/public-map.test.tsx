import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/components/map/MapClientLoader", () => ({
  MapClientLoader: ({ showLayerPanel }: { showLayerPanel?: boolean }) => (
    <div data-testid="mock-map" data-layer-panel={String(Boolean(showLayerPanel))} />
  ),
}));

import PublicHomePage from "@/app/page";

describe("PublicHomePage (/)", () => {
  it("renders the plain map with Admin login link and makes zero fetch calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(<PublicHomePage />);

    expect(screen.getByText("Mirpur DOHS Map")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Admin login" })).toHaveAttribute(
      "href",
      "/admin/login"
    );
    const map = screen.getByTestId("mock-map");
    expect(map).toBeInTheDocument();
    expect(map).toHaveAttribute("data-layer-panel", "false");
    expect(fetchSpy).not.toHaveBeenCalled();

    fetchSpy.mockRestore();
  });
});
