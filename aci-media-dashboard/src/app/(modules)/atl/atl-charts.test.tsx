import { describe, expect, it } from "vitest";
import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GrpChart, SovChart, SovRanking } from "./atl-charts";
import { longView, testView, twoSpellingsView } from "./test-view";

// The three detail charts only render atlView's series; these check the markup contract.

const detail = (p: Parameters<typeof testView>[0] = {}) => testView(p).detail!;
const unq = (s: string) => s.replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
/** Every React key repeated among the siblings of one list, anywhere in an element tree (as React would warn). */
function repeatedKeys(node: ReactNode, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    const keys = node.filter(isValidElement).map((e) => e.key).filter((k): k is string => k != null);
    keys.forEach((k, i) => { if (keys.indexOf(k) !== i) out.push(k); });
    for (const n of node) repeatedKeys(n as ReactNode, out);
  } else if (isValidElement(node)) repeatedKeys((node.props as { children?: ReactNode }).children, out);
  return out;
}

describe("GrpChart", () => {
  it("one column per month for the focus, values above when 12 or fewer, sr-only text", () => {
    const html = unq(renderToStaticMarkup(<GrpChart detail={detail()} />));
    expect(html).toContain('data-testid="atl-grp-chart"');
    expect(html).toContain("Savlon Soap · GRP by month");
    expect(html).toContain(">Gross rating points delivered<");
    const cols = html.split('data-testid="atl-grp-column"').slice(1);
    expect(cols).toHaveLength(3);
    expect(cols.map((c) => c.match(/style="height:([^"]*)"/)?.[1])).toEqual(["0%", "60%", "100%"]);
    expect(cols.map((c) => c.match(/data-testid="atl-grp-value"[^>]*>([^<]*)</)?.[1])).toEqual(["0", "60", "100"]);
    expect(cols[1]).toContain(">Sep'26<");
    expect(cols[1]).toContain('<span class="sr-only">Sep&#x27;26: GRP 60</span>'.replace("&#x27;", "'"));
    expect(cols[1]).toMatch(/\bbg-primary\b/);
  });

  it("more than 12 columns drop the values; more than 16 months say so in the sub line", () => {
    const html = renderToStaticMarkup(<GrpChart detail={longView(18).detail!} />);
    expect(html.split('data-testid="atl-grp-column"')).toHaveLength(17);
    expect(html).not.toContain('data-testid="atl-grp-value"');
    expect(html).toContain("Gross rating points delivered · last 16 months");
    expect(renderToStaticMarkup(<GrpChart detail={longView(12).detail!} />).split('data-testid="atl-grp-value"')).toHaveLength(13);
  });

  it("the columns scroll in a positioned box, so their sr-only text (absolute) is clipped with them, not widening the page", () => {
    const html = renderToStaticMarkup(<GrpChart detail={longView(16).detail!} />);
    const box = html.match(/<div[^>]*class="([^"]*\boverflow-x-auto\b[^"]*)"[^>]*>(?=[\s\S]*data-testid="atl-grp-column")/)!;
    expect(box[1]).toMatch(/\brelative\b/);
  });

  it("columns stretch to fill a wide card and only scroll when they cannot fit; the scroller starts at the newest month", () => {
    const html = renderToStaticMarkup(<GrpChart detail={longView(16).detail!} />);
    // a focusable, named region, so a keyboard can scroll it; right to left, so a phone opens on the newest month
    const box = html.match(/<div[^>]*class="([^"]*\boverflow-x-auto\b[^"]*)"[^>]*>/)!;
    expect(box[0]).toMatch(/tabindex="0"/i);
    expect(box[0]).toMatch(/role="region"/);
    expect(box[0]).toMatch(/aria-label="GRP by month"/);
    expect(box[1]).toMatch(/\[direction:rtl\]/);
    const row = html.match(/<div class="([^"]*)"><div data-testid="atl-grp-column"/)![1].split(" ");
    expect(row).toEqual(expect.arrayContaining(["flex", "w-full", "min-w-max", "gap-1", "[direction:ltr]"]));
    const cols = [...html.matchAll(/<div data-testid="atl-grp-column" class="([^"]*)"/g)].map((m) => m[1].split(" "));
    expect(cols).toHaveLength(16);
    for (const c of cols) {
      expect(c).toEqual(expect.arrayContaining(["flex-1", "min-w-9"]));
      expect(c).not.toContain("w-12");
      expect(c).not.toContain("shrink-0");
    }
    expect(html).toMatch(/<div class="[^"]*\bw-full\b[^"]*\bmax-w-8\b[^"]*" aria-hidden="true">/);
  });

  it("all zero: the no activity line instead of columns", () => {
    const d = detail();
    const html = unq(renderToStaticMarkup(<GrpChart detail={{ ...d, grpSeries: d.grpSeries.map((p) => ({ ...p, grp: 0 })) }} />));
    expect(html).toContain("No TV activity · Savlon Soap was not on air in Aug'26 to Oct'26");
    expect(html).not.toContain('data-testid="atl-grp-column"');
  });
});

