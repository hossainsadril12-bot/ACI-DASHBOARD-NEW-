import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { withoutPhoneMore } from "@/lib/test-support/table-html";
import type { HomeMedium, HomeSnapshot, HomeView } from "@/lib/pages/home";
import { FigureValue, UnitValue } from "@/components/data/stat-card";
import type { HomeOoh } from "@/lib/pages/home-ooh";
import { phoneKeysAt } from "@/lib/test-support/phone-keys";
import { HomeBody } from "./home-body";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));

vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));

// The Home body only renders homeView; these check the markup contract.

const ATL: HomeSnapshot = {
  title: "ATL snapshot · Savlon Soap, Oct'26",
  sub: "Soap category, TG Female 25+",
  figures: [
    { label: "GRP", value: "120", raw: 0 },
    { label: "SOV", value: "30.0%", sub: "rank 2 of 3", raw: 0 },
    { label: "1+ reach", value: "50%", raw: 0 },
    { label: "CPRP", value: "20,000", raw: 0 },
  ],
  message: null,
  hasData: true,
};
const DIGITAL: HomeSnapshot = {
  title: "Digital snapshot · Toiletries and Hygiene, Sep'26",
  sub: "Meta, YouTube, TikTok · spend in BDT Mn (at BDT 110 per USD)",
  figures: [
    { label: "Spend", value: "0.33", unit: "BDT Mn", raw: 0 },
    { label: "Impressions", value: "9.0K", raw: 0 },
    { label: "Views", value: "4.5K", raw: 0 },
    { label: "Ads live", value: "1", raw: 0 },
  ],
  message: null,
  hasData: true,
};
const NO_ATL: HomeSnapshot = { title: "ATL snapshot", sub: "", figures: null, message: "No ATL data yet.", hasData: false };
const NO_DIGITAL: HomeSnapshot = { title: "Digital snapshot", sub: "", figures: null, message: "No digital data yet.", hasData: false };

const FY: NonNullable<HomeView["fy"]> = {
  fyLabel: "2026-27",
  lastFyLabel: "2025-26",
  spendToDate: 15.5,
  media: { TV: 9, Digital: 1.5, Print: 4, OOH: 1 },
  cards: [
    { id: "spend", label: "Spend to date", value: "15.50", unit: "BDT Mn", sub: "Jul'26 to Oct'26 · 4 of 12 months of FY 2026-27", raw: 0 },
    { id: "month", label: "Oct'26 spend", value: "4.00", unit: "BDT Mn", sub: "▲ 33% vs Sep'26", raw: 0 },
    { id: "lastfy", label: "FY 2025-26 full year", value: "1,215.00", unit: "BDT Mn", sub: "103% spent so far", raw: 0 },
    { id: "tv", label: "TV share of spend", value: "58%", unit: null, sub: "Digital 10% · Print 26% · OOH 6%", raw: 0 },
  ],
  shownMedia: ["TV", "Digital", "Print", "OOH"],
  monthly: [
    { label: "Jul'26", values: { TV: 1, Digital: 0.5, Print: 4, OOH: 0 }, total: 5.5 },
    { label: "Aug'26", values: { TV: 2, Digital: 0, Print: 0, OOH: 1 }, total: 3 },
  ],
  bars: { title: "Spend by business", sub: "FY to date, BDT Mn", items: [{ name: "Toiletries", value: 13.8 }, { name: "Hygiene", value: 1.7 }] },
  brands: [
    { brand: "Savlon Handwash", business: "Toiletries", TV: "8.30", Digital: "1.50", Print: "–", OOH: "–", fytd: "9.80", py: "10.00", pct: "98%", isNew: false, raw: { media: { TV: 8.3, Digital: 1.5, Print: 0, OOH: 0 }, fytd: 9.8, py: 10, pct: 0.98 } },
    { brand: "Lux", business: "Toiletries", TV: "–", Digital: "–", Print: "4.00", OOH: "–", fytd: "4.00", py: "–", pct: null, isNew: true, raw: { media: { TV: 0, Digital: 0, Print: 4, OOH: 0 }, fytd: 4, py: 0, pct: null } },
  ],
};
const WITH_OTHER: HomeMedium[] = ["TV", "Digital", "Print", "OOH", "Other"];
const VIEW: HomeView = { subline: "ACI Consumer Brands · all businesses · FY 2026-27, Jul'26 to Oct'26 reported · BDT Mn unless noted", fy: FY, atl: ATL, digital: DIGITAL };

