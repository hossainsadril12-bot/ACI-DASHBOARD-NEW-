import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { HistoryRow } from "@/store/datasets";
import { phoneKeysAt } from "@/lib/test-support/phone-keys";
import { HistoryTable } from "./history-table";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("./actions", () => ({ restoreVersionAction: vi.fn() }));

const row = (versionId: number): HistoryRow => ({
  versionId, datasetKey: "calendar", kind: "calendar", label: `L ${versionId}`, source: "upload",
  summary: { rowCount: 1 }, fileId: null, fileName: null, createdAt: new Date(Date.UTC(2026, 10, 16)), isActive: false,
});
const NONE = { restore: false, download: false };
const render = (n: number) => renderToStaticMarkup(createElement(HistoryTable, { rows: Array.from({ length: n }, (_, i) => row(i + 1)), ...NONE }));
const withFile = (rights: { restore: boolean; download: boolean }) =>
  renderToStaticMarkup(createElement(HistoryTable, { rows: [{ ...row(1), fileId: 7, fileName: "cal.xlsx" }], ...rights }));

describe("HistoryTable", () => {
  it("an empty history says no uploads yet for someone who sees every business", () => {
    const html = render(0);
    expect(html).toContain("No uploads yet");
    expect(html).not.toContain("more than your businesses");
  });
  it("a person limited to some businesses is told that whole-company files are not listed, not that nothing was uploaded", () => {
    const empty = renderToStaticMarkup(createElement(HistoryTable, { rows: [], ...NONE, limited: true }));
    expect(empty).not.toContain("No uploads yet");
    expect(empty).toContain("Nothing for your businesses yet");
    expect(empty).toContain("Files that cover more than your businesses are not listed here.");
    const some = renderToStaticMarkup(createElement(HistoryTable, { rows: [row(1)], ...NONE, limited: true }));
    expect(some).toContain("Files that cover more than your businesses are not listed here.");
    expect(render(1)).not.toContain("more than your businesses");
  });
  it("phone cards show type, what, rows, status and the actions under the time", () => {
    expect(phoneKeysAt(render(3), "history-table")).toBe("1,2,4,5,6");
  });
  it("the actions start at the left and wrap in a half-width card field", () => {
    const html = renderToStaticMarkup(createElement(HistoryTable, { rows: [{ ...row(1), fileId: 7, isActive: true }], restore: true, download: true }));
    const cls = html.match(/<div class="([^"]*\bjustify-end\b[^"]*)"/)![1].split(" ");
    expect(cls).toEqual(expect.arrayContaining(["max-sm:justify-start", "max-sm:flex-wrap"]));
  });
  it("gives an editor who may get the files the Download link, and no Restore", () => {
    const html = withFile({ restore: false, download: true });
    expect(html).toContain('href="/api/uploads/7"');
    expect(html).toContain(">Download<");
    expect(html).not.toContain("Restore");
    expect(html).toContain('<span class="sr-only">Actions</span>');
  });
  it("gives the admin Restore and Download", () => {
    const html = withFile({ restore: true, download: true });
    expect(html).toContain('href="/api/uploads/7"');
    expect(html).toContain("Restore");
  });
  it("draws Restore and Download each only from its own right", () => {
    const html = withFile({ restore: true, download: false });
    expect(html).toContain("Restore");
    expect(html).not.toContain("/api/uploads/");
  });
  it("gives a person with neither no actions column and no Download link", () => {
    const html = withFile(NONE);
    expect(html).not.toContain("/api/uploads/");
    expect(html).not.toContain("Actions");
  });
  it("says it shows only the latest 200 when the list is cut at 200", () => {
    expect(render(200)).toContain("Showing the latest 200 uploads.");
  });
  it("says nothing about a limit when there are fewer rows", () => {
    expect(render(3)).not.toContain("Showing the latest 200 uploads.");
  });
  it("shows Manual edit for a manual version, and the file name for an upload", () => {
    const html = renderToStaticMarkup(createElement(HistoryTable, {
      rows: [{ ...row(1), source: "manual" }, { ...row(2), fileName: "cal.xlsx", fileId: 7 }], ...NONE,
    }));
    expect(html.match(/Manual edit/g)).toHaveLength(1);
    expect(html).toContain("cal.xlsx");
  });
});
