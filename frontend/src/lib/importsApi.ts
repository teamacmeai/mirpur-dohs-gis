/**
 * Typed client functions for the admin Excel import endpoints (PH-05 & PH-06).
 * All calls go through apiFetch so cookies and 401 handling apply consistently.
 */

import { apiFetch } from "./api";
import type { PaginatedResponse } from "./types";

export type ImportStatus = "previewed" | "applied" | "undone" | "discarded";

export interface ImportSummaryCounts {
  ADDED?: number;
  CHANGED?: number;
  UNCHANGED?: number;
  MISSING?: number;
  SKIPPED_DELETED?: number;
  added?: number;
  changed?: number;
  unchanged?: number;
  missing?: number;
  skipped_deleted?: number;
  deactivated?: number;
  [key: string]: number | undefined;
}

export interface ImportRecord {
  id: number;
  filename: string;
  status: ImportStatus;
  created_by: number | null;
  created_by_username?: string | null;
  created_at: string;
  applied_at?: string | null;
  undone_at?: string | null;
  identical_to_last_applied?: boolean;
  row_count?: number;
  warning_count?: number;
  warning_counts?: Record<string, number>;
  summary?: {
    counts?: ImportSummaryCounts;
    applied?: ImportSummaryCounts;
    deactivate_missing?: boolean;
  } | null;
}

export interface ImportFieldChange {
  field: string;
  before: string | null;
  after: string | null;
  overridden?: boolean;
}

export interface ImportChangeItem {
  category: "ADDED" | "CHANGED" | "UNCHANGED" | "MISSING" | "SKIPPED_DELETED";
  property_id: number | null;
  row_number: number | null;
  plot?: string | null;
  plot_key: string | null;
  name?: string | null;
  changes:
    | Record<string, { before: string | null; after: string | null }>
    | ImportFieldChange[];
  overridden_fields?: string[];
}

export interface ImportDiffResponse extends PaginatedResponse<ImportChangeItem> {
  diff_hash: string;
  counts: ImportSummaryCounts;
}

export interface ImportWarningItem {
  id: number;
  batch_id: number;
  row_number: number | null;
  code: string;
  field: string | null;
  message: string;
  plot_key?: string | null;
}

export interface FileValidationResult {
  valid: boolean;
  error?: string;
}

const MAX_UPLOAD_MB_CLIENT = 20;

export function validateExcelFile(file: File): FileValidationResult {
  const lower = file.name.toLowerCase();

  if (lower.endsWith(".xls") || lower.endsWith(".csv")) {
    return {
      valid: false,
      error:
        "Open the file in Excel, choose File > Save As > Excel Workbook (.xlsx), then choose it again.",
    };
  }

  if (!lower.endsWith(".xlsx")) {
    return {
      valid: false,
      error:
        "Only Excel workbook files (.xlsx) can be used. Open the file in Excel, choose File > Save As > Excel Workbook (.xlsx), then choose it again.",
    };
  }

  if (file.size === 0) {
    return {
      valid: false,
      error: "This file is empty. Please choose a saved Excel workbook with plot details.",
    };
  }

  if (file.size > MAX_UPLOAD_MB_CLIENT * 1024 * 1024) {
    return {
      valid: false,
      error: `This file is too large (over ${MAX_UPLOAD_MB_CLIENT} MB). Please save a smaller Excel workbook and try again.`,
    };
  }

  return { valid: true };
}

export function uploadImport(file: File): Promise<ImportRecord> {
  const formData = new FormData();
  formData.append("file", file);
  return apiFetch<ImportRecord>("/admin/imports", {
    method: "POST",
    body: formData,
  });
}

export function listImports(
  page = 1,
  pageSize = 50
): Promise<PaginatedResponse<ImportRecord>> {
  return apiFetch<PaginatedResponse<ImportRecord>>(
    `/admin/imports?page=${page}&page_size=${pageSize}`
  );
}

export function getImport(id: number): Promise<ImportRecord> {
  return apiFetch<ImportRecord>(`/admin/imports/${id}`);
}

export function getImportDiff(
  id: number,
  options: { category?: string; page?: number; pageSize?: number } = {}
): Promise<ImportDiffResponse> {
  const params = new URLSearchParams();
  if (options.category) params.set("category", options.category);
  if (options.page) params.set("page", String(options.page));
  if (options.pageSize) params.set("page_size", String(options.pageSize));
  const qs = params.toString();
  return apiFetch<ImportDiffResponse>(`/admin/imports/${id}/diff${qs ? `?${qs}` : ""}`);
}

export function getImportWarnings(
  id: number,
  options: { code?: string; page?: number; pageSize?: number } = {}
): Promise<PaginatedResponse<ImportWarningItem>> {
  const params = new URLSearchParams();
  if (options.code) params.set("code", options.code);
  if (options.page) params.set("page", String(options.page));
  if (options.pageSize) params.set("page_size", String(options.pageSize));
  const qs = params.toString();
  return apiFetch<PaginatedResponse<ImportWarningItem>>(
    `/admin/imports/${id}/warnings${qs ? `?${qs}` : ""}`
  );
}

export function applyImport(
  id: number,
  confirmDiffHash: string,
  deactivateMissing = false
): Promise<ImportRecord> {
  return apiFetch<ImportRecord>(`/admin/imports/${id}/apply`, {
    method: "POST",
    body: {
      confirm_diff_hash: confirmDiffHash,
      deactivate_missing: deactivateMissing,
    },
  });
}

export function discardImport(id: number): Promise<ImportRecord> {
  return apiFetch<ImportRecord>(`/admin/imports/${id}/discard`, {
    method: "POST",
  });
}

export function undoImport(id: number): Promise<ImportRecord> {
  return apiFetch<ImportRecord>(`/admin/imports/${id}/undo`, {
    method: "POST",
  });
}
