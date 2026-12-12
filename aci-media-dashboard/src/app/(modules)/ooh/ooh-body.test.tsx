import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { withoutPhoneMore } from "@/lib/test-support/table-html";
import { UnitValue } from "@/components/data/stat-card";
import type { FyRow } from "@/lib/ingest/readers/fy";
import type { OohSite } from "@/lib/ooh/site";
import { oohView, type OohInput } from "@/lib/pages/ooh";
import { OohAdminProvider, type OohAdminData } from "./admin/admin-context";
import { OohBody } from "./ooh-body";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./actions", () => ({ saveOohSiteAction: vi.fn() }));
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

/** The page holds the one admin provider (shared by the empty page and this body), so the body takes its admin state from it. */
const ADMIN_DATA: OohAdminData = { baseVersionId: 1, businesses: [], brandBusiness: [], sites: [] };
const render = (v = view(), admin = false) =>
  withoutPhoneMore(renderToStaticMarkup(<OohAdminProvider data={admin ? ADMIN_DATA : null}><OohBody view={v} /></OohAdminProvider>));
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
/** The chosen segmented link also holds the sliding marker, an empty aria-hidden span. */
const SEGMENT_MARKER = /<span[^>]*data-slot="segment-marker"[^>]*><\/span>/g;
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
    const links = [...picker.replace(SEGMENT_MARKER, "").matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[1].replace(/&amp;/g, "&"), m[2]]);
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

const rowsOf = (html: string) => [...html.matchAll(/<tr[^>]*>[\s\S]*?<\/tr>/g)].map((m) => m[0]);

