import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Tabs, TabsList, TabsTrigger } from "./tabs";
import { Card } from "./card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableSearchEmpty, TableSearchField } from "./table";

describe("tabs", () => {
  it("underlines the active line-variant tab in green", () => {
    const html = renderToStaticMarkup(
      <Tabs defaultValue="a"><TabsList variant="line"><TabsTrigger value="a">A</TabsTrigger></TabsList></Tabs>,
    );
    expect(html).toContain("data-active:shadow-[inset_0_-2px_0_var(--color-primary)]");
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
    expect(html.match(/<tr [^>]*class="([^"]*)"/)![1].split(" ")).toContain("hover:bg-muted/60");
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
  it("leaves rows from a child component to the count after mount", () => {
    function Line({ n }: { n: number }) {
      return <TableRow><TableCell>{n}</TableCell></TableRow>;
    }
    expect(table(Array.from({ length: 12 }, (_, i) => <Line key={i} n={i} />))).not.toMatch(SEARCH);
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
