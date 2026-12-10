import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Tabs, TabsList, TabsTrigger } from "./tabs";
import { Card } from "./card";
import { Fragment } from "react";
import { readFileSync } from "node:fs";
import { FyTable } from "@/app/(modules)/fy-spend/fy-table";
import type { FyLine, FySpendView } from "@/lib/pages/fy-spend";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow, TableSearchEmpty, TableSearchField, withEmptyBody } from "./table";

describe("tabs", () => {
  it("underlines the active line-variant tab in green", () => {
    const html = renderToStaticMarkup(
      <Tabs defaultValue="a"><TabsList variant="line"><TabsTrigger value="a">A</TabsTrigger></TabsList></Tabs>,
    );
    // The underline is the sliding marker now (tabs.test.tsx).
    expect(html).toMatch(/<span[^>]*data-slot="tabs-marker"[^>]*bg-primary/);
  });
  it("makes the default list a 40 px bordered track with 3 px padding", () => {
    const html = renderToStaticMarkup(<Tabs defaultValue="a"><TabsList><TabsTrigger value="a">A</TabsTrigger></TabsList></Tabs>);
    const list = html.match(/<div [^>]*data-slot="tabs-list"[^>]*class="([^"]*)"|<div [^>]*class="([^"]*)"[^>]*data-slot="tabs-list"/)!;
    const classes = (list[1] ?? list[2]).split(" ");
    for (const c of ["group-data-horizontal/tabs:h-10", "border-border", "p-[3px]"]) expect(classes).toContain(c);
    expect(classes).not.toContain("group-data-horizontal/tabs:h-8");
  });
  it("puts the default list on an accent track", () => {
    const html = renderToStaticMarkup(<Tabs defaultValue="a"><TabsList><TabsTrigger value="a">A</TabsTrigger></TabsList></Tabs>);
    expect(html).toMatch(/class="[^"]*\bbg-accent\b/);
  });
});

describe("card", () => {
  it("has the Delta Navy border and soft shadow", () => {
    const html = renderToStaticMarkup(<Card>x</Card>);
    for (const c of ["rounded-lg", "border", "border-border", "shadow-[0_1px_2px_rgb(14_42_71/0.05)]"]) expect(html.match(/class="([^"]*)"/)![1].split(" ")).toContain(c);
  });
});

describe("table", () => {
  it("styles the head and row", () => {
    const html = renderToStaticMarkup(
      <Table><TableHeader><TableRow><TableHead>H</TableHead></TableRow></TableHeader><TableBody /></Table>,
    );
    const th = html.match(/<th [^>]*class="([^"]*)"/)![1].split(" ");
    expect(th).toEqual(expect.arrayContaining(["bg-muted", "text-xs", "font-semibold", "text-muted-foreground"]));
    const tr = html.match(/<tr [^>]*class="([^"]*)"/)![1].split(" ");
    expect(tr).toContain("not-in-data-[row-glide]:hover:bg-muted/60");
    expect(tr, "a plain hover tint would flash under the gliding highlight").not.toContain("hover:bg-muted/60");
    expect(tr).toEqual(expect.arrayContaining(["has-aria-expanded:bg-muted/50", "data-[state=selected]:bg-muted"]));
  });
});

