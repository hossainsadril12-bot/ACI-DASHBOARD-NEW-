import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DCOLS } from "@/lib/ingest/readers/digital";
import { digitalView, type DigitalParams } from "@/lib/pages/digital";
import { SOURCES, T, ad, brandOf, data } from "@/lib/pages/digital-test-data";
import { DigitalControls } from "./controls";
import { DigitalPage } from "./digital-page";
import { hiddenValue, renderSpied } from "@/lib/test-support/form-select-spy";
import { phoneKeysAt } from "@/lib/test-support/phone-keys";

vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule());
vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));

// Links drawn plainly, showing their prefetch.
vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));

// The 2.2 components only render digitalView; these check the markup contract.

const P = (p: Partial<DigitalParams> = {}): DigitalParams => ({ platform: "all", brand: null, month: null, tab: null, all: false, ...p });
const view = (p: Partial<DigitalParams> = {}, business: { slug: string; name: string } | null = null, sources = SOURCES) =>
  digitalView({ sources, brandOf, business, params: P(p) });
const render = (v = view()) => renderToStaticMarkup(<DigitalPage view={v} />);
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const byTestId = (html: string, id: string) => {
  const m = html.match(new RegExp(`<(\\w+)[^>]*data-testid="${id}"[^>]*>`));
  if (!m) return null;
  // the element up to its matching close tag (same tag name, nesting counted)
  const start = m.index!;
  const re = new RegExp(`<(/?)${m[1]}\\b[^>]*>`, "g");
  re.lastIndex = start;
  let depth = 0;
  for (let x = re.exec(html); x; x = re.exec(html)) {
    depth += x[1] ? -1 : 1;
    if (!depth) return html.slice(start, x.index + x[0].length);
  }
  return html.slice(start);
};

describe("DigitalControls", () => {
  it("is one GET form to /digital-performance with Platform, Brand and Month selects and a 40px Show button", () => {
    const r = renderSpied(() => renderToStaticMarkup(<DigitalControls view={view({ platform: "Meta", brand: "Savlon Soap", month: "2026-08" })} />));
    const html = r.html;
    expect(html).toMatch(/<form[^>]*action="\/digital-performance"/);
    expect(html).not.toMatch(/method="post"/i);
    expect(html).not.toContain("<select");
    const opts = (name: string) => r.options(name).map(([v, l]) => [v, hiddenValue(html, name) === v, String(l)]);
    expect(opts("platform")).toEqual([["all", false, "All platforms"], ["Meta", true, "Meta"], ["YouTube", false, "YouTube"], ["TikTok", false, "TikTok"]]);
    expect(opts("brand")).toEqual([["", false, "All brands"], ["Freedom Sanitary Napkin", false, "Freedom Sanitary Napkin"], ["Savlon Soap", true, "Savlon Soap"], ["SkinZen Shower Gel", false, "SkinZen Shower Gel"]]);
    expect(opts("month")).toEqual([["", false, "All months"], ["2026-07", false, "Jul'26"], ["2026-08", true, "Aug'26"], ["2026-09", false, "Sep'26"]]);
    expect([...html.matchAll(/<button[^>]*data-slot="select-trigger"[^>]*class="[^"]*\bh-10\b/g)]).toHaveLength(3);
    for (const label of ["Platform", "Brand", "Month"]) expect(html).toMatch(new RegExp(`<label[^>]*>\s*${label}\s*<button[^>]*aria-label="${label}"`));
    expect(html).toMatch(/<button type="submit" class="[^"]*\bh-10\b[^"]*">Show<\/button>/);
  });
});