const NO_OOH: HomeOoh = { title: "OOH snapshot", sub: "Billboard sites", hasData: false, message: null, figures: null, ending: null, endingAll: [], map: null };
const render = (view: HomeView = VIEW, admin = true, business: string | null = null) =>
  withoutPhoneMore(renderToStaticMarkup(<HomeBody view={view} ooh={NO_OOH} admin={admin} business={business} />));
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

describe("HomeBody cards", () => {
  it("prints the four cards with their test ids", () => {
    const html = render();
    const card = (id: string) => text(block(html, `home-card-${id}`)!);
    expect(card("spend")).toBe("Spend to date15.50 BDT MnJul'26 to Oct'26 · 4 of 12 months of FY 2026-27");
    expect(card("month")).toBe("Oct'26 spend4.00 BDT Mn▲ 33% vs Sep'26");
    expect(card("lastfy")).toBe("FY 2025-26 full year1,215.00 BDT Mn103% spent so far");
    expect(card("tv")).toBe("TV share of spend58%Digital 10% · Print 26% · OOH 6%");
  });

  it("sets the unit apart from the figure with the shared card value, as 2.4 and 5.1 to 5.4 do", () => {
    const lastfy = block(render(), "home-card-lastfy")!;
    expect(lastfy).toContain(renderToStaticMarkup(<UnitValue value="1,215.00" unit="BDT Mn" />));
    // A share has no unit, at the same size.
    const tv = block(render(), "home-card-tv")!;
    expect(tv).toContain(renderToStaticMarkup(<UnitValue value="58%" unit={null} />));
    expect(tv).not.toContain("BDT Mn<");
  });
});

describe("HomeBody monthly chart", () => {
  it("draws one stacked column per reported month in medium colours, the total above, a legend and sr-only text", () => {
    const chart = block(render(), "home-chart-monthly")!;
    expect(text(chart)).toContain("Monthly spend by media");
    expect(chart).toContain(">BDT Mn, reported months<");
    expect([...chart.matchAll(/data-testid="home-month-total"[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual(["5.50", "3.00"]);
    // Segments only for media with spend, bottom up in the order TV, Digital, Print, OOH.
    const cols = [...chart.matchAll(/data-testid="home-column"[\s\S]*?(?=data-testid="home-column"|data-testid="home-legend")/g)].map((m) => m[0]);
    expect(cols).toHaveLength(2);
    expect([...cols[0].matchAll(/data-medium="(\w+)"/g)].map((m) => m[1])).toEqual(["TV", "Digital", "Print"]);
    expect([...cols[1].matchAll(/data-medium="(\w+)"/g)].map((m) => m[1])).toEqual(["TV", "OOH"]);
    expect(cols[0]).toMatch(/data-medium="TV" class="[^"]*\bbg-teal-600\b/);
    expect(cols[0]).toMatch(/data-medium="Digital" class="[^"]*\bbg-rose-600\b/);
    expect(cols[0]).toMatch(/data-medium="Print" class="[^"]*\bbg-amber-500\b/);
    expect(cols[1]).toMatch(/data-medium="OOH" class="[^"]*\bbg-sky-600\b/);
    expect(srOnly(chart)).toEqual(["Jul'26: TV 1.00, Digital 0.50, Print 4.00, total 5.50 BDT Mn", "Aug'26: TV 2.00, OOH 1.00, total 3.00 BDT Mn"]);
    const legend = block(chart, "home-legend")!;
    expect([...legend.matchAll(/<li[^>]*>[\s\S]*?<\/li>/g)].map((m) => text(m[0]))).toEqual(["TV", "Digital", "Print", "OOH"]);
  });

  it("draws Other in gray-400 after OOH, in the legend, only when the builder shows it", () => {
    const fy = { ...FY, shownMedia: WITH_OTHER, monthly: [{ label: "Jul'26", values: { TV: 1, Digital: 0, Print: 0, OOH: 0, Other: 0.5 }, total: 1.5 }] };
    const chart = block(render({ ...VIEW, fy }), "home-chart-monthly")!;
    expect(chart).toMatch(/data-medium="Other" class="[^"]*\bbg-gray-400\b/);
    expect([...chart.matchAll(/data-medium="(\w+)"/g)].map((m) => m[1])).toEqual(["TV", "Other"]);
    expect(text(block(chart, "home-legend")!)).toBe("TVDigitalPrintOOHOther");
    expect(srOnly(chart)).toEqual(["Jul'26: TV 1.00, Other 0.50, total 1.50 BDT Mn"]);
  });

  it("says no months are reported instead of drawing columns, with no legend", () => {
    const chart = block(render({ ...VIEW, fy: { ...FY, monthly: [] } }), "home-chart-monthly")!;
    expect(chart).not.toContain('data-testid="home-column"');
    expect(text(chart)).toContain("No months reported yet");
    expect(chart).not.toContain('data-testid="home-legend"');
  });
});