describe("table row hover glide", () => {
  const html = renderToStaticMarkup(
    <Table data-testid="t"><TableHeader><TableRow><TableHead>H</TableHead></TableRow></TableHeader><TableBody><TableRow><TableCell>A</TableCell></TableRow></TableBody></Table>,
  );
  const pill = /<div([^>]*data-slot="table-row-hover"[^>]*)>/.exec(html);
  it("marks the table as gliding, so its rows drop their own hover tint", () => {
    expect(html).toMatch(/<table[^>]*data-row-glide=""/);
    expect(html).toMatch(/<table[^>]*data-testid="t"/);
  });
  it("draws one hidden, pointer-transparent highlight in the scroll box, after the table (the table stays its first child)", () => {
    expect(pill).not.toBeNull();
    expect(html.match(/data-slot="table-row-hover"/g)).toHaveLength(1);
    expect(pill![1]).toContain('aria-hidden="true"');
    expect(pill![1]).toMatch(/opacity:\s*0/);
    expect(html).toMatch(/<div[^>]*data-slot="table-container"[^>]*>\s*<table/);
    expect(html).toMatch(/<\/table><div[^>]*data-slot="table-row-hover"[^>]*><\/div><\/div>/);
  });
  it("lies above the sticky cells (z-10) and under the sticky headers (z-20), as a light token tint", () => {
    expect(classesOf(pill![1], /class="([^"]*)"/)).toEqual(
      expect.arrayContaining(["pointer-events-none", "absolute", "top-0", "left-0", "z-15", "bg-foreground/[0.04]"]),
    );
  });
  it("is stronger in dark mode, where a 4% tint is barely visible on the navy cards (live test 10 Dec)", () => {
    expect(classesOf(pill![1], /class="([^"]*)"/)).toContain("dark:bg-foreground/[0.08]");
  });
  // The default tint's `not-in-data-[row-glide]:` variant is as specific as a caller's plain `hover:bg-*` and comes later
  // in the CSS, so it would always win: a caller's own hover must replace it, as `cn` merged it before the glide.
  const trOf = (row: React.ReactNode) => classesOf(renderToStaticMarkup(<table><tbody>{row}</tbody></table>), /<tr [^>]*class="([^"]*)"/);
  it("leaves out the default hover tint when the row brings its own hover", () => {
    const flat = trOf(<TableRow className="hover:bg-transparent"><TableCell>A</TableCell></TableRow>);
    expect(flat).toContain("hover:bg-transparent");
    expect(flat.filter((c) => c.includes("hover:bg-muted"))).toEqual([]);
  });
  it("keeps a selected row's own hover tint and its resting colour", () => {
    const on = trOf(<TableRow className="bg-primary/10 hover:bg-primary/15"><TableCell>A</TableCell></TableRow>);
    expect(on).toEqual(expect.arrayContaining(["bg-primary/10", "hover:bg-primary/15"]));
    expect(on.filter((c) => c.includes("hover:bg-muted"))).toEqual([]);
  });
  it("keeps the default hover tint on a row with no hover of its own", () => {
    expect(trOf(<TableRow className="bg-primary/5 group-hover:text-primary"><TableCell>A</TableCell></TableRow>)).toEqual(
      expect.arrayContaining(["bg-primary/5", "not-in-data-[row-glide]:hover:bg-muted/60"]),
    );
  });
});

const rows = (n: number) => Array.from({ length: n }, (_, i) => <TableRow key={i}><TableCell>Row {i}</TableCell></TableRow>);
const table = (body: React.ReactNode, props: React.ComponentProps<typeof Table> = {}) =>
  renderToStaticMarkup(<Table {...props}><TableHeader><TableRow><TableHead>H</TableHead></TableRow></TableHeader><TableBody>{body}</TableBody></Table>);
const SEARCH = /<input[^>]*type="search"/;
const classesOf = (html: string, re: RegExp) => (re.exec(html)?.[1] ?? "").split(" ");