describe("SovChart", () => {
  it("an inline SVG polyline per line, coloured by tone, a titled dot per point, a legend and sr-only values", () => {
    const html = unq(renderToStaticMarkup(<SovChart detail={detail()} />));
    expect(html).toContain('data-testid="atl-sov-chart"');
    expect(html).toContain("Share of voice vs top spenders");
    expect(html).toContain("SOV = share of category NGRP · competitors ranked by total spend");
    const lines = [...html.matchAll(/<polyline[^>]*data-line="([^"]+)"[^>]*class="([^"]*)"[^>]*points="([^"]*)"/g)].map((m) => [m[1], m[2], m[3]]);
    expect(lines.map((l) => l[0])).toEqual(["Savlon Soap", "Lux", "Septex", "Dettol"]);
    expect(lines[0][1]).toMatch(/\bstroke-primary\b/);
    expect(lines[1][1]).toMatch(/\bstroke-rose-600\b/);
    expect(lines[2][1]).toMatch(/\bstroke-amber-500\b/);
    expect(lines[3][1]).toMatch(/\bstroke-sky-600\b/);
    expect(lines[0][2]).toBe("40,172 174,76 308,132");
    expect(html).toContain("<title>Savlon Soap · Sep'26: 60.0%</title>");
    expect(html.match(/<circle/g)).toHaveLength(12);
    const legend = html.slice(html.indexOf('data-testid="atl-sov-legend"'));
    expect([...legend.matchAll(/<li[^>]*>[\s\S]*?<span>([^<]+)<\/span>/g)].map((m) => m[1])).toEqual(["Savlon Soap", "Lux", "Septex", "Dettol"]);
    expect(html).toContain('<li>Savlon Soap: Aug\'26 0.0%, Sep\'26 60.0%, Oct\'26 25.0%</li>');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toMatch(/<svg[^>]*viewBox="0 0 320 200"/);
  });

  it("the y axis is labelled and the months sit below", () => {
    const html = unq(renderToStaticMarkup(<SovChart detail={detail()} />));
    expect([...html.matchAll(/<text[^>]*data-tick=""[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual(["0%", "50%", "100%"]);
    expect([...html.matchAll(/<text[^>]*data-month=""[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual(["Aug'26", "Sep'26", "Oct'26"]);
  });

  it("axis and month labels are 12 px, the text floor", () => {
    const html = unq(renderToStaticMarkup(<SovChart detail={detail()} />));
    const labels = [...html.matchAll(/<text[^>]*data-(?:tick|month)=""[^>]*>/g)].map((m) => m[0]);
    expect(labels.length).toBeGreaterThan(0);
    for (const l of labels) {
      expect(l).toMatch(/class="[^"]*\btext-xs\b/);
      expect(l).not.toContain("text-[11px]");
    }
  });

  it("the plot draws at its natural width, text at full size; it scrolls in a named region that starts at the newest month", () => {
    const svg = (d: ReturnType<typeof detail>) => renderToStaticMarkup(<SovChart detail={d} />).match(/<svg[^>]*>/)![0];
    const short = svg(detail());
    expect(short).toMatch(/\swidth="320"/);
    expect(short).toMatch(/\sheight="200"/);
    expect(short).not.toMatch(/width="100%"|min-width|max-width:\d/);
    // 16 months: 768 wide, so on a phone it scrolls inside its card
    expect(svg(longView(16).detail!)).toMatch(/\swidth="768"/);
    const html = renderToStaticMarkup(<SovChart detail={detail()} />);
    const box = html.match(/<div[^>]*class="([^"]*\boverflow-x-auto\b[^"]*)"[^>]*>/)!;
    expect(box[0]).toMatch(/tabindex="0"/i);
    expect(box[0]).toMatch(/role="region"/);
    expect(box[0]).toMatch(/aria-label="Share of voice by month"/);
    expect(box[1]).toMatch(/\[direction:rtl\]/);
    // the content is left to right and at least the box's width, so a short plot sits at the left
    expect(html.match(/<div class="([^"]*)"><svg/)![1].split(" ")).toEqual(expect.arrayContaining(["[direction:ltr]", "min-w-full", "w-max"]));
  });

  it("two spellings of one brand shown under one official name draw two lines with no repeated React key", () => {
    const d = twoSpellingsView().detail!;
    expect(d.sovLines.map((l) => l.name)).toEqual(["Two", "Lux", "Lux"]);
    expect(repeatedKeys(SovChart({ detail: d }))).toEqual([]);
    expect(repeatedKeys(SovRanking({ detail: d }))).toEqual([]);
    const html = renderToStaticMarkup(<SovChart detail={d} />);
    expect(html.match(/<polyline/g)).toHaveLength(3);
  });

  it("no months: nothing", () => {
    expect(renderToStaticMarkup(<SovChart detail={detail({ cat: "dead" })} />)).toBe("");
  });
});

describe("SovRanking", () => {
  it("bars sorted by SOV: focus in the accent, other ACI brands green, competitors grey, each with a tooltip and sr-only text", () => {
    const html = unq(renderToStaticMarkup(<SovRanking detail={detail()} />));
    expect(html).toContain('data-testid="atl-ranking"');
    expect(html).toContain("SOV ranking · Oct'26");
    expect(html).toContain("Share of voice, all brands on air");
    const bars = [...html.matchAll(/<li data-testid="atl-ranking-bar" title="([^"]*)"[^>]*>([\s\S]*?)<\/li>/g)];
    expect(bars.map((b) => b[1])).toEqual(["GRP 200 · Spend 6.00 BDT Mn", "GRP 100 · Spend 2.00 BDT Mn", "GRP 100 · Spend 2.00 BDT Mn", "GRP 1 · Spend 0.00 BDT Mn"]);
    const fill = (b: string) => b.match(/<div class="([^"]*)" style="width:([^"]*)"/)!;
    expect(bars.map((b) => fill(b[2])[2])).toEqual(["100%", "50%", "50%", "0%"]);
    expect(fill(bars[0][2])[1]).toMatch(/\bbg-gray-400\b/); // Lux
    expect(fill(bars[1][2])[1]).toMatch(/\bbg-emerald-600\b/); // Septex, ACI
    expect(fill(bars[2][2])[1]).toMatch(/\bbg-foreground\b/); // ours, the focus
    expect(bars[0][2]).toContain('<span class="sr-only">Lux: SOV 50.0%, GRP 200 · Spend 6.00 BDT Mn</span>');
    expect(bars[0][2]).toMatch(/>50.0%</);
    const legend = html.slice(html.indexOf('data-testid="atl-ranking-legend"'));
    expect([...legend.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1])).toEqual(["Savlon Soap", "Other ACI brands", "Competitors"]);
  });

  it("a hidden competitor on air that month: the subtitle says hidden ones are not shown", () => {
    const hidden = { ...detail(), hiddenOnAir: true };
    const html = renderToStaticMarkup(<SovRanking detail={hidden} />);
    expect(html).toContain("Share of voice, brands on air (hidden ones not shown)");
    expect(html).not.toContain("all brands on air");
    expect(renderToStaticMarkup(<SovRanking detail={detail()} />)).not.toContain("hidden ones not shown");
  });

  it("the bars scroll in a focusable, named region; the list keeps its list role", () => {
    const html = renderToStaticMarkup(<SovRanking detail={detail()} />);
    expect(html).toMatch(/<div tabindex="0" role="region" aria-label="SOV ranking" class="[^"]*\boverflow-y-auto\b[^"]*"><ul/i);
  });

  it("no brand on air: nothing", () => {
    expect(renderToStaticMarkup(<SovRanking detail={detail({ cat: "dead" })} />)).toBe("");
  });
});
