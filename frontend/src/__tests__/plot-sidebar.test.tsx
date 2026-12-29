import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PlotSidebar } from "@/components/plot/PlotSidebar";
import type { PlotDetail, PlotSummary } from "@/lib/types";

const FIXTURE_DETAIL: PlotDetail = {
  id: 1,
  plot_key: "0430/A",
  plot: "430/A",
  road: "5",
  avenue: "3",
  owners_flat: null,
  land_owner: "Synthetic Owner A, Synthetic Owner B",
  phone: "",
  email: "-",
  floors: "6",
  apartments: null,
  is_joint: true,
  joint_flag: "Yes",
  joining_plots: "430/B",
  joint_members: ["0430/B"],
  status_flags: ["PLOT_DUPLICATE"],
  raw: {},
  overrides: {},
  deleted_at: null,
  source: "excel",
  updated_at: "2026-01-01T10:00:00Z",
  has_geometry: false,
};

const BY_KEY = new Map<string, PlotSummary>([
  [
    "0430/B",
    {
      id: 2,
      plot_key: "0430/B",
      plot: "430/B",
      road: "5",
      avenue: "3",
      land_owner: "Synthetic Neighbor",
      is_joint: true,
      joint_members: ["0430/A"],
    },
  ],
]);

describe("PlotSidebar", () => {
  it("renders all admin fields and shows em dashes for missing values", () => {
    const onSelectPlot = vi.fn();
    render(
      <PlotSidebar
        open
        plot={FIXTURE_DETAIL}
        loading={false}
        error={null}
        byKey={BY_KEY}
        onSelectPlot={onSelectPlot}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole("heading", { name: "Plot Details" })).toBeInTheDocument();
    expect(screen.getByText("Joint")).toBeInTheDocument();
    expect(screen.getAllByText("Synthetic Owner A, Synthetic Owner B").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("PLOT_DUPLICATE").length).toBeGreaterThanOrEqual(1);
    // owners_flat (null), phone (""), email ("-"), apartments (null) -> em dashes
    expect(screen.getAllByText("\u2014").length).toBeGreaterThanOrEqual(4);
  });

  it("closes on Escape and returns focus to trigger element", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = useState(true);
      const triggerRef = useRef<HTMLButtonElement | null>(null);
      return (
        <div>
          <button ref={triggerRef} type="button" onClick={() => setOpen(true)}>
            Open trigger
          </button>
          <PlotSidebar
            open={open}
            plot={FIXTURE_DETAIL}
            loading={false}
            error={null}
            byKey={BY_KEY}
            onSelectPlot={vi.fn()}
            onClose={() => setOpen(false)}
            returnFocusRef={triggerRef}
          />
        </div>
      );
    }

    render(<Harness />);
    expect(screen.getByRole("heading", { name: "Plot Details" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Open trigger" })).toHaveFocus();
  });
});
