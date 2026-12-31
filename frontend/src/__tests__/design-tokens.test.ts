import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC_DIR = path.resolve(__dirname, "..");
const TOKENS_FILE = path.join(SRC_DIR, "app", "globals.css");
const HEX_COLOR_RE = /#[0-9a-fA-F]{3,8}\b/g;

function walk(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      results.push(...walk(full));
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe("design tokens guardrail", () => {
  it("contains no hard-coded hex colours outside globals.css", () => {
    const offenders: string[] = [];
    for (const file of walk(SRC_DIR)) {
      if (path.resolve(file) === path.resolve(TOKENS_FILE)) continue;
      const content = fs.readFileSync(file, "utf8");
      const matches = content.match(HEX_COLOR_RE);
      if (matches && matches.length > 0) {
        const rel = path.relative(SRC_DIR, file);
        offenders.push(`${rel}: ${matches.join(", ")}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
