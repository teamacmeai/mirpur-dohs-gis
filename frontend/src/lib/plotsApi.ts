import { apiFetch } from "./api";
import type {
  PaginatedResponse,
  PlotCreateRequest,
  PlotDetail,
  PlotHistoryItem,
  PlotListStatus,
  PlotPatchRequest,
  PlotRow,
} from "./types";

export interface EditablePlotField {
  /** Key used in overrides / PATCH set & revert payloads */
  key: string;
  /** Corresponding raw_* key in PlotDetail.raw */
  rawKey: string;
  label: string;
  type: "text" | "email" | "tel" | "count" | "textarea";
  maxLength: number;
}

/**
 * Editable property fields matching PH-07 backend rules.
 * Plain-language labels for non-technical committee admins.
 */
export const EDITABLE_PLOT_FIELDS: readonly EditablePlotField[] = [
  { key: "plot", rawKey: "raw_plot", label: "Plot number", type: "text", maxLength: 60 },
  { key: "road", rawKey: "raw_road", label: "Road", type: "text", maxLength: 60 },
  { key: "avenue", rawKey: "raw_avenue", label: "Avenue", type: "text", maxLength: 60 },
  { key: "owners_flat", rawKey: "raw_owners_flat", label: "Owner's flat", type: "text", maxLength: 80 },
  { key: "name", rawKey: "raw_name", label: "Land owner name", type: "text", maxLength: 200 },
  { key: "phone", rawKey: "raw_phone", label: "Phone number", type: "tel", maxLength: 60 },
  { key: "email", rawKey: "raw_email", label: "Email address", type: "email", maxLength: 160 },
  { key: "floors", rawKey: "raw_floors", label: "Floors", type: "count", maxLength: 10 },
  { key: "apartments", rawKey: "raw_apartments", label: "Apartments", type: "count", maxLength: 10 },
  { key: "joint_flag", rawKey: "raw_joint_flag", label: "Joint plot (Yes/No)", type: "text", maxLength: 20 },
  { key: "joining_plots", rawKey: "raw_joining_plots", label: "Joining plots description", type: "textarea", maxLength: 300 },
];

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NON_NEG_INT_RE = /^\d+$/;

export function validatePlotFields(
  values: Record<string, string>,
  reason: string,
  requireReason: boolean
): Record<string, string> {
  const errors: Record<string, string> = {};

  for (const field of EDITABLE_PLOT_FIELDS) {
    const val = (values[field.key] ?? "").trim();
    if (!val) continue;

    if (val.length > field.maxLength) {
      errors[field.key] = `Please keep this under ${field.maxLength} characters.`;
      continue;
    }
    if (field.type === "email" && !SIMPLE_EMAIL_RE.test(val)) {
      errors[field.key] = "Please enter a valid email address.";
    }
    if (field.type === "count" && !NON_NEG_INT_RE.test(val)) {
      errors[field.key] = "Please enter a whole number (0 or more).";
    }
  }

  const trimmedReason = reason.trim();
  if (requireReason && trimmedReason.length === 0) {
    errors.reason = "Please enter a short reason for this change.";
  } else if (trimmedReason.length > 200) {
    errors.reason = "Please keep the reason under 200 characters.";
  }

  return errors;
}

export interface ListPlotsParams {
  q?: string;
  status?: PlotListStatus;
  page?: number;
  pageSize?: number;
}

export function listPlots(
  params: ListPlotsParams = {}
): Promise<PaginatedResponse<PlotRow>> {
  const search = new URLSearchParams();
  if (params.q && params.q.trim() !== "") {
    search.set("q", params.q.trim());
  }
  if (params.status) {
    search.set("status", params.status);
  }
  search.set("page", String(params.page ?? 1));
  search.set("page_size", String(params.pageSize ?? 20));
  return apiFetch<PaginatedResponse<PlotRow>>(`/admin/plots?${search.toString()}`);
}

export function getPlot(id: number): Promise<PlotDetail> {
  return apiFetch<PlotDetail>(`/admin/plots/${id}`);
}

export function getPlotHistory(
  id: number,
  page = 1,
  pageSize = 20
): Promise<PaginatedResponse<PlotHistoryItem>> {
  return apiFetch<PaginatedResponse<PlotHistoryItem>>(
    `/admin/plots/${id}/history?page=${page}&page_size=${pageSize}`
  );
}

export function createPlot(payload: PlotCreateRequest): Promise<PlotDetail> {
  return apiFetch<PlotDetail>("/admin/plots", {
    method: "POST",
    body: payload,
  });
}

export function patchPlot(
  id: number,
  payload: PlotPatchRequest
): Promise<PlotDetail> {
  return apiFetch<PlotDetail>(`/admin/plots/${id}`, {
    method: "PATCH",
    body: payload,
  });
}

export function deletePlot(id: number, reason: string): Promise<PlotDetail> {
  return apiFetch<PlotDetail>(`/admin/plots/${id}`, {
    method: "DELETE",
    body: { reason: reason.trim() },
  });
}

export function restorePlot(id: number, reason: string): Promise<PlotDetail> {
  return apiFetch<PlotDetail>(`/admin/plots/${id}/restore`, {
    method: "POST",
    body: { reason: reason.trim() },
  });
}

/**
 * Resolve the current effective value string for a given editable field key.
 * Handles backend/frontend naming (`name` vs `land_owner`).
 */
export function getCurrentFieldValue(plot: PlotDetail, key: string): string {
  const override = plot.overrides[key];
  if (typeof override === "string") return override;

  if (key === "name") {
    return plot.land_owner ?? "";
  }
  const value = (plot as unknown as Record<string, unknown>)[key];
  return typeof value === "string" ? value : "";
}

/**
 * Resolve the committee (raw Excel) value string for a given editable field.
 */
export function getRawFieldValue(plot: PlotDetail, rawKey: string): string | null {
  const val = plot.raw[rawKey];
  return typeof val === "string" ? val : null;
}

export function formatHistoryFieldLabel(field: string): string {
  if (field === "deleted_at") return "Record status";
  if (field === "plot_key") return "Plot identifier";
  const match = EDITABLE_PLOT_FIELDS.find((f) => f.key === field || f.rawKey === field);
  return match ? match.label : field.replace(/^raw_/, "").replace(/_/g, " ");
}
