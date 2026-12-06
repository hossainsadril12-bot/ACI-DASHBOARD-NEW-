import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DIVISIONS } from "@/lib/ooh/divisions";
import { DivisionPill } from "./ooh-pills";

// WCAG 2.x contrast, written out here independently of the app's helpers.
const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const onWhite = (hex: string) => 1.05 / (lum(hex) + 0.05);
const bgOf = (html: string) => html.match(/background-color:(#[0-9a-f]{6})/i)![1].toLowerCase();

describe("division pill", () => {
  for (const d of DIVISIONS) {
    it(`${d.name}: white text reads at 4.5:1 or better`, () => {
      const html = renderToStaticMarkup(<DivisionPill name={d.name} />);
      expect(html).toMatch(/color:#ffffff/i);
      expect(onWhite(bgOf(html))).toBeGreaterThanOrEqual(4.5);
    });
  }
  it("uses the deeper shades Sadril approved for the three light colours, and the map colour for the rest", () => {
    const bg = (name: (typeof DIVISIONS)[number]["name"]) => bgOf(renderToStaticMarkup(<DivisionPill name={name} />));
    expect(bg("Dhaka")).toBe("#a66616");
    expect(bg("Chattogram")).toBe("#35843f");
    expect(bg("Mymensingh")).toBe("#10837c");
    for (const d of DIVISIONS.filter((x) => !["Dhaka", "Chattogram", "Mymensingh"].includes(x.name))) expect(bg(d.name)).toBe(d.color);
  });
});
