import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { HistoryRow } from "@/store/datasets";
import { phoneKeysAt } from "@/lib/test-support/phone-keys";
import { HistoryTable } from "./history-table";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));

const row = (versionId: number): HistoryRow => ({
  versionId, datasetKey: "calendar", kind: "calendar", label: `L ${versionId}`, source: "upload",
  summary: { rowCount: 1 }, fileId: null, fileName: null, createdAt: new Date(Date.UTC(2026, 10, 16)), isActive: false,
});
const render = (n: number) => renderToStaticMarkup(createElement(HistoryTable, { rows: Array.from({ length: n }, (_, i) => row(i + 1)), admin: false }));

describe("HistoryTable", () => {
  it("phone cards show type, what, rows, status and the admin's actions under the time", () => {
    expect(phoneKeysAt(render(3), "history-table")).toBe("1,2,4,5,6");
  });
  it("the admin's actions start at the left and wrap in a half-width card field", () => {
    const html = renderToStaticMarkup(createElement(HistoryTable, { rows: [{ ...row(1), fileId: 7, isActive: true }], admin: true }));
    const cls = html.match(/<div class="([^"]*\bjustify-end\b[^"]*)"/)![1].split(" ");
    expect(cls).toEqual(expect.arrayContaining(["max-sm:justify-start", "max-sm:flex-wrap"]));
  });
  it("says it shows only the latest 200 when the list is cut at 200", () => {
    expect(render(200)).toContain("Showing the latest 200 uploads.");
  });
  it("says nothing about a limit when there are fewer rows", () => {
    expect(render(3)).not.toContain("Showing the latest 200 uploads.");
  });
  it("shows Manual edit for a manual version, and the file name for an upload", () => {
    const html = renderToStaticMarkup(createElement(HistoryTable, {
      rows: [{ ...row(1), source: "manual" }, { ...row(2), fileName: "cal.xlsx", fileId: 7 }], admin: false,
    }));
    expect(html.match(/Manual edit/g)).toHaveLength(1);
    expect(html).toContain("cal.xlsx");
  });
});
