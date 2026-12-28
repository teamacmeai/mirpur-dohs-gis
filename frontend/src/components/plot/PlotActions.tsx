"use client";

import { Button } from "@/components/ui/Button";

export interface PlotActionsProps {
  isDeleted: boolean;
  onEdit: () => void;
  onViewHistory: () => void;
  onDeleteOrRestore: () => void;
}

/**
 * Quick Actions for the PlotSidebar `actions` slot.
 * No floor/resident features are included (out of scope).
 */
export function PlotActions({
  isDeleted,
  onEdit,
  onViewHistory,
  onDeleteOrRestore,
}: PlotActionsProps) {
  return (
    <div className="space-y-2" aria-label="Quick actions">
      <p className="text-sm font-semibold text-ink-muted">Quick Actions</p>
      <div className="grid grid-cols-1 gap-2">
        <Button
          variant="primary"
          fullWidth
          onClick={onEdit}
          disabled={isDeleted}
        >
          Edit Property
        </Button>
        <Button variant="amber" fullWidth onClick={onViewHistory}>
          View History
        </Button>
        {isDeleted ? (
          <Button variant="secondary" fullWidth onClick={onDeleteOrRestore}>
            Restore Property
          </Button>
        ) : (
          <Button variant="danger" fullWidth onClick={onDeleteOrRestore}>
            Delete Property
          </Button>
        )}
      </div>
    </div>
  );
}
