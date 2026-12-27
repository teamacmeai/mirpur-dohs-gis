const EM_DASH = "\u2014";

/**
 * Display helper for committee fields.
 * Converts null, undefined, empty/whitespace strings, and lone "-" to an em dash.
 */
export function displayValue(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return EM_DASH;
  }
  const text = String(value);
  const trimmed = text.trim();
  if (trimmed === "" || trimmed === "-") {
    return EM_DASH;
  }
  return text;
}
