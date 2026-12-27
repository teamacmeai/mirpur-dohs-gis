import { describe, expect, it } from "vitest";
import { displayValue } from "@/lib/format";

describe("displayValue", () => {
  it("returns em dash for null, undefined, empty, whitespace, and lone hyphen", () => {
    expect(displayValue(null)).toBe("\u2014");
    expect(displayValue(undefined)).toBe("\u2014");
    expect(displayValue("")).toBe("\u2014");
    expect(displayValue("   ")).toBe("\u2014");
    expect(displayValue("-")).toBe("\u2014");
    expect(displayValue(" - ")).toBe("\u2014");
  });

  it("preserves non-empty text verbatim", () => {
    expect(displayValue("0103")).toBe("0103");
    expect(displayValue(" Plot 5 ")).toBe(" Plot 5 ");
    expect(displayValue(42)).toBe("42");
  });
});