describe("table search", () => {
  it("shows a design-system search field above a table with 9 body rows", () => {
    const html = table(rows(9));
    expect(html).toMatch(SEARCH);
    expect(html).toMatch(/<input[^>]*aria-label="Search table"/);
    expect(html).toMatch(/<input[^>]*placeholder="Search…"/);
    expect(classesOf(html, /<div[^>]*data-slot="table-search"[^>]*class="([^"]*)"/)).toEqual(expect.arrayContaining(["flex", "justify-end", "pb-3"]));
    expect(classesOf(html, /<input[^>]*class="([^"]*)"/)).toEqual(
      expect.arrayContaining(["h-10", "w-full", "rounded-lg", "border-input", "bg-card", "focus-visible:border-ring", "focus-visible:ring-ring/20", "pl-9"]),
    );
    expect(html).toMatch(/class="[^"]*\bsm:w-64\b/);
    expect(html).toContain("lucide-search");
    expect(html).toMatch(/aria-live="polite"/);
    expect(html.indexOf("table-search")).toBeLessThan(html.indexOf("<table"));
  });
  it("shows no field at 8 rows", () => {
    expect(table(rows(8))).not.toMatch(SEARCH);
  });
  it("shows no field with search={false}, even at 20 rows", () => {
    expect(table(rows(20), { search: false })).not.toMatch(SEARCH);
  });
  it("takes its label from searchLabel", () => {
    expect(table(rows(9), { searchLabel: "Search brands" })).toMatch(/<input[^>]*aria-label="Search brands"/);
  });
  it("does not count total rows", () => {
    expect(table([...rows(8), <TableRow key="t" data-total-row=""><TableCell>Total</TableCell></TableRow>])).not.toMatch(SEARCH);
  });
  it("counts a plain tbody of tr rows", () => {
    const tr = Array.from({ length: 9 }, (_, i) => <tr key={i}><td>{i}</td></tr>);
    expect(renderToStaticMarkup(<Table><tbody>{tr}</tbody></Table>)).toMatch(SEARCH);
  });
  it("counts rows that come from a row component, so the toolbar is in the first HTML", () => {
    function Line({ n }: { n: number }) {
      return <TableRow><TableCell>{n}</TableCell></TableRow>;
    }
    expect(table(Array.from({ length: 9 }, (_, i) => <Line key={i} n={i} />))).toMatch(SEARCH);
    expect(table(Array.from({ length: 8 }, (_, i) => <Line key={i} n={i} />))).not.toMatch(SEARCH);
  });
  it("counts the children of a Fragment, not the Fragment", () => {
    const pairs = Array.from({ length: 5 }, (_, i) => (
      <Fragment key={i}><TableRow><TableCell>a{i}</TableCell></TableRow><TableRow><TableCell>b{i}</TableCell></TableRow></Fragment>
    ));
    expect(table(pairs)).toMatch(SEARCH);
    expect(table(pairs.slice(0, 4))).not.toMatch(SEARCH);
  });
  it("leaves a body from another component to the count after mount", () => {
    function Body() {
      return <TableBody>{rows(12)}</TableBody>;
    }
    expect(renderToStaticMarkup(<Table><Body /></Table>)).not.toMatch(SEARCH);
  });
  it("puts the container props on the scroll box and the toolbar outside it", () => {
    const html = table(rows(9), { container: { role: "region", "aria-label": "Brands", tabIndex: 0, className: "max-h-[640px] overflow-auto", "data-testid": "box" } });
    const box = /<div([^>]*data-slot="table-container"[^>]*)>/.exec(html)![1];
    expect(box).toContain('role="region"');
    expect(box).toContain('aria-label="Brands"');
    expect(box).toContain('data-testid="box"');
    expect(classesOf(box, /class="([^"]*)"/)).toEqual(expect.arrayContaining(["relative", "max-h-[640px]", "overflow-auto"]));
    expect(classesOf(box, /class="([^"]*)"/)).not.toContain("overflow-x-auto");
    expect(html.indexOf('data-slot="table-search"')).toBeLessThan(html.indexOf('data-slot="table-container"'));
  });
});

/** What a server page hands the client Table after the RSC pass: the server parts already rendered to plain elements.
 *  Calling each part as a function is what that pass does with a part from a module without "use client". */
const serverRows = (n: number, total = false) => [
  ...Array.from({ length: n }, (_, i) => TableRow({ key: i, children: TableCell({ children: `Row ${i}` }) } as never)),
  ...(total ? [TableRow({ key: "t", "data-total-row": true, children: TableCell({ children: "Total" }) } as never)] : []),
];
const serverTable = (body: React.ReactNode) =>
  renderToStaticMarkup(
    <Table>
      {TableHeader({ children: TableRow({ children: TableHead({ children: "H" }) }) })}
      {TableBody({ children: body })}
    </Table>,
  );