describe("HomeBody bars", () => {
  it("prints the builder's title, sub and bars, biggest first, beside the chart", () => {
    const html = render();
    const bars = block(html, "home-bars")!;
    expect(text(bars)).toContain("Spend by business");
    expect(bars).toContain(">FY to date, BDT Mn<");
    expect(srOnly(bars)).toEqual(["Toiletries: 13.80", "Hygiene: 1.70"]);
    expect(block(html, "home-chart-monthly")).toMatch(/^<div[^>]*class="[^"]*\blg:col-span-3\b/);
  });

  it("reads in dark mode: themed column totals, bar names with a dark pair, muted bar tracks", () => {
    const html = render();
    const totals = [...block(html, "home-chart-monthly")!.matchAll(/<span data-testid="home-month-total" class="([^"]*)"/g)].map((m) => m[1]);
    expect(totals.length).toBeGreaterThan(0);
    for (const c of totals) expect(c).toMatch(/(^|\s)text-foreground(\s|$)/);
    const bars = block(html, "home-bars")!;
    const names = [...bars.matchAll(/<span class="([^"]*)">(Toiletries|Hygiene)<\/span>/g)].map((m) => m[1]);
    expect(names).toHaveLength(2);
    for (const c of names) expect(c).toMatch(/\bdark:text-foreground\b/);
    const tracks = [...bars.matchAll(/<div class="mt-1\.5 h-2 rounded-full ([^"]*)"/g)].map((m) => m[1]);
    expect(tracks).toEqual(["bg-muted", "bg-muted"]);
  });

  it("leaves the bars card out when there are no bars, and the chart takes the full width", () => {
    const html = render({ ...VIEW, fy: { ...FY, bars: { ...FY.bars, items: [] } } });
    expect(html).not.toContain('data-testid="home-bars"');
    expect(html).not.toContain("lg:col-span-2");
    const chart = block(html, "home-chart-monthly")!;
    expect(chart).toMatch(/^<div[^>]*class="[^"]*\blg:col-span-5\b/);
    expect(chart).not.toMatch(/^<div[^>]*class="[^"]*\blg:col-span-3\b/);
  });
});