describe("DigitalPage: cards and charts", () => {
  it("prints the five cards with their test ids", () => {
    const html = render();
    const card = (id: string) => text(byTestId(html, `dg-card-${id}`)!);
    expect(card("spend")).toBe("Spend$52,0007 ads / placements");
    expect(card("imp")).toBe("Impressions40.0KCPM $1,300.00");
    expect(card("reach")).toBe("Reach4.3Kadded across ads, not de-duplicated");
    expect(card("views")).toBe("Video views11.5KCPV $4.0000");
    expect(card("clicks")).toBe("Clicks104CTR 0.26% · CPC $500.000");
  });

  it("draws spend by month and platform as stacked columns, with short totals, a legend and screen reader text", () => {
    const chart = byTestId(render(), "dg-chart-monthly")!;
    expect(chart).toContain("Spend by month and platform");
    expect(chart).toContain(">USD<");
    expect([...chart.matchAll(/data-testid="dg-month-total"[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual(["$37K", "$12K", "$3.0K"]);
    expect([...chart.matchAll(/data-platform="(\w+)"/g)].map((m) => m[1])).toEqual(["Meta", "YouTube", "Meta", "TikTok"]); // only segments with spend
    expect(chart).toMatch(/data-platform="Meta"[^>]*class="[^"]*\bbg-sky-600\b/);
    expect(chart).toMatch(/data-platform="YouTube"[^>]*class="[^"]*\bbg-rose-600\b/);
    expect(chart).toMatch(/data-platform="TikTok"[^>]*class="[^"]*\bbg-gray-800\b/);
    // TikTok's near-black is a light grey on the dark card, so it reads as a filled segment, not an empty box; no edge.
    expect(chart).toMatch(/data-platform="TikTok"[^>]*class="[^"]*\bdark:bg-gray-300\b/);
    expect(chart).not.toMatch(/data-platform="TikTok"[^>]*class="[^"]*\bdark:bg-gray-800\b/);
    expect(chart).not.toMatch(/data-platform="\w+"[^>]*class="[^"]*\bring-/);
    expect(text(chart)).toContain("Jul'26: Meta $30,000, YouTube $7,000, total $37,000");
    expect(chart).toMatch(/<span class="sr-only">Jul&#x27;26: Meta/);
    const legend = chart.match(/<ul[^>]*data-testid="dg-legend"[\s\S]*?<\/ul>/)![0];
    expect(text(legend)).toBe("MetaYouTubeTikTok");
    expect(legend).toMatch(/<span class="[^"]*\bbg-gray-800 dark:bg-gray-300\b[^"]*"[^>]*><\/span><span>TikTok/);
    // a focusable region, so a keyboard can scroll it on a phone
    expect(chart).toMatch(/tabindex="0" role="region" aria-label="Spend by month and platform"/);
  });

  it("bars by business when All, by brand for one business, biggest first", () => {
    const all = byTestId(render(), "dg-bars")!;
    expect(all).toContain("Spend by business");
    expect([...all.matchAll(/data-testid="dg-bar"[^>]*>[\s\S]*?<span class="sr-only">([^<]+)</g)].map((m) => m[1])).toEqual(["Toiletries: $32,000", "Hygiene: $20,000"]);
    const one = byTestId(render(view({}, { slug: "toiletries-biz", name: "Toiletries" })), "dg-bars")!;
    expect(one).toContain("Spend by brand");
    expect(one).toContain("USD, current filters");
    expect(text(one)).toContain("SkinZen Shower Gel$21,000");
  });
});

