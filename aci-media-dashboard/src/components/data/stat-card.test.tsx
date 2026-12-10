import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CARD_GRID, FigureValue, StatCard, StatGrid, UnitValue } from "./stat-card";
import { CARD_LIFT } from "./card-link";

const text = (html: string) => html.replace(/<[^>]+>/g, "");

describe("UnitValue", () => {
  it("sets the figure and its unit apart: the unit smaller, muted and never split", () => {
    const html = renderToStaticMarkup(<UnitValue value="1,814.46" unit="BDT Mn" />);
    expect(text(html)).toBe("1,814.46 BDT Mn");
    const unit = html.match(/<span class="([^"]*)">BDT Mn<\/span>/)![1].split(" ");
    expect(unit).toEqual(expect.arrayContaining(["text-sm", "font-medium", "text-muted-foreground", "whitespace-nowrap"]));
  });

  it("sizes by the card's width, not the screen's: smaller figure in a narrow card, one line once the card is wide enough", () => {
    const outer = renderToStaticMarkup(<UnitValue value="0.44" unit="BDT Mn" />).match(/^<span class="([^"]*)">/)![1].split(" ");
    expect(outer).toEqual(expect.arrayContaining(["text-xl"]));
    expect(outer.some((c) => /^@min-\[[\d.]+rem\]:whitespace-nowrap$/.test(c))).toBe(true);
    expect(outer.some((c) => /^@min-\[[\d.]+rem\]:text-\[28px\]$/.test(c))).toBe(true);
    // Not by the screen: a 5-card row at 1280 is narrower than a 2-card row at 640.
    expect(outer.some((c) => /^(sm|md|lg|xl):/.test(c))).toBe(false);
  });

  it("needs a wider card for full size the longer the figure is, so a 4-figure value never overflows", () => {
    const classes = (value: string, unit: string | null = "BDT Mn") => {
      const html = renderToStaticMarkup(<UnitValue value={value} unit={unit} />);
      return { figure: html.match(/^<span class="([^"]*)">/)![1].split(" "), unit: html.match(/<span class="([^"]*)">BDT Mn</)?.[1].split(" ") ?? [] };
    };
    expect(classes("0.44").figure).toContain("@min-[8rem]:text-[28px]");
    expect(classes("0.44").unit).toContain("@min-[8rem]:text-base");
    expect(classes("129.96").figure).toContain("@min-[9rem]:text-[28px]");
    expect(classes("1,814.46").figure).toContain("@min-[10rem]:text-[28px]");
    expect(classes("1,814.46").unit).toContain("@min-[10rem]:text-base");
    expect(classes("12,345.67").figure).toContain("@min-[12rem]:text-[28px]");
    // One line from a phone's card for up to 8 characters; a longer figure needs more room.
    expect(classes("1,814.46").figure).toContain("@min-[8rem]:whitespace-nowrap");
    expect(classes("12,345.67").figure).toContain("@min-[10rem]:whitespace-nowrap");
    // Beside Home's BDT Mn cards: full size at 1280, smaller on a phone like them.
    expect(classes("58%", null).figure).toContain("@min-[10rem]:text-[28px]");
  });

  it("prints a figure without a unit at the same size", () => {
    expect(renderToStaticMarkup(<UnitValue value="58%" unit={null} />)).toMatch(/^<span class="[^"]*\btext-xl\b[^"]*">58%<\/span>$/);
  });
});

describe("FigureValue", () => {
  it("keeps a snapshot figure and its unit apart, the unit going under as a whole when the column is narrow", () => {
    const html = renderToStaticMarkup(<FigureValue value="3.37" unit="BDT Mn" />);
    expect(text(html)).toBe("3.37 BDT Mn");
    expect(html).toMatch(/<span class="[^"]*\bwhitespace-nowrap\b[^"]*">BDT Mn<\/span>/);
    expect(renderToStaticMarkup(<FigureValue value="9.0K" />)).toBe("9.0K");
  });
});

describe("StatCard", () => {
  it("is a size container, so a value sizes by its card", () => {
    const html = renderToStaticMarkup(<StatCard label="Spend" value={<UnitValue value="1.00" unit="BDT Mn" />} testId="c" />);
    expect(html).toMatch(/^<div data-testid="c" class="[^"]*@container\b/);
  });
});

describe("StatCard edge", () => {
  it("has a green top edge only for the accent tone", () => {
    expect(renderToStaticMarkup(<StatCard label="A" value="1" tone="accent" />)).toContain("inset-shadow-[0_3px_0_#00A55D]");
    expect(renderToStaticMarkup(<StatCard label="A" value="1" />)).not.toContain("0_3px_0_#00A55D");
  });

  it("keeps the green edge under the hover shadow: an inset shadow, not the shadow the hover replaces", () => {
    const html = renderToStaticMarkup(<StatCard label="A" value="1" tone="accent" href="/a" />);
    expect(html).toContain("inset-shadow-[0_3px_0_#00A55D]");
    expect(html).not.toMatch(/(^|[\s"])shadow-\[inset/);
  });
});

describe("card grid", () => {
  it("is 12px on a phone and 24px from md, the same as the gap between sections", () => {
    expect(CARD_GRID).toBe("gap-3 md:gap-6");
    const html = renderToStaticMarkup(<StatGrid><span /></StatGrid>);
    expect(html).toMatch(/^<div data-card-grid="" class="[^"]*\bgap-3 md:gap-6\b/);
  });

  it("keeps the label dot 8px when a long label wraps", () => {
    const html = renderToStaticMarkup(<StatCard label="A very long label that wraps onto two lines" value="1" />);
    const dot = html.match(/<span class="([^"]*)" aria-hidden="true"><\/span>/)![1].split(" ");
    expect(dot).toEqual(expect.arrayContaining(["size-2", "shrink-0"]));
  });
});

describe("StatCard lift", () => {
  it("lifts only when the whole card is a link", () => {
    const linked = renderToStaticMarkup(<StatCard label="A" value="1" href="/a" />);
    for (const c of CARD_LIFT.split(/\s+/)) expect(linked).toContain(c);
    const still = renderToStaticMarkup(<StatCard label="A" value="1" />);
    expect(still).not.toContain("translate");
    expect(still).not.toContain("hover:");
    expect(still).not.toContain("transition");
  });
});