describe("HomeBody snapshots", () => {
  it("prints the ATL snapshot's title, sub, four figures and a 40px link to 2.1", () => {
    const atl = block(render(), "home-atl")!;
    expect(text(atl)).toContain("ATL snapshot · Savlon Soap, Oct'26");
    expect(text(atl)).toContain("Soap category, TG Female 25+");
    expect(atl.match(/data-testid="home-figure"/g)).toHaveLength(4);
    expect(text(atl)).toContain("GRP120SOV30.0%rank 2 of 31+ reach50%CPRP20,000");
    const link = atl.match(/<a [^>]*href="\/atl"[^>]*>[^<]*<\/a>/)?.[0] ?? "";
    expect(text(link)).toBe("Open ATL Media Performance");
    expect(link).toMatch(/\bmin-h-10\b/);
    expect(link).toMatch(/\bmax-sm:min-h-11\b/);
  });

  it("prints the Digital snapshot and a 40px link to 2.2", () => {
    const dg = block(render(), "home-digital")!;
    expect(text(dg)).toContain("Digital snapshot · Toiletries and Hygiene, Sep'26");
    expect(text(dg)).toContain("Meta, YouTube, TikTok · spend in BDT Mn (at BDT 110 per USD)");
    expect(text(dg)).toContain("Spend0.33 BDT MnImpressions9.0KViews4.5KAds live1");
    // The figure and its unit apart, so "BDT Mn" never wraps on its own line inside the figure.
    expect(dg).toContain(renderToStaticMarkup(<FigureValue value="0.33" unit="BDT Mn" />));
    const link = dg.match(/<a [^>]*href="\/digital-performance"[^>]*>[^<]*<\/a>/)?.[0] ?? "";
    expect(text(link)).toBe("Open Digital Media Performance");
    expect(link).toMatch(/\bmin-h-10\b/);
    expect(link).toMatch(/\bmax-sm:min-h-11\b/);
  });

  it("prints the message in place of the figures", () => {
    const html = render({ ...VIEW, atl: { title: "ATL snapshot · Freedom, Oct'26", sub: "", figures: null, message: "No Freedom activity this month.", hasData: true } });
    const atl = block(html, "home-atl")!;
    expect(text(atl)).toContain("No Freedom activity this month.");
    expect(atl).not.toContain('data-testid="home-figure"');
    expect(atl).toContain('href="/atl"');
  });
});

describe("HomeBody brand table", () => {
  it("lists the heads, the brands, a dash for zero cells and a new tag, in a 640px scroller with a sticky header", () => {
    const table = block(render(), "home-brands")!;
    expect(text(table)).toContain("Brand spend, FY to date");
    expect(text(table)).toContain("BDT Mn · % of FY 2025-26 compares spend so far with the full last year");
    expect(table).toMatch(/class="[^"]*max-h-\[640px\][^"]*overflow-auto/);
    const heads = [...table.matchAll(/<th\s[^>]*>([\s\S]*?)<\/th>/g)];
    expect(heads.map((m) => text(m[1]))).toEqual(["Brand", "Business", "TV", "Digital", "Print", "OOH", "FY to date", "FY 2025-26 full year", "% of FY 2025-26"]);
    for (const h of heads) {
      const cls = h[0].match(/class="([^"]*)"/)![1].split(" ");
      expect(cls).toEqual(expect.arrayContaining(["sticky", "top-0"]));
    }
    const rows = [...table.matchAll(/<tr [^>]*data-testid="home-brand-row"[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1])));
    expect(rows).toEqual([
      ["Savlon Handwash", "Toiletries", "8.30", "1.50", "–", "–", "9.80", "10.00", "98%"],
      ["Lux", "Toiletries", "–", "–", "4.00", "–", "4.00", "–", "new"],
    ]);
    expect(table).toMatch(/<span class="[^"]*"[^>]*>new<\/span>/);
  });

  it("adds the Other column after OOH only when the builder shows it", () => {
    const fy = { ...FY, shownMedia: WITH_OTHER, brands: [{ ...FY.brands[0], Other: "1.50" }] };
    const table = block(render({ ...VIEW, fy }), "home-brands")!;
    expect([...table.matchAll(/<th\s[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(m[1])).slice(2, 7)).toEqual(["TV", "Digital", "Print", "OOH", "Other"]);
    expect([...table.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1]))[6]).toBe("1.50");
  });

  it("phone cards show business, FY to date, last FY full year and % of last FY, wherever the media columns end", () => {
    expect(phoneKeysAt(render(), "home-brands")).toBe("1,6,7,8");
    expect(phoneKeysAt(render({ ...VIEW, fy: { ...FY, shownMedia: WITH_OTHER } }), "home-brands")).toBe("1,7,8,9");
  });

  it("says there is no spend for the business when it has no brand", () => {
    const table = block(render({ ...VIEW, fy: { ...FY, brands: [] } }, true, "Food & Beverage"), "home-brands")!;
    expect(text(table)).toContain("No spend for Food & Beverage in FY 2026-27 yet.");
    expect(table).not.toContain("<table");
  });

  it("says this selection under All businesses when there is no brand", () => {
    const table = block(render({ ...VIEW, fy: { ...FY, brands: [] } }, true, null), "home-brands")!;
    expect(text(table)).toContain("No spend for this selection in FY 2026-27 yet.");
  });

  it("renders names from the files as text, never as markup", () => {
    const fy = { ...FY, brands: [{ ...FY.brands[0], brand: "<img src=x onerror=alert(1)>", business: "<b>Biz</b>" }] };
    const html = render({ ...VIEW, fy, atl: { ...ATL, sub: "<i>TG</i>" } });
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>Biz</b>");
    expect(html).not.toContain("<i>TG</i>");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });
});