describe("DigitalPage: ad table", () => {
  it("phone cards show month, content type, impressions, views and spend, found by each platform's own headings", () => {
    expect(phoneKeysAt(render(view({ tab: "Meta" })), "dg-table")).toBe("1,2,6,8,22");
    expect(phoneKeysAt(render(view({ tab: "YouTube" })), "dg-table")).toBe("1,2,5,7,18");
    expect(phoneKeysAt(render(view({ tab: "TikTok" })), "dg-table")).toBe("1,2,6,8,18");
  });

  it("shows the chosen table with his headings, a sticky header and a 640px scroll box", () => {
    const html = render();
    const t = byTestId(html, "dg-table")!;
    expect(t).toMatch(/data-platform="Meta"/);
    expect(html).toContain("Meta (Facebook &amp; Instagram) · ads data");
    expect(html).toContain("Same headings as the sheet · 5 of 5 rows · 23 columns, choose them with Columns");
    const heads = [...t.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(m[1]));
    expect(heads).toEqual(DCOLS.Meta);
    expect(t).toMatch(/<th[^>]*class="[^"]*\bsticky\b[^"]*\btop-0\b/);
    expect(html).toMatch(/<div[^>]*class="[^"]*\bmax-h-\[640px\][^"]*\boverflow-auto\b[^"]*"[^>]*>\s*<table[^>]*data-testid="dg-table"/);
  });

  it("bold brand with the business under it when Business is All; not for one business", () => {
    const rows = [...byTestId(render(), "dg-table")!.matchAll(/<tr[^>]*data-testid="dg-row"[\s\S]*?<\/tr>/g)].map((m) => m[0]);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatch(/<span class="[^"]*\bfont-semibold\b[^"]*">SkinZen Shower Gel<\/span><span class="[^"]*">Toiletries<\/span>/);
    const one = byTestId(render(view({}, { slug: "toiletries-biz", name: "Toiletries" })), "dg-table")!;
    expect(one).toContain(">SkinZen Shower Gel</span>");
    expect(one).not.toContain(">Toiletries</span>");
  });

  it("links only http(s) content in a new tab, with noopener noreferrer", () => {
    const t = byTestId(render(), "dg-table")!;
    const links = [...t.matchAll(/<a [^>]*>[^<]*<\/a>/g)].map((m) => m[0]);
    expect(links).toHaveLength(4); // the javascript: row is text
    expect(links[0]).toBe('<a href="https://www.facebook.com/reel/1" target="_blank" rel="noopener noreferrer" title="https://www.facebook.com/reel/1" class="inline-flex min-h-10 items-center text-primary underline-offset-2 hover:underline">https://www.facebook.com/ree…</a>');
    expect(t).not.toMatch(/href="javascript/i);
    expect(t).toContain('<span title="javascript:alert(1)">javascript:alert(1)</span>');
  });

  it("ends with a Total row and the footnote", () => {
    const html = render();
    const total = byTestId(html, "dg-total-row")!;
    const cells = [...total.matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map((m) => m[1]);
    expect(cells[0]).toBe("Total");
    expect(cells[DCOLS.Meta.indexOf("Spent (USD)")]).toBe("$42,000.00");
    expect(cells[DCOLS.Meta.indexOf("CPM")]).toBe("");
    expect(html).toContain("Total row adds spend and count columns only; rates (CPM, CPV, CTR, frequency) aren&#x27;t added up.");
  });

  it("tabs pick the table when Platform is All, as 40px links keeping the filters", () => {
    const html = render(view({ brand: "Savlon Soap", tab: "TikTok" }));
    const nav = html.match(/<nav aria-label="Ads table"[\s\S]*?<\/nav>/)![0];
    expect([...nav.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)</g)].map((m) => [m[1].replace(/&amp;/g, "&"), m[2]])).toEqual([
      ["/digital-performance?brand=Savlon%20Soap&tab=Meta#dg-ads", "Meta (2)"],
      ["/digital-performance?brand=Savlon%20Soap&tab=YouTube#dg-ads", "YouTube (0)"],
      ["/digital-performance?brand=Savlon%20Soap&tab=TikTok#dg-ads", "TikTok (1)"],
    ]);
    expect(nav).toMatch(/aria-current="page"[^>]*>TikTok \(1\)/);
    expect(html).toMatch(/<div class="[^"]*overflow-x-auto"><nav aria-label="Ads table"/);
    expect(byTestId(html, "dg-table")).toMatch(/data-platform="TikTok"/);
    // one platform chosen: no tabs, that platform's table
    const meta = render(view({ platform: "YouTube" }));
    expect(meta).not.toContain('aria-label="Ads table"');
    expect(byTestId(meta, "dg-table")).toMatch(/data-platform="YouTube"/);
  });

  it("says when a table has no rows", () => {
    const html = render(view({ brand: "Savlon Soap", tab: "YouTube" }));
    expect(html).toContain("No YouTube rows for these filters.");
    expect(byTestId(html, "dg-table")).toBeNull();
    expect(byTestId(html, "dg-total-row")).toBeNull();
  });

  it("shows the first 50 rows with a Show all link, and Show first 50 back", () => {
    const many = [{ slug: "t", name: "T", data: data(Array.from({ length: 51 }, (_, i) => ad("Meta", T, { b: "A", m: "2026-07", spend: i + 1 }))) }];
    const cut = render(view({}, null, many));
    expect(cut.match(/data-testid="dg-row"/g)).toHaveLength(50);
    const show = cut.match(/<a [^>]*data-testid="dg-show-all"[^>]*>[^<]*<\/a>/)![0];
    expect(show).toContain('href="/digital-performance?all=1#dg-ads"');
    expect(show).toMatch(/class="[^"]*\bh-10\b/);
    expect(text(show)).toBe("Show all 51 rows");
    const all = render(view({ all: true }, null, many));
    expect(all.match(/data-testid="dg-row"/g)).toHaveLength(51);
    expect(text(all.match(/<a [^>]*data-testid="dg-show-all"[^>]*>[^<]*<\/a>/)![0])).toBe("Show first 50");
    expect(all).toContain('href="/digital-performance#dg-ads"');
    expect(render()).not.toContain('data-testid="dg-show-all"');
  });

  it("has no em dash, and the only en dash is the empty-value marker", () => {
    // A rate with a 0 denominator shows the marker: no views and no clicks.
    const blank = view({}, null, [{ slug: "z", name: "Z", data: data([ad("Meta", "Z", { b: "A", m: "2026-07", spend: 5, imp: 100 })]) }]);
    for (const html of [render(), render(blank)]) {
      expect(text(html)).not.toMatch(/—/);
      // Each en dash stands alone (between spaces or tags), never inside a word or a range like "Jul–Aug".
      expect(html.replace(/(?<=^|[\s>])–(?=[\s<]|$)/g, "")).not.toMatch(/–/);
    }
    expect(text(render(blank))).toContain("CPV –");
  });
});
