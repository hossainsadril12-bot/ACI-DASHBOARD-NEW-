import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DataSourcesSkeleton, MyAccessSkeleton } from "./skeletons";

// The 7.2 and 7.3 loading fallbacks look like their own pages, not the 4-card dashboard skeleton.

const DASHBOARD = /h-\[118px\]|xl:grid-cols-4/;

describe("DataSourcesSkeleton (7.2)", () => {
  it("is a list of seven rows beside a small form card, read out as loading", () => {
    const html = renderToStaticMarkup(<DataSourcesSkeleton />);
    expect(html).toMatch(/^<div[^>]*role="status"[^>]*aria-label="Loading data sources"/);
    expect(html).toContain("Loading data sources…");
    expect(html.match(/data-skeleton="row"/g)).toHaveLength(7);
    expect(html.match(/data-skeleton="rate"/g)).toHaveLength(1);
    // The same two columns as the page: rows over three fifths, the rate card over two.
    expect(html).toMatch(/\blg:grid-cols-5\b/);
    expect(html).toMatch(/\blg:col-span-3\b/);
    expect(html).toMatch(/\blg:col-span-2\b/);
    expect(html).not.toMatch(DASHBOARD);
  });
});

describe("MyAccessSkeleton (7.3)", () => {
  it("is the role card beside the sections card of tags, read out as loading", () => {
    const html = renderToStaticMarkup(<MyAccessSkeleton />);
    expect(html).toMatch(/^<div[^>]*role="status"[^>]*aria-label="Loading my access"/);
    expect(html).toContain("Loading my access…");
    expect(html.match(/data-skeleton="role"/g)).toHaveLength(1);
    expect(html.match(/data-skeleton="tag"/g)!.length).toBeGreaterThan(6);
    expect(html).toMatch(/\blg:grid-cols-2\b/);
    expect(html).not.toMatch(DASHBOARD);
  });
});