describe("HomeBody without FY data", () => {
  const empty: HomeView = { subline: "ACI Consumer Brands · all businesses · BDT Mn unless noted", fy: null, atl: ATL, digital: DIGITAL };

  it("shows No data yet naming the CB Media Spent Report, with the admin's link to its card", () => {
    const html = render(empty);
    expect(text(html)).toContain("No data yet");
    expect(text(html)).toContain("This page needs the CB Media Spent Report file.");
    expect(html).toContain('href="/data-entry#card-fy"');
    for (const id of ["home-card-spend", "home-card-month", "home-card-lastfy", "home-card-tv", "home-chart-monthly", "home-bars", "home-brands"]) {
      expect(html, id).not.toContain(`data-testid="${id}"`);
    }
  });

  it("gives a viewer no upload link", () => {
    const html = render(empty, false);
    expect(html).not.toContain("/data-entry#card-fy");
    expect(text(html)).toContain("Not uploaded yet. The admin uploads it in Data Entry.");
  });

  it("still shows the ATL and Digital snapshots when their data exists, and hides them when it does not", () => {
    const html = render(empty);
    expect(html).toContain('data-testid="home-atl"');
    expect(html).toContain('data-testid="home-digital"');
    const none = render({ ...empty, atl: NO_ATL, digital: NO_DIGITAL });
    expect(none).not.toContain('data-testid="home-atl"');
    expect(none).not.toContain('data-testid="home-digital"');
    const one = render({ ...empty, atl: NO_ATL });
    expect(one).not.toContain('data-testid="home-atl"');
    expect(one).toContain('data-testid="home-digital"');
  });

  it("reads whether a snapshot has data from its hasData flag, not its title", () => {
    const html = render({ ...empty, atl: { ...ATL, hasData: false }, digital: { ...NO_DIGITAL, title: "Digital snapshot · X", hasData: false } });
    expect(html).not.toContain('data-testid="home-atl"');
    expect(html).not.toContain('data-testid="home-digital"');
    expect(render({ ...empty, atl: { ...NO_ATL, hasData: true } })).toContain('data-testid="home-atl"');
  });

  it("keeps the snapshots with their messages when FY data exists", () => {
    const html = render({ ...VIEW, atl: NO_ATL, digital: NO_DIGITAL });
    expect(text(block(html, "home-atl")!)).toContain("No ATL data yet.");
    expect(text(block(html, "home-digital")!)).toContain("No digital data yet.");
  });
});
