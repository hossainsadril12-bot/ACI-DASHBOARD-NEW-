import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { UnitValue } from "@/components/data/stat-card";
import type { FyRow } from "@/lib/ingest/readers/fy";
import type { OohSite } from "@/lib/ooh/site";
import { oohView, type OohInput } from "@/lib/pages/ooh";
import { OohBody } from "./ooh-body";

vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));

// The 2.3 body only renders oohView; these check the markup contract on two hand-made sites (as the builder's tests),
// plus one site with a cost but no dates for the footnote. Hand-calculated figures are worked out here.

const site = (o: Partial<OohSite> & { id: string }): OohSite => ({
  sl: null, location: o.id, city: "", brand: "", size: "", start: "", end: "", cost: null, vendor: "", lat: null, lng: null, photos: [], ...o,
});
const BRANDS: Record<string, string> = { "aci pure salt": "salt", "savlon soap": "toiletries" };
const BUSINESSES = [{ slug: "toiletries", name: "Toiletries", hidden: false, names: [] }, { slug: "salt", name: "Salt", hidden: false, names: [] }];
const catalog: OohInput["catalog"] = {
  businesses: BUSINESSES,
  brandOf: (n) => (BRANDS[n.trim().toLowerCase()] ? { id: 1, name: n, businessSlug: BRANDS[n.trim().toLowerCase()], hidden: false, names: [] } : null),
  businessOf: (n) => BUSINESSES.find((b) => b.name.toLowerCase() === n.trim().toLowerCase()) ?? null,
};
const A = site({ id: "a", sl: 2, location: "Trishal", brand: "ACI Pure Salt", start: "2026-05-04", end: "2027-05-03", cost: 326094, lat: 24.5826, lng: 90.3948 });
const B = site({ id: "b", sl: 1, location: "Gulshan", brand: "Savlon Soap", start: "2026-12-01", end: "2026-12-31", cost: 31000, lat: 23.79, lng: 90.41 });
const C = site({ id: "c", location: "No pin", brand: "Mystery", cost: 5000 });
const view = (extra: Partial<OohInput> = {}, sites = [A, B, C]) =>
  oohView({ sites, catalog, business: null, fy: null, params: { fy: null, metric: "sites" }, today: "2026-12-02", ...extra });

const row = (biz: string, b: string, med: string, m: number[], py = 0): FyRow => ({ biz, b, med, m: [...m, ...Array(12 - m.length).fill(0)], py });
const FY_ROWS: FyRow[] = [
  row("Salt", "ACI Pure Salt", "OOH", [1, 2], 3),
  row("Toiletries", "Savlon Soap", "OOH", [0.5, 0.5], 1),
  row("Toiletries", "Leona", "OOH", [0.25, 0.25]),
  row("Salt", "Brand D", "OOH", [0.1, 0.1]),
  row("Salt", "ACI Pure Salt", "TV", [6, 6]),
];

