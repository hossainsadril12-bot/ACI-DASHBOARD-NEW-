import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { DownloadMenu, DownloadMenuItems, searchOnOpen, type MenuParts } from "./download-menu";

// Plain stand-ins for the menu parts, which only work inside an open menu.
const parts: MenuParts = {
  Group: ({ children }) => <div role="group">{children}</div>,
  Label: ({ children }) => <div data-part="label">{children}</div>,
  Item: ({ children, className, disabled, render }: { children?: ReactNode; className?: string; disabled?: boolean; render?: ReactElement<Record<string, unknown>> }) =>
    render ? cloneElement(render, { className }, children) : <div data-part="item" className={className} aria-disabled={disabled}>{children}</div>,
  Separator: () => <hr />,
};

type Src = { dataset: string; fileName: string | null; edited: boolean };
const html = (sources: Src[], search = "") => renderToStaticMarkup(<DownloadMenuItems page="ooh" sources={sources} search={search} parts={parts} />);

describe("DownloadMenuItems", () => {
  const out = html([
    { dataset: "atl:Savlon Soap", fileName: "Savlon Soap.xlsx", edited: true },
    { dataset: "fy", fileName: "FY Report.xlsx", edited: false },
    { dataset: "calendar", fileName: null, edited: false },
  ]);
  it("links each source with its file name, encoded, as a download link", () => {
    expect(out).toContain('href="/api/download/source/atl%3ASavlon%20Soap"');
    expect(out).toContain("Savlon Soap.xlsx");
    expect(out).toContain('href="/api/download/source/fy"');
    expect(out).toContain("break-all");
    const anchors = out.match(/<a [^>]*>/g) ?? [];
    expect(anchors).toHaveLength(6);
    for (const a of anchors) expect(a).toContain('download=""');
  });
  it("notes an edited source once and not on an untouched one", () => {
    expect(out.match(/Last uploaded file\. Later edits are not in it\./g)).toHaveLength(1);
  });
  it("greys a source with no file: disabled, and not a link", () => {
    expect(out).toContain("No uploaded file");
    expect(out).not.toContain("source/calendar");
    expect(out).toMatch(/<div data-part="item"[^>]*aria-disabled="true"[^>]*>No uploaded file<\/div>/);
  });
  it("has the Source Excel group, a separator, then This page as shown, in that order", () => {
    expect(out.indexOf("Source Excel")).toBeGreaterThan(-1);
    expect(out.indexOf("Source Excel")).toBeLessThan(out.indexOf("<hr/>"));
    expect(out.indexOf("<hr/>")).toBeLessThan(out.indexOf("This page as shown"));
    expect(out.indexOf("This page as shown")).toBeLessThan(out.indexOf('href="/api/download/ooh/xlsx"'));
    expect(out.indexOf('href="/api/download/ooh/xlsx"')).toBeLessThan(out.indexOf('href="/api/download/ooh/csv"'));
    expect(out.indexOf('href="/api/download/ooh/csv"')).toBeLessThan(out.indexOf('href="/api/download/ooh/pdf"'));
    expect(out.indexOf('href="/api/download/ooh/pdf"')).toBeLessThan(out.indexOf('href="/api/download/ooh/pptx"'));
    expect(out).toContain("Excel (.xlsx)");
    expect(out).toContain("CSV (.csv)");
    expect(out).toContain("PDF (.pdf)");
    expect(out).toContain("PowerPoint (.pptx)");
  });
  it("lists exactly the four page formats, in order", () => {
    const labels = [...out.matchAll(/<a href="\/api\/download\/ooh\/(\w+)"[^>]*>([^<]*)<\/a>/g)].map((m) => `${m[1]}|${m[2]}`);
    expect(labels).toEqual(["xlsx|Excel (.xlsx)", "csv|CSV (.csv)", "pdf|PDF (.pdf)", "pptx|PowerPoint (.pptx)"]);
  });
  it("carries the current filters on the page links only", () => {
    const o = html([{ dataset: "fy", fileName: "a.xlsx", edited: false }], "?fy=2027&metric=cost");
    expect(o).toContain('href="/api/download/ooh/xlsx?fy=2027&amp;metric=cost"');
    expect(o).toContain('href="/api/download/ooh/csv?fy=2027&amp;metric=cost"');
    expect(o).toContain('href="/api/download/ooh/pdf?fy=2027&amp;metric=cost"');
    expect(o).toContain('href="/api/download/ooh/pptx?fy=2027&amp;metric=cost"');
    expect(o).toContain('href="/api/download/source/fy"');
  });
  it("leaves out the Source Excel group with no sources", () => {
    const o = html([]);
    expect(o).not.toContain("Source Excel");
    expect(o).not.toContain("<hr/>");
    expect(o).toContain("This page as shown");
  });
});

describe("searchOnOpen (the state the menu keeps)", () => {
  it("starts empty, so the server render and the first client render agree", () => {
    expect(html([])).toContain('href="/api/download/ooh/xlsx"');
  });
  it("reads the address when the menu opens and keeps it when it closes", () => {
    const read = () => "?fy=2027";
    const opened = searchOnOpen(true, "", read);
    expect(opened).toBe("?fy=2027");
    expect(searchOnOpen(false, opened, () => "?other=1")).toBe("?fy=2027");
    expect(searchOnOpen(true, opened, () => "?fy=2026")).toBe("?fy=2026");
  });
  it("feeds the page links", () => {
    expect(html([], searchOnOpen(true, "", () => "?fy=2027"))).toContain('href="/api/download/ooh/csv?fy=2027"');
  });
});

describe("DownloadMenu trigger", () => {
  it("is 40px tall like the other header controls", () => {
    const html = renderToStaticMarkup(<DownloadMenu page="home" sources={[]} />);
    const cls = html.match(/data-testid="download-menu"[^>]*class="([^"]*)"|class="([^"]*)"[^>]*data-testid="download-menu"/)!;
    const classes = (cls[1] ?? cls[2]).split(" ");
    expect(classes).toContain("h-10");
    expect(classes).not.toContain("h-8");
  });
  it("on a phone is 44 px and shares its row in equal halves with a field's Show button", () => {
    const html = renderToStaticMarkup(<DownloadMenu page="home" sources={[]} />);
    const cls = html.match(/data-testid="download-menu"[^>]*class="([^"]*)"|class="([^"]*)"[^>]*data-testid="download-menu"/)!;
    const classes = (cls[1] ?? cls[2]).split(" ");
    expect(classes).toEqual(expect.arrayContaining(["max-sm:h-11", "max-sm:flex-1"]));
  });
});
