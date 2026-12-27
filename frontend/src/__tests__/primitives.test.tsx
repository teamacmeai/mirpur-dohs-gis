import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FieldRow } from "@/components/ui/FieldRow";
import { Sheet } from "@/components/ui/Sheet";
import { Skeleton } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";
import { StatCard } from "@/components/ui/StatCard";

describe("UI primitives", () => {
  it("renders static primitives and formats missing FieldRow values", () => {
    render(
      <div>
        <Chip tone="green">Active</Chip>
        <StatCard label="Plots" value={12} hint="Total" />
        <dl>
          <FieldRow label="Phone" value="" />
        </dl>
        <Skeleton className="h-4 w-20" />
        <EmptyState title="No items" description="Nothing yet." />
        <ErrorState message="Failed to load" />
        <Spinner label="Loading data" />
      </div>
    );

    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("\u2014")).toBeInTheDocument();
    expect(screen.getByText("No items")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Failed to load");
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("closes Sheet on Escape key", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Sheet open onClose={onClose} title="Plot details">
        <p>Body text</p>
      </Sheet>
    );

    expect(screen.getByRole("dialog", { name: "Plot details" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes Dialog on Escape key and supports keyboard activation on Button", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onClick = vi.fn();
    render(
      <Dialog
        open
        onClose={onClose}
        title="Confirm"
        footer={<Button onClick={onClick}>OK</Button>}
      >
        <p>Proceed?</p>
      </Dialog>
    );

    const okButton = screen.getByRole("button", { name: "OK" });
    okButton.focus();
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledTimes(1);

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