describe("OohBody map card", () => {
  const html = render();
  const card = block(html, "ooh-map")!;

  it("titles the card and explains it", () => {
    expect(text(card)).toContain("OOH map · Bangladesh by division");
    expect(text(card)).toContain("Billboard sites entered in the dashboard, placed by their map pin. Click a division to zoom in; hover a pin for details.");
  });

  it("offers Sites | Cost FY as links that keep the FY, and the FY picker that keeps the metric", () => {
    const sw = block(card, "ooh-map-metric")!;
    const links = [...sw.replace(SEGMENT_MARKER, "").matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[1].replace(/&amp;/g, "&"), m[2]]);
    expect(links).toEqual([["/ooh?fy=2026", "Sites"], ["/ooh?fy=2026&metric=cost", "Cost FY"]]);
    expect(sw).toMatch(/aria-current="page"[^>]*>Sites</);
    const cost = block(render(view({ params: { fy: 2025, metric: "cost" } })), "ooh-map")!;
    expect(cost).toContain('href="/ooh?fy=2026&amp;metric=cost"');
  });

  it("draws the 8 divisions as focusable buttons with their site counts, and a pin per pinned site", () => {
    const labels = [...card.matchAll(/aria-label="([^"]+) division, ([^"]+)"/g)].map((m) => `${m[1]}: ${m[2]}`);
    expect(labels).toHaveLength(8);
    expect(labels).toContain("Dhaka: 1 site");
    expect(labels).toContain("Mymensingh: 1 site");
    expect(labels).toContain("Sylhet: 0 sites");
    expect(card.match(/data-testid="ooh-pin"/g)).toHaveLength(2);
    expect(card).toContain('aria-label="Trishal, ACI Pure Salt"');
    expect(card).toContain('aria-label="Gulshan, Savlon Soap"');
    expect(card).not.toContain("No billboard pins yet");
  });

  it("has the zoom buttons, the map title and the exact credit", () => {
    for (const l of ["Zoom in", "Zoom out", "Reset map"]) expect(card).toMatch(new RegExp(`<button[^>]*aria-label="${l}"`));
    // 32 px on a computer, 44 px touch targets on a phone.
    for (const l of ["Zoom in", "Zoom out", "Reset map"]) {
      const cls = /class="([^"]*)"/.exec(card.match(new RegExp(`<button[^>]*aria-label="${l}"[^>]*>`))![0])![1].split(" ");
      expect(cls, l).toEqual(expect.arrayContaining(["size-8", "max-sm:size-11"]));
    }
    expect(text(card)).toContain("BANGLADESH · 8 divisions");
    expect(text(card)).toContain("Boundaries: BBS / OCHA via geoBoundaries (CC BY 4.0)");
    // 10 px on a computer; 12 px, the text floor, on a phone.
    const credit = /<p[^>]*class="([^"]*)"[^>]*>Boundaries:/.exec(card)![1].split(" ");
    expect(credit).toEqual(expect.arrayContaining(["text-[10px]", "max-sm:text-xs"]));
  });

  it("says so when there are no pins", () => {
    expect(text(block(render(view({}, [C])), "ooh-map")!)).toContain("No billboard pins yet");
  });

  it("lists the divisions by site count (ties by name), zero as a dash, then the Total row", () => {
    const table = block(card, "ooh-division-table")!;
    const rows = rowsOf(table).map(cells);
    // By hand: Dhaka holds b (31000, all in Dec'26, live on 2 Dec); Mymensingh holds a (326094, 307 days in FY 2026-27, live).
    // The Total counts c too (no pin, 5000, no dates).
    const z = ["–", "–", "–", "–", "–", "–"];
    expect(rows).toEqual([
      ["Division", "Sites", "Live", "Contract (Mn)", "FY 2026-27 (Mn)", "Share", "Brands"],
      ["Dhaka", "1", "1", two(0.031), two(TOI_FY), `${Math.round((TOI_FY / TOTAL_FY) * 100)}%`, "Savlon Soap"],
      ["Mymensingh", "1", "1", two(0.326094), two(SALT_FY), `${Math.round((SALT_FY / TOTAL_FY) * 100)}%`, "ACI Pure Salt"],
      ...["Barishal", "Chattogram", "Khulna", "Rajshahi", "Rangpur", "Sylhet"].map((n) => [n, ...z]),
      ["Not on map", "1", "–", "0.01", "–", "–", ""],
      ["Total", "3", "2", two(0.362094), two(TOTAL_FY), "100%", ""],
    ]);
  });

  it("Not on map is a plain row before Total: no division button, and no row when every site is on the map", () => {
    const table = block(card, "ooh-division-table")!;
    const row = rowsOf(table).find((r) => cells(r)[0] === "Not on map")!;
    expect(row).not.toContain("<button");
    expect(row).not.toContain("aria-pressed");
    expect(table.indexOf(row)).toBeLessThan(table.indexOf(rowsOf(table).find((r) => cells(r)[0] === "Total")!));
    expect(rowsOf(block(render(view({}, [A, B])), "ooh-division-table")!).map((r) => cells(r)[0])).not.toContain("Not on map");
  });

  it("explains contract versus FY and names the site with no pin", () => {
    expect(text(card)).toContain(
      "Contract = full cost of the sites; FY 2026-27 = the part of each contract in that financial year (cost spread evenly by day). 1 site has no map pin yet: No pin",
    );
  });
});

