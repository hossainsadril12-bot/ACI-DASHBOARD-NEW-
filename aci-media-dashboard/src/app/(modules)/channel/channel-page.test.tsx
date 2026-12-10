import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ChannelSheet } from "@/lib/ingest/readers/channel";
import { channelView, type ChannelKey } from "@/lib/pages/channel";
import { ChannelBody, RowsSwitch } from "./channel-page";

// The page body only renders the builder's view; these check the cards, the rows switch and the empty sheet.

const z = (...v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
const SHEET: ChannelSheet = {
  rows: [
    { sl: 1, n: "Asian TV", m: z(100_000, 200_000, 0, 300_000) },
    { sl: 2, n: "Ghost TV", m: z() },
    { sl: 3, n: "Somoy TV", m: z(1_000_000, 500_000, 250_000, 1_250_000.5) },
    { sl: 4, n: "Late", m: z(0, 0, 0, 50_000) },
  ],
  notes: [],
};
const NONE: ChannelSheet = { rows: [{ sl: 1, n: "A", m: z() }, { sl: 2, n: "B", m: z() }], notes: [] };
const body = (sheet: ChannelSheet = SHEET, key: ChannelKey = "elec") =>
  renderToStaticMarkup(<ChannelBody sheetKey={key} view={channelView({ sheet, fyStart: 2026, rows: "all" })} />);
/** The text of one card, tags stripped. */
const card = (html: string, id: string) =>
  (html.split(`data-testid="${id}"`)[1] ?? "").split('data-testid="ch-')[0].replace(/^[^>]*>/, "").replace(/<[^>]*$/, "").replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

describe("ChannelBody: cards", () => {
  it("FY spend to date in Mn, with the months it covers", () => {
    expect(card(body(), "ch-card-fytd")).toBe("FY spend to date 3.65 BDT Mn Jul'26 to Oct'26 · FY 2026-27");
  });
  it("the last month with spend and its change against the month before", () => {
    expect(card(body(), "ch-card-last")).toBe("Oct'26 spend 1.60 BDT Mn ▲ 540% vs Sep'26");
  });
  it("rows with spend, with the plural noun, of all listed", () => {
    expect(card(body(), "ch-card-count")).toBe("Channels with spend 3 of 4 listed");
    expect(card(body(SHEET, "press"), "ch-card-count")).toBe("Newspapers / stations with spend 3 of 4 listed");
  });
  it("the top row with its Mn and share, the noun in lower case", () => {
    expect(card(body(), "ch-card-top")).toBe("Top channel Somoy TV 3.00 BDT Mn · 82% of total");
    expect(card(body(SHEET, "dig"), "ch-card-top")).toMatch(/^Top platform Somoy TV/);
    expect(body()).toMatch(/title="Somoy TV"/);
  });
  it("no spend yet: zero, no month, no top row, and no charts", () => {
    const html = body(NONE);
    expect(card(html, "ch-card-fytd")).toBe("FY spend to date 0.00 BDT Mn No spend yet");
    expect(card(html, "ch-card-last")).toBe("Last month spend 0.00 BDT Mn");
    expect(card(html, "ch-card-count")).toBe("Channels with spend 0 of 2 listed");
    expect(card(html, "ch-card-top").split(" Channel × month")[0]).toBe("Top channel –"); // the table card follows: no charts
    expect(html).not.toContain("ch-chart-monthly");
    expect(html).toContain('data-testid="ch-table"');
  });
});

describe("ChannelBody: layout", () => {
  it("shows the cards, both charts and the table", () => {
    const html = body();
    for (const id of ["ch-card-fytd", "ch-card-last", "ch-card-count", "ch-card-top", "ch-chart-monthly", "ch-chart-share", "ch-table", "ch-total-row", "ch-contribution-row"]) {
      expect(html, id).toContain(`data-testid="${id}"`);
    }
  });
  it("an empty sheet shows the empty state with the plural noun in lower case, and nothing else", () => {
    const empty = { rows: [], notes: [] };
    expect(body(empty)).toContain("No channels in the Channel Cost file yet.");
    expect(body(empty, "dig")).toContain("No platforms in the Channel Cost file yet.");
    expect(body(empty, "press")).toContain("No newspapers / stations in the Channel Cost file yet.");
    expect(body(empty)).not.toContain("ch-card-fytd");
    expect(body(empty)).not.toContain("ch-table");
  });
});

describe("RowsSwitch", () => {
  /** The opening tag of the link with this text. */
  // The chosen link also holds the segmented control's sliding marker (an empty aria-hidden span): drop it first.
  const link = (html: string, text: string) => html.replace(/<span[^>]*data-slot="segment-marker"[^>]*><\/span>/g, "").split("</a>").find((a) => a.endsWith(`>${text}`))?.match(/<a [^>]*>/)?.[0] ?? "";
  const sw = (rows: "all" | "spend", key: ChannelKey = "elec") => {
    const view = channelView({ sheet: SHEET, fyStart: 2026, rows });
    return renderToStaticMarkup(<RowsSwitch sheetKey={key} view={view} rows={rows} />);
  };
  it("links All and With spend with their counts, the chosen one current", () => {
    const html = sw("all");
    expect(html).toContain('aria-label="Rows shown"');
    const all = link(html, "All (4)"), spend = link(html, "With spend (3)");
    expect(all).toContain('href="/channel/electronic"');
    expect(all).toContain('aria-current="page"');
    expect(spend).toContain('href="/channel/electronic?rows=spend"');
    expect(spend).not.toContain("aria-current");
    const dig = link(sw("spend", "dig"), "With spend (3)");
    expect(dig).toContain('href="/channel/digital?rows=spend"');
    expect(dig).toContain('aria-current="page"');
  });
  it("scrolls on its own on a phone", () => {
    expect(sw("all")).toMatch(/^<div class="max-w-full overflow-x-auto">/);
  });
});
