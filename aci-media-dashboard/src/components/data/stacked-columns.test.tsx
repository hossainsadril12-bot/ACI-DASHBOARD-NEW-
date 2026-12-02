import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { mnText } from "@/lib/pages/fy-spend";
import { StackedColumns, type StackSeries } from "./stacked-columns";

// The shared stacked-column chart: the markup contract (columns, totals, segments, read-out, legend, empty message).

const SERIES: StackSeries[] = [
  { key: "a", label: "A", className: "bg-blue-600" },
  { key: "b", label: "B", className: "bg-orange-500" },
];
const COLUMNS = [
  { label: "Jul'26", values: { a: 1, b: 0 }, total: 1 },
  { label: "Aug'26", values: { a: 0.5, b: 1.5 }, total: 2 },
];

type Props = Parameters<typeof StackedColumns>[0];
const render = (p: Partial<Props> = {}) =>
  renderToStaticMarkup(
    <StackedColumns title="Test chart" testId="tc" series={SERIES} columns={COLUMNS} valueText={mnText} unit="BDT Mn" empty="Nothing here" {...p} />,
  );
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const srOnly = (html: string) => [...html.matchAll(/<span class="sr-only">([^<]*)<\/span>/g)].map((m) => text(m[1]));
const columns = (html: string) =>
  [...html.matchAll(/data-testid="tc-column"[\s\S]*?(?=data-testid="tc-column"|data-testid="tc-legend")/g)].map((m) => m[0]);

describe("StackedColumns", () => {
  it("draws one column per entry inside a focusable region named by the title", () => {
    const html = render();
    expect(html.match(/data-testid="tc-column"/g)).toHaveLength(2);
    expect(html).toMatch(/<div tabindex="0" role="region" aria-label="Test chart"/);
  });

  it("prints each column's total above it with valueText", () => {
    const html = render({ valueText: (n) => `T${n}` });
    expect([...html.matchAll(/data-testid="tc-total"[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual(["T1", "T2"]);
  });

  it("stacks only the series with a value, bottom up in series order, in the series colours", () => {
    const [jul, aug] = columns(render());
    expect([...jul.matchAll(/data-series="(\w+)"/g)].map((m) => m[1])).toEqual(["a"]);
    expect([...aug.matchAll(/data-series="(\w+)"/g)].map((m) => m[1])).toEqual(["a", "b"]);
    expect(aug).toMatch(/data-series="b" class="[^"]*\bbg-orange-500\b/);
    // Segment heights are shares of the column: 0.5 of 2 and 1.5 of 2.
    expect(aug).toMatch(/data-series="a"[^>]*style="height:25%"/);
    expect(aug).toMatch(/data-series="b"[^>]*style="height:75%"/);
  });

  it("reads each column out for screen readers: series with a value, then the total and the unit", () => {
    expect(srOnly(render())).toEqual(["Jul'26: A 1.00, total 1.00 BDT Mn", "Aug'26: A 0.50, B 1.50, total 2.00 BDT Mn"]);
  });

  it("lists the series labels in a legend", () => {
    const html = render();
    const legend = html.slice(html.indexOf('data-testid="tc-legend"'));
    expect([...legend.matchAll(/<li[^>]*>[\s\S]*?<span>([^<]*)<\/span><\/li>/g)].map((m) => m[1])).toEqual(["A", "B"]);
  });

  it("shows the empty message, and no columns or legend, when every total is 0 or there are no columns", () => {
    for (const cols of [[], [{ label: "Jul'26", values: { a: 0, b: 0 }, total: 0 }]]) {
      const html = render({ columns: cols });
      expect(text(html)).toBe("Nothing here");
      expect(html).not.toContain('data-testid="tc-column"');
      expect(html).not.toContain('data-testid="tc-legend"');
      expect(html).toContain('data-testid="tc"');
    }
  });
});
