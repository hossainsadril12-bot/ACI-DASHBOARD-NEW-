import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ChannelSheet } from "@/lib/ingest/readers/channel";
import { channelView } from "@/lib/pages/channel";
import { ChannelCharts } from "./channel-charts";

// The two chart cards only render the builder's series; these check the markup contract the page and e2e rely on.

const z = (...v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
// Jul to Oct'26 reported; Ghost never has spend.
const SHEET: ChannelSheet = {
  rows: [
    { sl: 1, n: "Asian TV", m: z(100_000, 200_000, 0, 300_000) },
    { sl: 2, n: "Ghost TV", m: z() },
    { sl: 3, n: "Somoy <TV>", m: z(1_000_000, 500_000, 250_000, 1_250_000.5) },
    { sl: 4, n: "Late", m: z(0, 0, 0, 50_000) },
  ],
  notes: [],
};
const render = (sheet: ChannelSheet = SHEET, noun = "Channel") =>
  renderToStaticMarkup(<ChannelCharts view={channelView({ sheet, fyStart: 2026, rows: "all" })} noun={noun} />);
const part = (html: string, testId: string) => html.split(`data-testid="${testId}"`)[1]?.split('data-testid="ch-chart-')[0] ?? "";
const columns = (html: string) => part(html, "ch-chart-monthly").split('data-testid="ch-month-column"').slice(1);
const bars = (html: string) => part(html, "ch-chart-share").split('data-testid="ch-share-bar"').slice(1);

describe("ChannelCharts: monthly spend", () => {
  it("titles the card with its unit sub line", () => {
    const html = part(render(), "ch-chart-monthly");
    expect(html).toContain(">Monthly spend<");
    expect(html).toContain(">BDT Mn · months with data<");
  });

  it("has one column per reported month, value above in 2 decimals, label below, with a tooltip", () => {
    const cols = columns(render());
    expect(cols).toHaveLength(4);
    expect(cols.map((c) => c.match(/data-testid="ch-month-value"[^>]*>([^<]*)</)?.[1])).toEqual(["1.10", "0.70", "0.25", "1.60"]);
    expect(cols[3]).toContain(">Oct&#x27;26<");
    expect(cols[3].indexOf("ch-month-value")).toBeLessThan(cols[3].indexOf(">Oct&#x27;26<"));
    expect(cols[3]).toContain('title="Oct&#x27;26: 1.60 BDT Mn"');
  });

  it("sizes the columns to the biggest month", () => {
    const heights = columns(render()).map((c) => c.match(/data-testid="ch-month-bar"[^>]*style="height:([^"]*)"/)?.[1]);
    expect(heights).toEqual(["68.749979%", "43.749986%", "15.624995%", "100%"]);
  });

  it("gives screen readers one line per column and hides the drawing", () => {
    const [jul] = columns(render());
    expect(jul).toContain(`<span class="sr-only">Jul&#x27;26: 1.10 BDT Mn</span>`);
    expect(jul).toMatch(/aria-hidden="true"/);
  });

  it("scrolls sideways inside its card", () => {
    const html = part(render(), "ch-chart-monthly");
    expect(html).toMatch(/overflow-x-auto/);
    expect(html).toMatch(/min-w-max/);
  });
});

describe("ChannelCharts: share", () => {
  it("names the row noun in lower case, with the unit sub line", () => {
    expect(part(render(), "ch-chart-share")).toContain(">Share by channel<");
    expect(part(render(SHEET, "Newspaper / station"), "ch-chart-share")).toContain(">Share by newspaper / station<");
    expect(part(render(), "ch-chart-share")).toContain(">FY to date, BDT Mn<");
  });

  it("lists rows with spend, biggest first, each with its Mn value and a % of total tooltip", () => {
    const b = bars(render());
    expect(b).toHaveLength(3);
    expect(b[0]).toContain(">Somoy &lt;TV&gt;<"); // names are text, never markup
    expect(b[1]).toContain(">Asian TV<");
    expect(b[2]).toContain(">Late<");
    expect(b.map((x) => x.match(/data-testid="ch-share-value"[^>]*>([^<]*)</)?.[1])).toEqual(["3.00", "0.60", "0.05"]);
    expect(b[0]).toContain('title="82.2% of total"');
    expect(b[2]).toContain('title="1.4% of total"');
  });

  it("sizes each bar to the biggest row and reads it to screen readers", () => {
    const b = bars(render());
    expect(b[0]).toMatch(/style="width:100%"/);
    expect(b[1]).toMatch(/style="width:19\.999997%"/);
    expect(b[0]).toContain(`<span class="sr-only">Somoy &lt;TV&gt;: 3.00 BDT Mn, 82.2% of total</span>`);
  });

  it("scrolls after 300px", () => {
    expect(part(render(), "ch-chart-share")).toMatch(/max-h-\[300px\][^"]*overflow-y-auto|overflow-y-auto[^"]*max-h-\[300px\]/);
  });
});

describe("ChannelCharts: layout", () => {
  it("sits side by side 3:2 on a wide screen and stacks on a phone", () => {
    const html = render();
    expect(html).toMatch(/^<div class="[^"]*\bgrid\b[^"]*\blg:grid-cols-5\b/);
    const tag = (id: string) => html.match(new RegExp(`<div[^>]*data-testid="${id}"[^>]*>`))?.[0] ?? "";
    expect(tag("ch-chart-monthly")).toMatch(/\blg:col-span-3\b/);
    expect(tag("ch-chart-share")).toMatch(/\blg:col-span-2\b/);
  });

  it("renders nothing when no month has spend", () => {
    expect(render({ rows: [{ sl: 1, n: "A", m: z() }], notes: [] })).toBe("");
  });
});