describe("OohBody sites card", () => {
  it("shows All billboard sites with its counts and the sites table", () => {
    const card = block(render(), "ooh-sites")!;
    expect(text(card)).toContain("All billboard sites");
    expect(text(card)).toContain("3 sites · 2 on the map · click a location to see it on the map");
    expect(card).toContain('data-testid="ooh-sites-table"');
  });

  it("has a Columns button, and the table scope starts on the default hidden set while every column is still drawn", () => {
    const html = render();
    const card = block(html, "ooh-sites")!;
    expect(card).toMatch(/<button[^>]*data-testid="ooh-columns"[^>]*>Columns<\/button>/);
    const scope = card.match(/<div[^>]*data-testid="ooh-columns-scope"[^>]*>/)![0];
    expect(scope).toContain("oc-hide-sl oc-hide-size oc-hide-vendor oc-hide-period oc-hide-perMonth");
    const active = scope.match(/class="([^"]*)"/)![1].split(/\s+/).filter((c) => c.startsWith("oc-hide-"));
    expect(active).toEqual(["oc-hide-sl", "oc-hide-size", "oc-hide-vendor", "oc-hide-period", "oc-hide-perMonth"]);
    expect(active).not.toContain("oc-hide-status");
    expect(cells(rowsOf(block(html, "ooh-sites-table")!)[0])).toHaveLength(14);
  });

  it("has one row per site by SL, with Not on map for c and the Live pill for a", () => {
    const table = block(render(), "ooh-sites-table")!;
    expect(table).toMatch(/role="region"[^>]*aria-label="All billboard sites"|aria-label="All billboard sites"[^>]*role="region"/);
    const [head, ...rows] = rowsOf(table);
    expect(cells(head)).toEqual([
      "SL", "Photo", "Location", "Division", "Brand", "Size / format", "Vendor", "Business", "Status", "Period",
      "Contract cost (BDT)", "Per month", "FY 2026-27 (BDT)", "Map pin",
    ]);
    expect(rows).toHaveLength(3);
    const [b, a, c] = rows.map(cells);
    // a: 326094 / 365 × 365 / 12 = 27174.5 → 27,175 a month; its FY share 326094 / 365 × 307 = 274276.3.
    expect(a).toEqual([
      "2", "–", "Trishal", "Mymensingh", "ACI Pure Salt", "–", "–", "Salt", "Live", "2026-05-04 → 2027-05-03",
      "3,26,094", "27,175", "2,74,276", "View24.5826, 90.3948",
    ]);
    expect(b[2]).toBe("Gulshan");
    expect(b[8]).toBe("Live"); // 2026-12-01 to 2026-12-31 covers 2 Dec
    // Empty text shows a dash.
    expect(c).toEqual(["–", "–", "No pin", "Not on map", "Mystery", "–", "–", "–", "No dates", "–", "5,000", "no dates", "–", "Not on map"]);
    expect(rows[1]).toMatch(/>Live</);
    expect(rows[2]).not.toMatch(/>Live</);
  });

  it("shows Upcoming and Ended pills and No dates text in the Status cell; Period never says Live", () => {
    const U = site({ id: "u", location: "Soon", start: "2027-01-01", end: "2027-06-30" });
    const E = site({ id: "e", location: "Past", start: "2026-01-01", end: "2026-06-30" });
    const rows = rowsOf(block(render(view({}, [A, U, E, C])), "ooh-sites-table")!).slice(1);
    const by = (loc: string) => rows.find((r) => cells(r)[2].startsWith(loc))!;
    expect(by("Soon")).toMatch(/<span[^>]*>Upcoming<\/span>/);
    expect(by("Past")).toMatch(/<span[^>]*>Ended<\/span>/);
    expect(cells(by("No pin"))[8]).toBe("No dates");
    for (const r of rows) expect(cells(r)[9]).not.toContain("Live");
  });

  it("division pills take white text; map labels use the text colour that reads on the division colour", () => {
    const html = render();
    const rows = rowsOf(block(html, "ooh-sites-table")!);
    // Division pills always take white text, on a deeper shade where the map colour is too light (Sadril, 6 Dec 2026). Map labels keep the best-reading colour.
    expect(rows[2]).toMatch(/background-color:\s*#10837c;\s*color:\s*#ffffff/i);
    expect(rows[1]).toMatch(/background-color:\s*#a66616;\s*color:\s*#ffffff/i);
    expect(block(html, "ooh-map")!).toMatch(/fill="#0f172a"[^>]*paint-order="stroke"|paint-order="stroke"[^>]*fill="#0f172a"/);
    // Barishal's dark navy takes white text, outlined in near-black.
    const barishal = block(html, "ooh-map")!.match(/<text\b[^>]*>Barishal<\/text>/)?.[0];
    expect(barishal).toBeDefined();
    expect(barishal).toMatch(/\bfill="#ffffff"/);
    expect(barishal).toMatch(/\bstroke="#0f172a"/);
    expect(barishal).toMatch(/\bpaint-order="stroke"/);
  });

  it("leaves the sites card out when there are no sites, and keeps the map", () => {
    const html = render(view({}, []));
    expect(html).not.toContain('data-testid="ooh-sites"');
    expect(html).toContain('data-testid="ooh-map"');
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

  it("says under the bars how much credit they leave out, and says nothing without a credit", () => {
    // Brand Credit nets to -0.75 (-1 + 0.25), so it is no bar; the note shows its size.
    const html = render(view({ fy: { rows: [...FY_ROWS, row("Salt", "Brand Credit", "OOH", [-1, 0.25])], fyStart: 2026 } }));
    const bars = block(html, "ooh-bars")!;
    expect(bars.match(/data-testid="ooh-bar"/g)).toHaveLength(4);
    expect(text(bars)).toContain("Includes credits of 0.75 Mn not shown as bars.");
    expect(text(block(render(view({ fy: { rows: FY_ROWS, fyStart: 2026 } })), "ooh-bars")!)).not.toContain("credits");
  });

  it("when every OOH line is a credit, the bars card has no bars but still says how much credit there is", () => {
    const rows = [...FY_ROWS.filter((r) => r.med !== "OOH"), row("Salt", "Brand Credit", "OOH", [-1, 0.25])];
    const bars = block(render(view({ fy: { rows, fyStart: 2026 } })), "ooh-bars")!;
    expect(bars).not.toContain('data-testid="ooh-bar"');
    expect(text(bars)).toContain("No OOH spend for this business in FY 2026-27 so far.");
    expect(text(bars)).toContain("Includes credits of 0.75 Mn not shown as bars.");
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
  const v = view({ fy: { rows: FY_ROWS, fyStart: 2026 } });

  it("a viewer sees no editing control anywhere", () => {
    const html = render(v, false);
    // Buttons only zoom the map, show a site or open its pop-up; nothing edits.
    expect(html).not.toMatch(/<form|<input|<textarea/);
    expect(text(html)).not.toMatch(/\b(Edit|Delete|Upload|Paste|Add billboard|Set on map|Move pin)\b|\+ Photo/);
    expect(html).not.toContain('aria-label="Edit billboard sites"');
  });

  it("the admin gets the toolbar on the map card, + Photo for a site with no photo, and Edit on every row", () => {
    const html = render(v, true);
    const bar = block(html, "ooh-admin-toolbar")!;
    expect(bar).not.toBeNull();
    expect(block(html, "ooh-map")).toContain('data-testid="ooh-admin-toolbar"');
    expect(text(bar)).toBe("Upload master sheetPaste from ExcelAdd billboard");
    const table = block(html, "ooh-sites-table")!;
    expect(table.match(/>\+ Photo</g)).toHaveLength(3);
    for (const loc of ["Trishal", "Gulshan", "No pin"]) expect(table).toMatch(new RegExp(`<button[^>]*aria-label="Edit ${loc}"`));
    // The Edit column's hidden label is absolute: its cell must hold it, or it escapes the table's scroll box and a
    // phone page scrolls sideways (seen at 375 px).
    expect(table).toMatch(/<th[^>]*class="[^"]*\brelative\b[^"]*"[^>]*><span class="sr-only">Edit<\/span><\/th>/);
  });
  it("the admin gets Set on map for the site with no pin and Move pin for the pinned ones, in the Map pin column", () => {
    const table = block(render(v, true), "ooh-sites-table")!;
    const rows = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => cells(m[0]));
    const pinCell = (loc: string) => rows.find((r) => r[2] === loc)![13];
    expect(pinCell("No pin")).toBe("Not on mapSet on map");
    expect(pinCell("Trishal")).toBe("View24.5826, 90.3948Move pin");
    expect(pinCell("Gulshan")).toBe("View23.7900, 90.4100Move pin");
    expect(table).toMatch(/<button[^>]*aria-label="Set on map: No pin"/);
    expect(table).toMatch(/<button[^>]*aria-label="Move pin: Trishal"/);
  });
  it("a viewer's Map pin column has View and Not on map only", () => {
    const table = block(render(v, false), "ooh-sites-table")!;
    expect(text(table)).toContain("Not on map");
    expect(text(table)).not.toMatch(/Set on map|Move pin/);
  });
  it("the two FY pickers are separate navigation landmarks", () => {
    const html = render();
    expect(html.match(/aria-label="Financial year"/g)).toHaveLength(1);
    expect(html.match(/aria-label="Financial year, cost by month"/g)).toHaveLength(1);
  });
});
