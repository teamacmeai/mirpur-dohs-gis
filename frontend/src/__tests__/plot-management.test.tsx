import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PlotActions } from "@/components/plot/PlotActions";
import { EditPlotDrawer } from "@/components/plot/EditPlotDrawer";
import { HistoryDrawer } from "@/components/plot/HistoryDrawer";
import { DeleteRestoreDialog } from "@/components/plot/DeleteRestoreDialog";
import { AddPlotDialog } from "@/components/plot/AddPlotDialog";
import { ApiError } from "@/lib/api";
import type { PlotDetail, PlotHistoryItem } from "@/lib/types";

const mockPatchPlot = vi.fn();
const mockGetPlotHistory = vi.fn();
const mockDeletePlot = vi.fn();
const mockRestorePlot = vi.fn();
const mockCreatePlot = vi.fn();

vi.mock("@/lib/plotsApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/plotsApi")>();
  return {
    ...actual,
    patchPlot: (...args: unknown[]) => mockPatchPlot(...args),
    getPlotHistory: (...args: unknown[]) => mockGetPlotHistory(...args),
    deletePlot: (...args: unknown[]) => mockDeletePlot(...args),
    restorePlot: (...args: unknown[]) => mockRestorePlot(...args),
    createPlot: (...args: unknown[]) => mockCreatePlot(...args),
  };
});

const SAMPLE_PLOT: PlotDetail = {
  id: 42,
  plot_key: "12-1-2",
  plot: "12",
  road: "1",
  avenue: "2",
  owners_flat: "12-0001",
  land_owner: "Updated Owner",
  phone: "01700000000",
  email: "owner@example.com",
  floors: "6",
  apartments: "12",
  is_joint: false,
  joint_flag: "No",
  joining_plots: null,
  joint_members: [],
  status_flags: [],
  raw: {
    raw_plot: "12",
    raw_road: "1",
    raw_avenue: "2",
    raw_owners_flat: "12-0001",
    raw_name: "Original Owner",
    raw_phone: "01700000000",
    raw_email: "owner@example.com",
    raw_floors: "6",
    raw_apartments: "12",
    raw_joint_flag: "No",
    raw_joining_plots: null,
  },
  overrides: {
    name: "Updated Owner",
  },
  deleted_at: null,
  source: "import",
  updated_at: "2026-12-01T10:00:00Z",
  has_geometry: false,
};

