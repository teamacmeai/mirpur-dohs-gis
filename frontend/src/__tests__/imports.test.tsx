import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImportWizard } from "@/components/imports/ImportWizard";
import { ReviewQueue } from "@/components/imports/ReviewQueue";
import {
  BANNED_JARGON,
  attentionRowsSentence,
  changedPlotsSentence,
  friendlyImportError,
  missingPlotsSentence,
  newPlotsSentence,
  samePlotsSentence,
} from "@/lib/importCopy";
import { validateExcelFile } from "@/lib/importsApi";
import { WARNING_CATALOG, getWarningInfo } from "@/lib/warningCatalog";

const BACKEND_WARNING_CODES = [
  "MULTIPLE_SHEETS",
  "HEADER_UNKNOWN",
  "HEADER_MISSING",
  "PLOT_MISSING",
  "PLOT_UNPARSEABLE",
  "PLOT_DUPLICATE",
  "JOINT_FLAG_UNKNOWN",
  "RANGE_NOT_EXPANDED",
  "JOINING_UNPARSEABLE",
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function assertNoJargon(text: string) {
  const lower = text.toLowerCase();
  for (const word of BANNED_JARGON) {
    const pattern = new RegExp(`\\b${word}\\b`, "i");
    expect(lower, `Found banned jargon word "${word}" in rendered text`).not.toMatch(
      pattern
    );
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("validateExcelFile", () => {
  it("gives friendly Excel Save As instructions for .xls and .csv", () => {
    const xls = new File(["abc"], "old-file.xls", { type: "application/vnd.ms-excel" });
    const csv = new File(["a,b"], "plots.csv", { type: "text/csv" });

    expect(validateExcelFile(xls).valid).toBe(false);
    expect(validateExcelFile(xls).error).toContain("File > Save As > Excel Workbook (.xlsx)");
    expect(validateExcelFile(csv).valid).toBe(false);
    expect(validateExcelFile(csv).error).toContain("File > Save As > Excel Workbook (.xlsx)");
  });

  it("rejects empty files and accepts valid .xlsx files", () => {
    const empty = new File([], "empty.xlsx");
    expect(validateExcelFile(empty).valid).toBe(false);

    const ok = new File(["pk"], "sample.xlsx");
    expect(validateExcelFile(ok).valid).toBe(true);
  });
});

describe("import copy helpers", () => {
  it("formats count sentences in plain English", () => {
    expect(newPlotsSentence(3)).toBe("3 new plots");
    expect(newPlotsSentence(1)).toBe("1 new plot");
    expect(changedPlotsSentence(12)).toBe("12 plots have changed details");
    expect(samePlotsSentence(1260)).toBe("1,260 plots are the same");
    expect(attentionRowsSentence(5)).toBe("5 rows need attention");
    expect(missingPlotsSentence(4)).toBe(
      "4 plots are in the system but not in this file. Nothing will be deleted."
    );
  });

  it("maps STALE_PREVIEW to plain words", () => {
    expect(friendlyImportError("STALE_PREVIEW")).toBe(
      "The data changed while you were reviewing. Please choose the file again."
    );
  });
});

describe("warningCatalog", () => {
  it("covers every backend warning code with plain text and whatHappens", () => {
    for (const code of BACKEND_WARNING_CODES) {
      expect(WARNING_CATALOG[code], `Missing catalog entry for ${code}`).toBeDefined();
      const info = getWarningInfo(code);
      expect(info.title.length).toBeGreaterThan(5);
      expect(info.whatHappens.length).toBeGreaterThan(10);
      assertNoJargon(`${info.title} ${info.whatHappens}`);
    }
  });
});

describe("ImportWizard", () => {
  it("reviews changes, shows manual-edit notice, applies with diff_hash, and has no jargon", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url.endsWith("/admin/imports?page=1&page_size=50") && method === "GET") {
        return jsonResponse({
          items: [
            {
              id: 2,
              filename: "latest.xlsx",
              status: "applied",
              created_by: 1,
              created_at: "2026-12-20T10:00:00Z",
              summary: { counts: { added: 1, changed: 2, unchanged: 5, missing: 0 } },
            },
            {
              id: 1,
              filename: "older.xlsx",
              status: "applied",
              created_by: 1,
              created_at: "2026-12-10T10:00:00Z",
              summary: { counts: { added: 1, changed: 0, unchanged: 0, missing: 0 } },
            },
          ],
          total: 2,
          page: 1,
          page_size: 50,
        });
      }

      if (url.endsWith("/admin/imports") && method === "POST") {
        return jsonResponse({ id: 3, filename: "new.xlsx", status: "previewed" }, 201);
      }

      if (url.endsWith("/admin/imports/3") && method === "GET") {
        return jsonResponse({
          id: 3,
          filename: "new.xlsx",
          status: "previewed",
          created_by: 1,
          created_at: "2026-12-28T10:00:00Z",
          identical_to_last_applied: false,
        });
      }

      if (url.includes("/admin/imports/3/warnings")) {
        return jsonResponse({
          items: [
            {
              id: 10,
              batch_id: 3,
              row_number: 4,
              code: "PLOT_MISSING",
              field: "plot",
              message: "Blank plot",
            },
          ],
          total: 1,
          page: 1,
          page_size: 100,
        });
      }

      if (url.includes("/admin/imports/3/diff")) {
        if (url.includes("category=CHANGED")) {
          return jsonResponse({
            items: [
              {
                category: "CHANGED",
                property_id: 11,
                row_number: 2,
                plot: "0101",
                plot_key: "0101",
                name: "Owner A",
                changes: [
                  { field: "phone", before: "01700", after: "01711", overridden: true },
                ],
                overridden_fields: ["phone"],
              },
            ],
            total: 1,
            page: 1,
            page_size: 100,
            diff_hash: "abc123hash",
            counts: { added: 0, changed: 1, unchanged: 5, missing: 2 },
          });
        }
        return jsonResponse({
          items: [],
          total: 0,
          page: 1,
          page_size: 100,
          diff_hash: "abc123hash",
          counts: { added: 0, changed: 1, unchanged: 5, missing: 2 },
        });
      }

      if (url.endsWith("/admin/imports/3/apply") && method === "POST") {
        return jsonResponse({
          id: 3,
          filename: "new.xlsx",
          status: "applied",
          created_by: 1,
          created_at: "2026-12-28T10:00:00Z",
          summary: { counts: { added: 0, changed: 1, unchanged: 5, missing: 2 } },
        });
      }

      return jsonResponse({ items: [], total: 0, page: 1, page_size: 50 });
    });

    const { container } = render(<ImportWizard />);

    // Only the latest applied update gets an Undo button.
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Undo" })).toHaveLength(1));

    // Step 1 jargon check
    assertNoJargon(container.textContent ?? "");

    // Upload a valid file
    const input = screen.getByLabelText("Choose Excel file");
    const file = new File(["pk"], "new.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(screen.getByText("Here is what will change")).toBeTruthy());
    expect(screen.getByText(/1 plot has changed details/)).toBeTruthy();
    expect(screen.getByText(/2 plots are in the system but not in this file/)).toBeTruthy();

    // Expand details to verify manual edit badge
    fireEvent.click(screen.getByRole("button", { name: "Show details" }));
    expect(screen.getByText("Your manual edit stays")).toBeTruthy();

    // Step 2 jargon check
    assertNoJargon(container.textContent ?? "");

    // Confirm apply
    fireEvent.click(screen.getByRole("button", { name: "Apply 1 change" }));
    expect(screen.getByText("Confirm update")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Yes, apply changes" }));

    await waitFor(() => expect(screen.getByText("Update complete")).toBeTruthy());

    const applyCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith("/admin/imports/3/apply") && init?.method === "POST"
    );
    expect(applyCall).toBeDefined();
    expect(JSON.parse(String(applyCall?.[1]?.body))).toEqual({
      confirm_diff_hash: "abc123hash",
      deactivate_missing: false,
    });
  });

  it("asks for confirmation before undoing the latest update", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/admin/imports?page=1&page_size=50")) {
        return jsonResponse({
          items: [
            {
              id: 5,
              filename: "latest.xlsx",
              status: "applied",
              created_by: 1,
              created_at: "2026-12-20T10:00:00Z",
              summary: { counts: { added: 1, changed: 0, unchanged: 0, missing: 0 } },
            },
          ],
          total: 1,
          page: 1,
          page_size: 50,
        });
      }
      return jsonResponse({ id: 5, status: "undone" });
    });

    render(<ImportWizard />);
    const undoBtn = await screen.findByRole("button", { name: "Undo" });
    fireEvent.click(undoBtn);
    expect(screen.getByText("Undo this update?")).toBeTruthy();
  });
});

describe("ReviewQueue", () => {
  it("groups warnings from the latest applied update with no jargon", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/admin/imports?page=1&page_size=50")) {
        return jsonResponse({
          items: [
            {
              id: 7,
              filename: "latest.xlsx",
              status: "applied",
              created_by: 1,
              created_at: "2026-12-20T10:00:00Z",
            },
          ],
          total: 1,
          page: 1,
          page_size: 50,
        });
      }
      if (url.includes("/admin/imports/7/warnings")) {
        return jsonResponse({
          items: [
            {
              id: 1,
              batch_id: 7,
              row_number: 3,
              code: "PLOT_UNPARSEABLE",
              field: "plot",
              message: "Could not read plot number",
              plot_key: null,
            },
          ],
          total: 1,
          page: 1,
          page_size: 200,
        });
      }
      return jsonResponse({ items: [], total: 0, page: 1, page_size: 50 });
    });

    const { container } = render(<ReviewQueue />);
    await waitFor(() =>
      expect(screen.getByText("Plot number could not be read clearly (1)")).toBeTruthy()
    );
    expect(screen.getByRole("link", { name: "Open on map" })).toBeTruthy();
    assertNoJargon(container.textContent ?? "");
  });
});
