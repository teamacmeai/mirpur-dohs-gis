import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SelectionProvider, useSelection } from "@/lib/selection";
import type { PlotSummary } from "@/lib/types";

const ITEM: PlotSummary = {
  id: 7,
  plot_key: "0430/A",
  plot: "430/A",
  road: "5",
  avenue: "3",
  land_owner: "Synthetic Owner",
  is_joint: false,
  joint_members: [],
};

const BY_ID = new Map<number, PlotSummary>([[7, ITEM]]);
const BY_KEY = new Map<string, PlotSummary>([["0430/A", ITEM]]);

function Consumer() {
  const { selectedId, selectPlot, notFoundPlotParam } = useSelection();
  return (
    <div>
      <span data-testid="selected">{selectedId ?? "none"}</span>
      <span data-testid="not-found">{notFoundPlotParam ?? "none"}</span>
      <button type="button" onClick={() => selectPlot(7)}>
        Select 7
      </button>
      <button type="button" onClick={() => selectPlot(null)}>
        Clear
      </button>
    </div>
  );
}

describe("SelectionProvider URL sync", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/admin");
  });

  it("writes plot_key to URL on select and clears on null", async () => {
    const user = userEvent.setup();
    render(
      <SelectionProvider byId={BY_ID} byKey={BY_KEY} summariesReady>
        <Consumer />
      </SelectionProvider>
    );

    await user.click(screen.getByRole("button", { name: "Select 7" }));
    expect(screen.getByTestId("selected")).toHaveTextContent("7");
    expect(window.location.search).toContain("plot=0430%2FA");

    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByTestId("selected")).toHaveTextContent("none");
    expect(window.location.search).toBe("");
  });

  it("reads unknown plot query param as notFoundPlotParam", () => {
    window.history.replaceState(null, "", "/admin?plot=9999");
    render(
      <SelectionProvider byId={BY_ID} byKey={BY_KEY} summariesReady>
        <Consumer />
      </SelectionProvider>
    );
    expect(screen.getByTestId("selected")).toHaveTextContent("none");
    expect(screen.getByTestId("not-found")).toHaveTextContent("9999");
  });
});