describe("table search on a server page", () => {
  const source = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
  it("serves the plain parts from modules without \"use client\", and the stateful Table from one with it", () => {
    // A server page that imports a part from a "use client" module passes the client Table a client reference, not a
    // thead or tbody, so the rows could not be counted and the toolbar came only after mount.
    expect(source("./table.tsx")).not.toMatch(/^\s*["']use client["']/);
    expect(source("./table-parts.tsx")).not.toMatch(/^\s*["']use client["']/);
    expect(source("./table-root.tsx")).toMatch(/^"use client"/);
    expect(source("./table-parts.tsx")).not.toMatch(/\buse(State|Effect|Ref|LayoutEffect|Context|Reducer|Memo|Callback)\b|\b(window|document)\./);
  });
  it("renders the parts as plain thead, tbody and tr elements", () => {
    const body = TableBody({ children: serverRows(2) });
    expect(body.type).toBe("tbody");
    expect(TableHeader({}).type).toBe("thead");
    expect(serverRows(1)[0].type).toBe("tr");
  });
  it("shows the toolbar in the first HTML for 9 plain rows, and not for 8", () => {
    expect(serverTable(serverRows(9))).toMatch(/<input[^>]*aria-label="Search table"/);
    expect(serverTable(serverRows(8))).not.toMatch(SEARCH);
  });
  it("counts plain thead/tbody/tr elements written by hand too", () => {
    const tr = (n: number) => Array.from({ length: n }, (_, i) => <tr key={i}><td>{i}</td></tr>);
    const plain = (n: number) => renderToStaticMarkup(<Table><thead><tr><th>H</th></tr></thead><tbody>{tr(n)}</tbody></Table>);
    expect(plain(9)).toMatch(SEARCH);
    expect(plain(8)).not.toMatch(SEARCH);
  });
  it("leaves a plain total row out of the count", () => {
    expect(serverTable(serverRows(8, true))).not.toMatch(SEARCH);
    expect(serverRows(1, true)[1].props["data-total-row"]).toBe(true);
  });
});

describe("fy table", () => {
  const line = (name: string): FyLine => ({ name, m: [1, 2], fytd: 3, py: 4, pct: 75 });
  const view = (brands: number): FySpendView => ({
    fyLabel: "2026-27", lastFyLabel: "2025-26", monthLabels: ["Jul", "Aug"], reported: 2, lastReportedLabel: "Aug",
    cards: [], groups: [{ name: "G", lines: Array.from({ length: brands }, (_, i) => line(`Brand ${i}`)), total: line("G total") }],
    grandTotal: line("Grand total"), maxCell: 2, empty: false,
  });
  it("does not count its group and grand total rows, so 8 brands show no toolbar to drop after mount", () => {
    expect(renderToStaticMarkup(<FyTable view={view(8)} />)).not.toMatch(SEARCH);
    expect(renderToStaticMarkup(<FyTable view={view(9)} />)).toMatch(SEARCH);
  });
  it("marks its total rows data-total-row in the HTML", () => {
    expect(renderToStaticMarkup(<FyTable view={view(2)} />).match(/<tr[^>]*data-total-row/g)).toHaveLength(2);
  });
});

describe("table search parts", () => {
  const field = (query: string) =>
    renderToStaticMarkup(<TableSearchField label="Search table" query={query} onQueryChange={() => {}} shown={3} total={12} />);
  it("offers the clear button and the count while it holds text", () => {
    const html = field("lux");
    expect(html).toMatch(/<button[^>]*aria-label="Clear search"/);
    expect(html).toMatch(/aria-live="polite"[^>]*>Showing 3 of 12 rows</);
  });
  it("has no clear button and an empty live region when empty", () => {
    const html = field("");
    expect(html).not.toContain("Clear search");
    expect(html).toMatch(/aria-live="polite"[^>]*><\/span>/);
  });
  it("renders one full-width no-match row", () => {
    const html = renderToStaticMarkup(<table><TableSearchEmpty query="lux" colSpan={5} /></table>);
    expect(html).toMatch(/<td[^>]*colSpan="5"[^>]*>No rows match “lux”.<\/td>|<td[^>]*colspan="5"[^>]*>No rows match “lux”.<\/td>/i);
    expect(html.match(/<tr/g)).toHaveLength(1);
  });
  it("keeps the no-match cell shown when a Columns menu hides the first column", () => {
    const html = renderToStaticMarkup(<table><TableSearchEmpty query="lux" colSpan={5} /></table>);
    expect(classesOf(html, /<td[^>]*class="([^"]*)"/)).toContain("table-cell!");
  });
});

describe("table search no-match body", () => {
  const empty = <TableSearchEmpty key="e" query="lux" colSpan={2} />;
  it("goes before the tfoot, the valid order", () => {
    const html = renderToStaticMarkup(
      <table>{withEmptyBody([<TableBody key="b">{rows(2)}</TableBody>, <TableFooter key="f"><TableRow><TableCell>F</TableCell></TableRow></TableFooter>], empty)}</table>,
    );
    expect(html.indexOf("table-search-empty")).toBeGreaterThan(-1);
    expect(html.indexOf("table-search-empty")).toBeLessThan(html.indexOf("<tfoot"));
  });
  it("goes before a plain tfoot too", () => {
    const html = renderToStaticMarkup(<table>{withEmptyBody([<tbody key="b" />, <tfoot key="f" />], empty)}</table>);
    expect(html.indexOf("table-search-empty")).toBeLessThan(html.indexOf("<tfoot"));
  });
  it("goes last when there is no tfoot", () => {
    const html = renderToStaticMarkup(<table>{withEmptyBody(<TableBody>{rows(2)}</TableBody>, empty)}</table>);
    expect(html.indexOf("table-search-empty")).toBeGreaterThan(html.indexOf("Row 1"));
  });
  it("leaves the children as they are when there is no empty body", () => {
    const html = renderToStaticMarkup(<table>{withEmptyBody(<TableBody>{rows(2)}</TableBody>, null)}</table>);
    expect(html).not.toContain("table-search-empty");
    expect(html).toContain("Row 1");
  });
});
