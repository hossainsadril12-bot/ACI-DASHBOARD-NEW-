import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { withoutPhoneMore } from "@/lib/test-support/table-html";
import type { ChannelSheet } from "@/lib/ingest/readers/channel";
import { channelView } from "@/lib/pages/channel";
import { ChannelTable } from "./channel-table";

// The table card only renders the builder's view; these check the markup contract the page and e2e rely on.

const z = (...v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
// Jul to Oct'26 reported; Ghost never has spend.
const SHEET: ChannelSheet = {
  rows: [
    { sl: 1, n: "Asian TV", m: z(100_000, 200_000, 0, 300_000) },
    { sl: 2, n: "Ghost TV", m: z() },
    { sl: 3, n: "Somoy <TV>", m: z(1_000_000, 500_000, 250_000, 1_250_000.5) },
    { sl: 4, n: "Late", m: z(0, 0, 0, 50_000) },
  ],
  notes: [["Somoy <TV>", 3_000_001, null], ["Asian TV", 600_000, 500_000]],
};
const render = (rows: "all" | "spend" = "all", sheet: ChannelSheet = SHEET, noun = "Channel") =>
  withoutPhoneMore(renderToStaticMarkup(<ChannelTable view={channelView({ sheet, fyStart: 2026, rows })} noun={noun} />));
/** The markup of each body row, by its testid. */
const rowsOf = (html: string, testId: string) => html.split("<tr").map((r) => r.split("</tr>")[0]).filter((r) => r.includes(`data-testid="${testId}"`));
/** The text of each cell in one row, tags stripped. */
const cells = (row: string) => row.split(/<t[dh]\b/).slice(1).map((c) => c.replace(/^[^>]*>/, "").replace(/<[^>]*>/g, "").replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
const cellTags = (row: string) => row.split(/<td\b/).slice(1);
const header = (html: string) => cells(html.split("<thead")[1].split("</thead>")[0]);

describe("ChannelTable", () => {
  it("titles the card with the row noun and its sub line", () => {
    const html = render();
    expect(html).toContain(">Channel × month<");
    expect(render("all", SHEET, "Newspaper / station")).toContain(">Newspaper / station × month<");
    expect(html).toContain(">BDT · darker cells = higher spend · same layout as the sheet<");
  });

  it("has the sheet's columns: SL, the noun, 12 months, Total, % and In Million", () => {
    expect(header(render())).toEqual([
      "SL", "Channel", "Jul'26", "Aug'26", "Sep'26", "Oct'26", "Nov'26", "Dec'26", "Jan'27", "Feb'27", "Mar'27", "Apr'27", "May'27", "Jun'27",
      "Total", "%", "In Million",
    ]);
  });

  it("keeps his order and names; whole BDT cells, the dash for 0, blank after the last reported month", () => {
    const rows = rowsOf(render(), "ch-row").map(cells);
    expect(rows.map((r) => r[1])).toEqual(["Asian TV", "Ghost TV", "Somoy <TV>", "Late"]);
    expect(rows[0]).toEqual(["1", "Asian TV", "100,000", "200,000", "–", "300,000", "", "", "", "", "", "", "", "", "600,000", "16.4%", "0.60"]);
    expect(rows[1]).toEqual(["2", "Ghost TV", "–", "–", "–", "–", "", "", "", "", "", "", "", "", "–", "–", "–"]);
    expect(rows[2]).toEqual(["3", "Somoy <TV>", "1,000,000", "500,000", "250,000", "1,250,001", "", "", "", "", "", "", "", "", "3,000,001", "82.2%", "3.00"]);
  });

  it("tints month cells with the accent, stronger with the value, none for 0 or blank", () => {
    const somoy = cellTags(rowsOf(render(), "ch-row")[2]);
    const alpha = (c: string) => Number(c.match(/color-mix\(in oklab, var\(--primary\) ([\d.]+)%, transparent\)/)?.[1]);
    expect(alpha(somoy[5])).toBe(63); // the biggest cell: 8% + 55%
    expect(alpha(somoy[3])).toBeCloseTo(8 + (55 * 500_000) / 1_250_000.5, 1);
    const asian = cellTags(rowsOf(render(), "ch-row")[0]);
    expect(asian[4]).not.toContain("color-mix"); // the 0 in Sep
    expect(asian[6]).not.toContain("color-mix"); // Nov, not reported
  });

  it("makes Total bold", () => {
    const asian = cellTags(rowsOf(render(), "ch-row")[0]);
    expect(asian[14]).toMatch(/font-semibold/);
  });

  it("has a Total row with the column totals, the grand total, 100% and Mn", () => {
    const [total] = rowsOf(render(), "ch-total-row").map(cells);
    expect(total).toEqual(["", "Total", "1,100,000", "700,000", "250,000", "1,600,001", "", "", "", "", "", "", "", "", "3,650,001", "100%", "3.65"]);
  });

  it("has a shaded Contribution row with each reported month's whole % of the total", () => {
    const [tag] = rowsOf(render(), "ch-contribution-row");
    expect(tag).toMatch(/class="[^"]*bg-(muted|gray-\d+)/);
    expect(cells(tag)).toEqual(["", "Contribution", "30%", "19%", "7%", "44%", "", "", "", "", "", "", "", "", "", "", ""]);
  });

  it("With spend hides the rows with no spend", () => {
    expect(rowsOf(render("spend"), "ch-row").map((r) => cells(r)[1])).toEqual(["Asian TV", "Somoy <TV>", "Late"]);
  });

  it("keeps the name column sticky everywhere and SL sticky from sm up, in the header and in every row", () => {
    const html = render();
    const tag = (c: string) => c.split(">")[0];
    for (const r of [...rowsOf(html, "ch-row"), ...rowsOf(html, "ch-total-row"), ...rowsOf(html, "ch-contribution-row")]) {
      const [sl, name] = r.split(/<td\b/).slice(1, 3);
      expect(tag(sl)).toMatch(/\bsm:sticky\b/);
      expect(tag(sl)).toMatch(/\bsm:left-0\b/);
      expect(tag(sl)).not.toMatch(/(^|[\s"])sticky\b/); // on a phone SL scrolls away
      expect(tag(name)).toMatch(/(^|[\s"])sticky\b/);
      expect(tag(name)).toMatch(/(^|[\s"])left-0\b/);
      expect(tag(name)).toMatch(/\bsm:left-12\b/);
      expect(tag(name)).toMatch(/\bmin-w-28\b/);
      expect(tag(name)).toMatch(/\bsm:min-w-36\b/);
      expect(tag(name)).toMatch(/\bbg-(card|gray-200|muted)\b/); // opaque
      expect(tag(name)).toContain("shadow-[inset_-1px_0_0_var(--color-border)]");
    }
    const th = html.split("<thead")[1].split(/<th\b/).slice(1, 3);
    expect(th[0].split(">")[0]).toMatch(/\bsm:sticky\b/);
    expect(th[1].split(">")[0]).toMatch(/\bsm:left-12\b/);
    expect(th[1].split(">")[0]).toMatch(/\bbg-gray-50\b/);
    expect(th[1].split(">")[0]).toContain("shadow-[inset_-1px_0_0_var(--color-border)]");
  });

  it("shows the dash in Total, % and In Million of the Totals row when nothing was spent", () => {
    const none: ChannelSheet = { rows: [{ sl: 1, n: "Ghost TV", m: z() }], notes: [] };
    const [total] = rowsOf(render("all", none), "ch-total-row").map(cells);
    expect(total.slice(-3)).toEqual(["–", "–", "–"]);
  });

  it("scrolls inside its card and carries the table testid", () => {
    const html = render();
    expect(html).toContain('data-testid="ch-table"');
    expect(html).toMatch(/overflow-x-auto/);
  });

  it("names the rows whose sheet Total differs in a footnote, only when there are notes", () => {
    expect(render()).toContain(
      "Totals here add up every month. In the sheet, the Total column is blank or different for Somoy &lt;TV&gt; (3,000,001), Asian TV (600,000).",
    );
    expect(render("all", { rows: SHEET.rows, notes: [] })).not.toContain("Totals here add up every month.");
  });
});
