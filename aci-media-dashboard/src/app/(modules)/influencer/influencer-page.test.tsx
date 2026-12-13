import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { withoutPhoneMore } from "@/lib/test-support/table-html";
import type { PlatformChoice } from "@/lib/pages/digital";
import { SOURCES, T, ad, brandOf, data } from "@/lib/pages/digital-test-data";
import { influencerView } from "@/lib/pages/influencer";
import { UnitValue } from "@/components/data/stat-card";
import { phoneKeysAt } from "@/lib/test-support/phone-keys";
import { InfluencerPage, PlatformLinks } from "./influencer-page";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));

vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));

// The 2.4 components only render influencerView; these check the markup contract.

const view = (platform: PlatformChoice = "all", more: Partial<Parameters<typeof influencerView>[0]> = {}) =>
  influencerView({ sources: SOURCES, brandOf, business: null, platform, rate: 123, ...more });
const render = (v = view()) => withoutPhoneMore(renderToStaticMarkup(<InfluencerPage view={v} />));
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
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

describe("PlatformLinks", () => {
  it("is a segmented control of 40px links with platform=", () => {
    const html = renderToStaticMarkup(<PlatformLinks platform="YouTube" />);
    expect(html).toMatch(/^<div class="[^"]*overflow-x-auto"><nav aria-label="Platform"/);
    expect([...html.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2]])).toEqual([
      ["/influencer", "All platforms"], ["/influencer?platform=Meta", "Meta"], ["/influencer?platform=YouTube", "YouTube"], ["/influencer?platform=TikTok", "TikTok"],
    ]);
    expect(html.match(/<a [^>]*aria-current="page"[^>]*>/g)).toEqual([expect.stringContaining('href="/influencer?platform=YouTube"')]);
    expect(renderToStaticMarkup(<PlatformLinks platform="all" />).match(/<a [^>]*aria-current="page"[^>]*>/g)).toEqual([expect.stringContaining('href="/influencer"')]);
  });
});

describe("InfluencerPage", () => {
  it("phone cards show platform, month, spend, reach and views under the brand", () => {
    expect(phoneKeysAt(render(), "inf-table")).toBe("1,2,4,5,6");
  });

  it("prints the five cards with their test ids", () => {
    const html = render();
    const card = (id: string) => text(block(html, `inf-card-${id}`)!);
    expect(card("spend")).toBe("Spend2.71 BDT Mn4 influencer posts boosted");
    expect(card("views")).toBe("Video views10.0KCPV ৳246.00");
    expect(card("imp")).toBe("Impressions29.0KCPM ৳93,310.34");
    expect(card("eng")).toBe("Engagements300Meta post engagements");
    expect(card("clicks")).toBe("Clicks70CTR 0.24%");
    // Spend's figure and BDT Mn apart with the shared card value, as Home and 5.1 to 5.4 do; a count as 2.2 prints it.
    expect(block(html, "inf-card-spend")).toContain(renderToStaticMarkup(<UnitValue value="2.71" unit="BDT Mn" />));
    expect(block(html, "inf-card-views")).toMatch(/tabular-nums md:text-\[28px\]">10\.0K<\/p>/);
  });

  it("draws spend by month and platform in BDT Mn, and spend by brand", () => {
    const html = render();
    const chart = block(html, "inf-chart-monthly")!;
    expect(chart).toContain(">BDT Mn<");
    expect([...chart.matchAll(/data-testid="inf-month-total"[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual(["2.09", "0.25", "0.37"]);
    expect(text(chart)).toContain("Jul'26: Meta 1.23, YouTube 0.86, total 2.09 BDT Mn");
    const bars = block(html, "inf-bars")!;
    expect(bars).toContain("Spend by brand");
    expect(bars).toContain(">BDT Mn<");
    expect([...bars.matchAll(/<span class="sr-only">([^<]+)</g)].map((m) => m[1])).toEqual(["SkinZen Shower Gel: 2.09", "Savlon Soap: 0.62"]);
  });

  it("lists the posts sorted by spend, with his headings, in a 640px scroll box with a sticky header", () => {
    const html = render();
    const t = block(html, "inf-table")!;
    expect(html).toContain("Influencer posts");
    expect(html).toContain("Sorted by spend");
    expect([...t.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((m) => m[1])).toEqual(["Brand", "Platform", "Month", "Content", "Spend (BDT Mn)", "Reach", "Views", "CPV", "CTR"]);
    expect(t).toMatch(/<th[^>]*class="[^"]*\bsticky\b[^"]*\btop-0\b/);
    expect(html).toMatch(/<div[^>]*class="[^"]*\bmax-h-\[640px\][^"]*\boverflow-auto\b[^"]*"[^>]*>\s*<table[^>]*data-testid="inf-table"/);
    const rows = [...t.matchAll(/<tr[^>]*data-testid="inf-row"[\s\S]*?<\/tr>/g)].map((m) => [...m[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1])));
    expect(rows).toEqual([
      ["SkinZen Shower Gel", "Facebook", "Jul'26", "Influencer Reel", "1.23", "1.0K", "2.0K", "৳615.00", "0.50%"],
      ["SkinZen Shower Gel", "YouTube", "Jul'26", "Influencer Content 11 Sec", "0.86", "700", "3.5K", "৳246.00", "0.20%"],
      ["Savlon Soap", "TikTok", "Sep'26", "Reel influencer", "0.37", "900", "4.5K", "৳82.00", "0.00%"],
      ["Savlon Soap", "Instagram", "Aug'26", "INFLUENCER static", "0.25", "300", "–", "–", "0.20%"],
    ]);
    expect(html).toContain("Influencer fees (content creation, talent payments) aren&#x27;t in the digital file yet; add them to show full cost per influencer.");
  });

  it("links the content only when it is http(s), in a new tab with noopener noreferrer", () => {
    const t = block(render(), "inf-table")!;
    const links = [...t.matchAll(/<a [^>]*>[^<]*<\/a>/g)].map((m) => m[0]);
    expect(links).toHaveLength(3); // the TikTok row's "NA" link is text
    expect(links[0]).toBe('<a href="https://www.facebook.com/reel/1" target="_blank" rel="noopener noreferrer" class="inline-flex min-h-10 items-center text-primary underline-offset-2 hover:underline">Influencer Reel</a>');
    const odd = data([ad("Meta", T, { b: "A", m: "2026-07", content: "Influencer", link: "javascript:alert(1)", imp: 1, spend: 5 })]);
    const html = render(influencerView({ sources: [{ slug: "t", name: "T", data: odd }], brandOf, business: null, platform: "all", rate: 100 }));
    expect(html).not.toMatch(/javascript/i);
    expect(block(html, "inf-table")).not.toContain("<a ");
  });

  it("says when there are no posts, and draws no charts", () => {
    const html = render(view("all", { business: { slug: "hygiene", name: "Hygiene" } }));
    expect(html).toContain("No influencer posts for these filters.");
    expect(block(html, "inf-table")).toBeNull();
    expect(block(html, "inf-chart-monthly")).toBeNull();
    expect(block(html, "inf-bars")).toBeNull();
    expect(text(block(html, "inf-card-spend")!)).toBe("Spend0.00 BDT Mn0 influencer posts boosted");
  });
});
