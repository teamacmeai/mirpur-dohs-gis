/**
 * Plain-English catalog for every backend Excel import warning code (C1, C2, PH-03).
 * Never expose internal codes or technical jargon in user-facing text.
 */

export interface WarningInfo {
  title: string;
  whatHappens: string;
}

export const WARNING_CATALOG: Record<string, WarningInfo> = {
  MULTIPLE_SHEETS: {
    title: "The file has more than one sheet",
    whatHappens:
      "Only the first visible sheet was read. Other sheets were ignored.",
  },
  HEADER_UNKNOWN: {
    title: "An extra column was found",
    whatHappens:
      "That extra column was ignored. All known columns were still read.",
  },
  HEADER_MISSING: {
    title: "An optional column is missing",
    whatHappens:
      "The file was still accepted, and that column was left blank.",
  },
  PLOT_MISSING: {
    title: "Plot number is blank",
    whatHappens:
      "Saved, but it cannot be placed on the map until it has a plot number.",
  },
  PLOT_UNPARSEABLE: {
    title: "Plot number could not be read clearly",
    whatHappens:
      "Saved, but it cannot be placed on the map until the plot number is corrected.",
  },
  PLOT_DUPLICATE: {
    title: "Same plot number appears more than once",
    whatHappens:
      "Both rows were saved, but only the first one is linked to that plot number on the map.",
  },
  JOINT_FLAG_UNKNOWN: {
    title: "Joint plot answer was not recognised",
    whatHappens:
      "Saved as written, and treated as a single plot until you confirm it.",
  },
  RANGE_NOT_EXPANDED: {
    title: "A range of plot numbers was found",
    whatHappens:
      "Saved as written. The range was not automatically split into separate plots.",
  },
  JOINING_UNPARSEABLE: {
    title: "Joining plots text could not be read clearly",
    whatHappens:
      "Saved as written, but the linked plots could not be matched automatically.",
  },
};

export const FALLBACK_WARNING: WarningInfo = {
  title: "This row needs a quick look",
  whatHappens:
    "The row was saved as written, but please check its details after updating.",
};

export function getWarningInfo(code: string): WarningInfo {
  return WARNING_CATALOG[code] ?? FALLBACK_WARNING;
}