const render = (v = view(), admin = false) => renderToStaticMarkup(<OohBody view={v} admin={admin} />);
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const block = (html: string, id: string) => {
  const m = html.match(new RegExp(`<(\\w+)[^>]*data-testid="${id}"[^>]*>`));
  if (!m) return null;
  const re = new RegExp(`<(/?)${m[1]}\\b[^>]*>`, "g");
  re.lastIndex = m.index!;
  let depth = 0;
  for (let x = re.exec(html); x; x = re.exec(html)) {
    depth += x[1] ? -1 : 1;
    if (!depth) return html.slice(m.index!, x.index + x[0].length);
  }
  return null;
};
const srOnly = (html: string) => [...html.matchAll(/<span class="sr-only">([^<]*)<\/span>/g)].map((m) => text(m[1]));
const cells = (rowHtml: string) => [...rowHtml.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((m) => text(m[1]));

// FY 2026-27 by hand: site a spreads 326094 over 365 days, 307 of them from 1 Jul 2026 to 3 May 2027; site b's
// 31000 all falls in Dec'26; site c has no dates, so it spreads nothing.
const SALT_FY = ((326094 / 365) * 307) / 1e6; // 0.274…
const TOI_FY = 31000 / 1e6;
const TOTAL_FY = SALT_FY + TOI_FY;
const two = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

describe("OohBody KPI cards", () => {
  it("prints five cards with their test ids and the builder's values", () => {
    const v = view();
    const html = render(v);
    expect(html.match(/data-testid="ooh-kpi-/g)).toHaveLength(5);
    const card = (id: string) => text(block(html, `ooh-kpi-${id}`)!);
    expect(card("sites")).toBe("Billboard sites32 on the map");
    expect(card("live")).toBe("Live today2period covers today");
    expect(card("fycost")).toBe(`Billboard cost FY 2026-27${two(TOTAL_FY)} BDT Mncontracts spread by day`);
    expect(card("spend")).toBe("OOH spend to date– BDT MnNo FY spend report yet");
    expect(card("share")).toBe("Share of total spend–No FY spend report yet");
    for (const k of v.kpis) expect(card(k.id)).toBe(`${k.label}${k.value}${k.unit ? ` ${k.unit}` : ""}${k.note}`);
  });

  it("sets a Mn figure's unit apart with the shared card value, as Home does", () => {
    const html = render();
    expect(block(html, "ooh-kpi-fycost")).toContain(renderToStaticMarkup(<UnitValue value={two(TOTAL_FY)} unit="BDT Mn" />));
    expect(block(html, "ooh-kpi-sites")).toContain(renderToStaticMarkup(<UnitValue value="3" unit={null} />));
  });
});

describe("OohBody billboard cost by month", () => {
  const html = render();
  const card = block(html, "ooh-cost-month")!;

  it("titles the card with the chosen FY and explains the spread", () => {
    expect(text(card)).toContain("Billboard cost by month · FY 2026-27");
    expect(text(card)).toContain("Each site's contract cost is spread evenly over its start–end period · BDT Mn · by business");
  });

  it("draws the twelve months, Jul to Jun, with Dec'26 holding a's 31 days and all of b", () => {
    expect(card.match(/data-testid="ooh-cost-chart-column"/g)).toHaveLength(12);
    const dec = srOnly(card).find((s) => s.startsWith("Dec'26"))!;
    const decSalt = ((326094 / 365) * 31) / 1e6;
    // Series in the Businesses list order (Toiletries, then Salt).
    expect(dec).toBe(`Dec'26: Toiletries ${two(TOI_FY)}, Salt ${two(decSalt)}, total ${two(decSalt + TOI_FY)} BDT Mn`);
  });

  it("lists the businesses with their FY cost and share, then the total at 100%", () => {
    const table = block(card, "ooh-cost-business")!;
    const rows = [...table.matchAll(/<tr[^>]*>[\s\S]*?<\/tr>/g)].map((m) => cells(m[0]));
    expect(rows).toEqual([
      ["Business", "FY 2026-27 (Mn)", "Share"],
      ["Toiletries", two(TOI_FY), `${Math.round((TOI_FY / TOTAL_FY) * 100)}%`],
      ["Salt", two(SALT_FY), `${Math.round((SALT_FY / TOTAL_FY) * 100)}%`],
      ["No business", "0.00", "0%"],
      ["Total", two(TOTAL_FY), "100%"],
    ]);
  });

  it("names the site whose cost cannot be spread in a footnote", () => {
    expect(text(card)).toContain("1 site has a cost but no valid start and end date, so it can't be spread over months: No pin");
  });

  it("offers the FYs the sites touch as links that keep the map metric", () => {
    const picker = block(render(view({ params: { fy: 2025, metric: "cost" } })), "ooh-cost-month")!;
    const links = [...picker.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[1].replace(/&amp;/g, "&"), m[2]]);
    expect(links).toEqual([["/ooh?fy=2026&metric=cost", "FY 2026-27"], ["/ooh?fy=2025&metric=cost", "FY 2025-26"]]);
    expect(picker).toMatch(/aria-current="page"[^>]*>FY 2025-26</);
    expect(text(picker)).toContain("Billboard cost by month · FY 2025-26");
    // On the default metric the link carries only the FY.
    expect(block(html, "ooh-cost-month")).toContain('href="/ooh?fy=2025"');
  });

  it("says so when nothing spreads into the chosen FY", () => {
    const empty = block(render(view({}, [C])), "ooh-cost-month")!;
    expect(text(empty)).toContain("No billboard cost in FY 2026-27");
    expect(empty).not.toContain('data-testid="ooh-cost-chart-column"');
  });
});

describe("OohBody sites card and the Task 6 parts", () => {
  it("shows All billboard sites with its counts and the sites table", () => {
    const card = block(render(), "ooh-sites")!;
    expect(text(card)).toContain("All billboard sites");
    expect(text(card)).toContain("3 sites · 2 on the map · click a location to see it on the map");
    expect(card).toContain('data-testid="ooh-sites-table-pending"');
  });

  it("leaves the sites card out when there are no sites, and keeps the map", () => {
    const html = render(view({}, []));
    expect(html).not.toContain('data-testid="ooh-sites"');
    expect(html).toContain('data-testid="ooh-map-pending"');
  });
});

describe("OohBody FY spend cards", () => {
  it("without an FY report both cards say so", () => {
    const html = render();
    expect(text(block(html, "ooh-spend-month")!)).toContain("No FY spend report yet");
    expect(text(block(html, "ooh-bars")!)).toContain("No FY spend report yet");
  });

  it("with the report: monthly stacks of the top brands and brand bars, each labelled with the report's FY", () => {
    const html = render(view({ fy: { rows: FY_ROWS, fyStart: 2026 } }));
    const month = block(html, "ooh-spend-month")!;
    expect(text(month)).toContain("Monthly OOH spend · FY 2026-27");
    expect(text(month)).toContain("BDT Mn · top 3 brands, rest grouped · FY media spend report");
    expect(srOnly(month)).toEqual([
      "Jul'26: ACI Pure Salt 1.00, Savlon Soap 0.50, Leona 0.25, Other brands 0.10, total 1.85 BDT Mn",
      "Aug'26: ACI Pure Salt 2.00, Savlon Soap 0.50, Leona 0.25, Other brands 0.10, total 2.85 BDT Mn",
    ]);
    expect(month).toMatch(/data-series="Other brands" class="[^"]*\bbg-gray-400\b/);
    const bars = block(html, "ooh-bars")!;
    expect(text(bars)).toContain("OOH spend by brand · FY 2026-27");
    expect(text(bars)).toContain("FY to date, BDT Mn");
    expect(bars.match(/data-testid="ooh-bar"/g)).toHaveLength(4);
    expect(srOnly(bars)[0]).toBe("ACI Pure Salt: 3.00, FY 2025-26: 3.00 Mn");
    expect(text(bars)).toContain("FY 2025-26: 1.00 Mn"); // Savlon Soap's last year
  });

  it("with the report but no OOH spend for this business, both cards say so", () => {
    const rows = FY_ROWS.filter((r) => r.biz === "Toiletries" || r.med === "TV");
    const html = render(view({ fy: { rows, fyStart: 2026 }, business: { slug: "salt", name: "Salt" } }));
    const msg = "No OOH spend for this business in FY 2026-27 so far.";
    expect(text(block(html, "ooh-spend-month")!)).toContain(msg);
    expect(text(block(html, "ooh-bars")!)).toContain(msg);
  });
});

describe("OohBody for viewers and the admin", () => {
  it("renders the same page either way: no edit controls in this slice", () => {
    const v = view({ fy: { rows: FY_ROWS, fyStart: 2026 } });
    expect(render(v, true)).toBe(render(v, false));
    expect(render(v, true)).not.toMatch(/<button|<form/);
  });
});
