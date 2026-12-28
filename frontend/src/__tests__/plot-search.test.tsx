import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PlotSearch } from "@/components/search/PlotSearch";
import type { PlotSummary } from "@/lib/types";

const SYNTHETIC_SUMMARIES: PlotSummary[] = [
  {
    id: 1,
    plot_key: "0101",
    plot: "101",
    road: "2",
    avenue: "1",
    land_owner: "Synthetic Owner Alpha",
    is_joint: false,
    joint_members: [],
  },
  {
    id: 2,
    plot_key: "0430/A",
    plot: "430/A",
    road: "5",
    avenue: "3",
    land_owner: "José Synthetic",
    is_joint: true,
    joint_members: ["0430/B"],
  },
  ...Array.from({ length: 25 }, (_, i) => ({
    id: 100 + i,
    plot_key: String(200 + i).padStart(4, "0"),
    plot: String(200 + i),
    road: "9",
    avenue: "4",
    land_owner: `Batch Owner ${i}`,
    is_joint: false,
    joint_members: [],
  })),
];

describe("PlotSearch", () => {
  it("filters case/accent-insensitively and caps results at 20", async () => {
    const user = userEvent.setup();
    render(<PlotSearch summaries={SYNTHETIC_SUMMARIES} onSelect={vi.fn()} />);

    const input = screen.getByRole("combobox");
    await user.type(input, "Batch Owner");
    expect(screen.getAllByRole("option")).toHaveLength(20);

    await user.clear(input);
    await user.type(input, "jose");
    expect(screen.getByRole("option")).toHaveTextContent("430/A");
  });

  it("supports keyboard navigation and calls onSelect on Enter", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<PlotSearch summaries={SYNTHETIC_SUMMARIES} onSelect={onSelect} />);

    const input = screen.getByRole("combobox");
    await user.type(input, "101");
    await user.keyboard("{ArrowDown}{Enter}");

    expect(onSelect).toHaveBeenCalledWith(1);
  });
});