describe("PlotActions", () => {
  it("renders Edit, View History, Delete and no floor action", () => {
    render(
      <PlotActions
        isDeleted={false}
        onEdit={vi.fn()}
        onViewHistory={vi.fn()}
        onDeleteOrRestore={vi.fn()}
      />
    );
    expect(screen.getByRole("button", { name: "Edit Property" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "View History" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete Property" })).toBeTruthy();
    expect(screen.queryByText(/floor/i)).toBeNull();
  });

  it("shows Restore Property and disables Edit when deleted", () => {
    render(
      <PlotActions
        isDeleted={true}
        onEdit={vi.fn()}
        onViewHistory={vi.fn()}
        onDeleteOrRestore={vi.fn()}
      />
    );
    expect(
      (screen.getByRole("button", { name: "Edit Property" }) as HTMLButtonElement).disabled
    ).toBe(true);
    expect(screen.getByRole("button", { name: "Restore Property" })).toBeTruthy();
  });
});

describe("EditPlotDrawer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows committee value and sends edit + revert payloads", async () => {
    mockPatchPlot.mockResolvedValue(SAMPLE_PLOT);
    const onSaved = vi.fn();
    const onClose = vi.fn();

    render(
      <EditPlotDrawer
        open={true}
        plot={SAMPLE_PLOT}
        onClose={onClose}
        onSaved={onSaved}
      />
    );

    expect(screen.getByText("Original Owner")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Revert to committee value" }));
    fireEvent.change(screen.getByLabelText("Phone number"), {
      target: { value: "01811111111" },
    });
    fireEvent.change(screen.getByLabelText("Reason for change (optional)"), {
      target: { value: "Owner update" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(mockPatchPlot).toHaveBeenCalledWith(42, {
        set: { phone: "01811111111" },
        revert: ["name"],
        reason: "Owner update",
      });
    });
    expect(onSaved).toHaveBeenCalledWith(SAMPLE_PLOT);
    expect(onClose).toHaveBeenCalled();
  });

  it("shows inline validation error for invalid email and count", async () => {
    render(
      <EditPlotDrawer
        open={true}
        plot={SAMPLE_PLOT}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "not-an-email" },
    });
    fireEvent.change(screen.getByLabelText("Floors"), {
      target: { value: "-2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Please enter a valid email address.")).toBeTruthy();
    expect(screen.getByText("Please enter a whole number (0 or more).")).toBeTruthy();
    expect(mockPatchPlot).not.toHaveBeenCalled();
  });

  it("shows plain-language message on 409 CONFLICT_PLOT_KEY", async () => {
    mockPatchPlot.mockRejectedValue(
      new ApiError(409, "CONFLICT_PLOT_KEY", "Plot key conflict")
    );

    render(
      <EditPlotDrawer
        open={true}
        plot={SAMPLE_PLOT}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText("Plot number"), {
      target: { value: "99" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(
      await screen.findByText(
        "Another active plot already uses this plot number. Please check and try again."
      )
    ).toBeTruthy();
  });
});

describe("HistoryDrawer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders paginated history entries", async () => {
    const items: PlotHistoryItem[] = [
      {
        id: 1,
        property_id: 42,
        changed_by: 7,
        source: "admin",
        batch_id: null,
        field: "phone",
        old_value: "01700000000",
        new_value: "01811111111",
        reason: "Updated per phone call",
        changed_at: "2026-12-01T10:00:00Z",
      },
    ];
    mockGetPlotHistory.mockResolvedValue({
      items,
      total: 1,
      page: 1,
      page_size: 20,
    });

    render(
      <HistoryDrawer open={true} plotId={42} plotLabel="12" onClose={vi.fn()} />
    );

    expect(await screen.findByText("Admin change")).toBeTruthy();
    expect(screen.getByText("Phone number")).toBeTruthy();
    expect(screen.getByText("01700000000")).toBeTruthy();
    expect(screen.getByText("01811111111")).toBeTruthy();
    expect(screen.getByText("Reason: Updated per phone call")).toBeTruthy();
  });
});

describe("DeleteRestoreDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requires a reason before deleting", async () => {
    render(
      <DeleteRestoreDialog
        open={true}
        mode="delete"
        plotId={42}
        plotLabel="12"
        onClose={vi.fn()}
        onDone={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    expect(
      await screen.findByText("Please enter a short reason before continuing.")
    ).toBeTruthy();
    expect(mockDeletePlot).not.toHaveBeenCalled();
  });

  it("restores a deleted plot with a reason", async () => {
    mockRestorePlot.mockResolvedValue(SAMPLE_PLOT);
    const onDone = vi.fn();

    render(
      <DeleteRestoreDialog
        open={true}
        mode="restore"
        plotId={42}
        plotLabel="12"
        onClose={vi.fn()}
        onDone={onDone}
      />
    );

    fireEvent.change(screen.getByLabelText("Reason (required)"), {
      target: { value: "Restored by mistake check" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm restore" }));

    await waitFor(() => {
      expect(mockRestorePlot).toHaveBeenCalledWith(42, "Restored by mistake check");
    });
    expect(onDone).toHaveBeenCalledWith(SAMPLE_PLOT);
  });
});

describe("AddPlotDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a manual plot and notifies caller", async () => {
    mockCreatePlot.mockResolvedValue(SAMPLE_PLOT);
    const onCreated = vi.fn();

    render(
      <AddPlotDialog open={true} onClose={vi.fn()} onCreated={onCreated} />
    );

    fireEvent.change(screen.getByLabelText("Plot number"), {
      target: { value: "55" },
    });
    fireEvent.change(screen.getByLabelText("Land owner name"), {
      target: { value: "Test Owner" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add plot" }));

    await waitFor(() => {
      expect(mockCreatePlot).toHaveBeenCalledWith({
        plot: "55",
        name: "Test Owner",
      });
    });
    expect(onCreated).toHaveBeenCalledWith(SAMPLE_PLOT);
  });
});
