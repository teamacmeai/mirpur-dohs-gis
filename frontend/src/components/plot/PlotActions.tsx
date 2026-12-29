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
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
        Quick Actions
      </p>
      <div className="grid grid-cols-3 gap-2">
        <Button
          variant="primary"
          fullWidth
          onClick={onEdit}
          disabled={isDeleted}
          className="px-2 text-sm"
        >
          Edit
        </Button>
        <Button
          variant="amber"
          fullWidth
          onClick={onViewHistory}
          className="px-2 text-sm"
        >
          History
        </Button>
        {isDeleted ? (
          <Button
            variant="secondary"
            fullWidth
            onClick={onDeleteOrRestore}
            className="px-2 text-sm"
          >
            Restore
          </Button>
        ) : (
          <Button
            variant="danger"
            fullWidth
            onClick={onDeleteOrRestore}
            className="px-2 text-sm"
          >
            Delete
          </Button>
        )}
      </div>
    </div>
  );
}
