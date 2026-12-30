"use client";

import { Chip } from "@/components/ui/Chip";
import { FieldRow } from "@/components/ui/FieldRow";
import { displayValue } from "@/lib/format";
import type { PlotDetail } from "@/lib/types";

export interface PlotDetailsListProps {
  plot: PlotDetail;
  effectiveIsJoint?: boolean;
  effectiveJointMembers?: string[];
}

function formatUpdatedAt(iso: string | null | undefined): string {
  if (!iso) return displayValue(null);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return displayValue(iso);
  return d.toLocaleString();
}

export function PlotDetailsList({
  plot,
  effectiveIsJoint,
  effectiveJointMembers,
}: PlotDetailsListProps) {
  const isDeleted = Boolean(plot.deleted_at);
  const isJoint = effectiveIsJoint ?? plot.is_joint;
  const jointMembers = effectiveJointMembers ?? plot.joint_members;
  const jointStatusText = isJoint
    ? "Yes"
    : displayValue(plot.joint_flag ?? "No");
  const joiningPlotsText =
    jointMembers.length > 0
      ? jointMembers.join(", ")
      : displayValue(plot.joining_plots);

  return (
    <section aria-label="Property details">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
        Property details
      </h3>
      <dl className="mt-2 divide-y divide-border rounded-card border border-border bg-surface px-3">
        <FieldRow label="Plot No." value={displayValue(plot.plot)} />
        <FieldRow label="Road" value={displayValue(plot.road)} />
        <FieldRow label="Avenue" value={displayValue(plot.avenue)} />
        <FieldRow label="Land Owner" value={displayValue(plot.land_owner)} />
        <FieldRow label="Owners Flat" value={displayValue(plot.owners_flat)} />
        <FieldRow label="Phone" value={displayValue(plot.phone)} />
        <FieldRow label="Email" value={displayValue(plot.email)} />
        <FieldRow label="Floors" value={displayValue(plot.floors)} />
        <FieldRow label="Apartments" value={displayValue(plot.apartments)} />
        <FieldRow
          label="Joint Plot?"
          value={jointStatusText}
        />
        <FieldRow
          label="Joining Plots"
          value={joiningPlotsText}
        />
        <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-start sm:justify-between">
          <dt className="text-sm text-ink-muted">Status</dt>
          <dd className="flex flex-wrap gap-1.5 sm:justify-end">
            <Chip tone={isDeleted ? "red" : "green"}>
              {isDeleted ? "Deleted" : "Active"}
            </Chip>
            {plot.status_flags.map((flag) => (
              <Chip key={flag} tone="amber">
                {flag}
              </Chip>
            ))}
          </dd>
        </div>
        <FieldRow label="Source" value={displayValue(plot.source)} />
        <FieldRow
          label="Last updated"
          value={formatUpdatedAt(plot.updated_at)}
        />
      </dl>
    </section>
  );
}
