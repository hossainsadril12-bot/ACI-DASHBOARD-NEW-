import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { DownloadMenuItems, type MenuParts } from "./download-menu";

// Plain stand-ins for the menu parts, which only work inside an open menu.
const parts: MenuParts = {
  Group: ({ children }) => <div role="group">{children}</div>,
  Label: ({ children }) => <div>{children}</div>,
  Item: ({ children, className, disabled, render }: { children?: ReactNode; className?: string; disabled?: boolean; render?: ReactElement<Record<string, unknown>> }) =>
    render ? cloneElement(render, { className }, children) : <div className={className} aria-disabled={disabled}>{children}</div>,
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
  it("links each source with its file name, encoded", () => {
    expect(out).toContain('href="/api/download/source/atl%3ASavlon%20Soap"');
    expect(out).toContain("Savlon Soap.xlsx");
    expect(out).toContain('href="/api/download/source/fy"');
    expect(out).toContain("download");
    expect(out).toContain("break-all");
  });
  it("notes an edited source once and not on an untouched one", () => {
    expect(out.match(/Last uploaded file\. Later edits are not in it\./g)).toHaveLength(1);
  });
  it("greys a source with no file and does not link it", () => {
    expect(out).toContain("No uploaded file");
    expect(out).not.toContain("source/calendar");
  });
  it("has the two group labels and the page links", () => {
    expect(out).toContain("Source Excel");
    expect(out).toContain("This page as shown");
    expect(out).toContain('href="/api/download/ooh/xlsx"');
    expect(out).toContain('href="/api/download/ooh/csv"');
    expect(out).toContain("Excel (.xlsx)");
    expect(out).toContain("CSV (.csv)");
  });
  it("carries the current filters on the page links only", () => {
    const o = html([{ dataset: "fy", fileName: "a.xlsx", edited: false }], "?fy=2027&metric=cost");
    expect(o).toContain('href="/api/download/ooh/xlsx?fy=2027&amp;metric=cost"');
    expect(o).toContain('href="/api/download/source/fy"');
  });
  it("leaves out the Source Excel group with no sources", () => {
    const o = html([]);
    expect(o).not.toContain("Source Excel");
    expect(o).toContain("This page as shown");
  });
});
