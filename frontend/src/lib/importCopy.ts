/**
 * Plain-language copy helpers for the guided Excel update screens.
 * Never use technical terms: batch, diff, hash, override, identity, plot_key.
 */

export const BANNED_JARGON = [
  "batch",
  "diff",
  "hash",
  "override",
  "identity",
  "plot_key",
] as const;

export function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}

export function formatCount(count: number): string {
  return count.toLocaleString("en-US");
}

export function newPlotsSentence(count: number): string {
  return `${formatCount(count)} ${pluralize(count, "new plot", "new plots")}`;
}

export function changedPlotsSentence(count: number): string {
  if (count === 1) return "1 plot has changed details";
  return `${formatCount(count)} plots have changed details`;
}

export function samePlotsSentence(count: number): string {
  if (count === 1) return "1 plot is the same";
  return `${formatCount(count)} plots are the same`;
}

export function attentionRowsSentence(count: number): string {
  if (count === 1) return "1 row needs attention";
  return `${formatCount(count)} rows need attention`;
}

export function missingPlotsSentence(count: number): string {
  if (count === 1) {
    return "1 plot is in the system but not in this file. Nothing will be deleted.";
  }
  return `${formatCount(count)} plots are in the system but not in this file. Nothing will be deleted.`;
}

export function statusLabel(status: string): string {
  switch (status) {
    case "applied":
      return "Applied";
    case "undone":
      return "Undone";
    case "discarded":
      return "Cancelled";
    case "previewed":
      return "Not yet applied";
    default:
      return "Unknown";
  }
}

export function friendlyImportError(code: string, fallbackMessage?: string): string {
  switch (code) {
    case "STALE_PREVIEW":
      return "The data changed while you were reviewing. Please choose the file again.";
    case "OUTDATED_BATCH":
      return "This update can no longer be changed because a newer update has already happened.";
    case "INVALID_FILE":
      return "This file could not be read as a valid Excel workbook (.xlsx). Open the file in Excel, choose File > Save As > Excel Workbook (.xlsx), then choose it again.";
    case "UNAUTHENTICATED":
      return "Your session has ended. Please sign in again.";
    default:
      return (
        fallbackMessage && fallbackMessage.trim() !== ""
          ? fallbackMessage
          : "Something went wrong. Please check your connection and try again."
      );
  }
}

export function fieldLabel(field: string): string {
  switch (field) {
    case "plot":
    case "raw_plot":
      return "Plot";
    case "road":
    case "raw_road":
      return "Road";
    case "avenue":
    case "raw_avenue":
      return "Avenue";
    case "owners_flat":
    case "raw_owners_flat":
      return "Owner's Flat";
    case "name":
    case "raw_name":
      return "Land Owner";
    case "phone":
    case "raw_phone":
      return "Phone";
    case "email":
    case "raw_email":
      return "Email";
    case "floors":
    case "raw_floors":
      return "Floors";
    case "apartments":
    case "raw_apartments":
      return "Apartments";
    case "joint_flag":
    case "raw_joint_flag":
    case "joint_plot":
      return "Joint Plot";
    case "joining_plots":
    case "raw_joining_plots":
      return "Joining Plots";
    default:
      return field;
  }
}
