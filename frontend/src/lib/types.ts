/**
 * Shared TypeScript types mirroring locked contracts C3, C4, and C6.
 */

export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "RATE_LIMITED"
  | "INVALID_FILE"
  | "STALE_PREVIEW"
  | "OUTDATED_BATCH"
  | "CONFLICT_PLOT_KEY"
  | "INTERNAL_ERROR";

export interface ApiErrorBody {
  error: {
    code: ErrorCode | string;
    message: string;
  };
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface AdminUser {
  id: number;
  username: string;
  role: "admin";
  is_active: boolean;
}

/** C3: PlotSummary (admin list item for the map) */
export interface PlotSummary {
  id: number;
  plot_key: string | null;
  plot: string | null;
  road: string | null;
  avenue: string | null;
  land_owner: string | null;
  is_joint: boolean;
  joint_members: string[];
}

/** C3: PlotDetail (effective values + raw + overrides + metadata) */
export interface PlotDetail {
  id: number;
  plot_key: string | null;
  plot: string | null;
  road: string | null;
  avenue: string | null;
  owners_flat: string | null;
  land_owner: string | null;
  phone: string | null;
  email: string | null;
  floors: string | null;
  apartments: string | null;
  is_joint: boolean;
  joint_flag: string | null;
  joining_plots: string | null;
  joint_members: string[];
  status_flags: string[];
  raw: Record<string, string | null>;
  overrides: Record<string, string | null>;
  deleted_at: string | null;
  source: string;
  updated_at: string;
  has_geometry: boolean;
}

/** C4: GeoJSON polygon feature served at GET /api/v1/admin/map/plots */
export interface PlotFeatureProperties {
  id: number;
  plot_key: string | null;
}

export interface PlotFeature {
  type: "Feature";
  properties: PlotFeatureProperties;
  geometry: {
    type: "Polygon" | "MultiPolygon";
    coordinates: number[][][] | number[][][][];
  };
}

export interface PlotFeatureCollection {
  type: "FeatureCollection";
  features: PlotFeature[];
}

/** PH-07 / PH-10: Paginated plot list row for the admin table */
export interface PlotRow {
  id: number;
  plot_key: string | null;
  plot: string | null;
  name: string | null;
  road: string | null;
  avenue: string | null;
  is_joint: boolean;
  status_flags: string[];
  deleted_at: string | null;
}

/** PH-07 / PH-10: Per-field audit history entry */
export interface PlotHistoryItem {
  id: number;
  property_id: number;
  changed_by: number | null;
  source: string;
  batch_id: number | null;
  field: string;
  old_value: string | null;
  new_value: string | null;
  reason: string | null;
  changed_at: string;
}

export interface PlotCreateRequest {
  plot?: string | null;
  road?: string | null;
  avenue?: string | null;
  owners_flat?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  floors?: string | null;
  apartments?: string | null;
  joint_flag?: string | null;
  joining_plots?: string | null;
  plot_key?: string | null;
  joint_members?: string[] | null;
  reason?: string | null;
}

export interface PlotPatchRequest {
  set: Record<string, string | null>;
  revert: string[];
  reason?: string | null;
}

export interface PlotDeleteRequest {
  reason: string;
}

export type PlotListStatus = "active" | "deleted" | "all";
