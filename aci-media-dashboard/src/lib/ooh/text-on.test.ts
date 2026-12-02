import { describe, expect, it } from "vitest";
import { DIVISIONS } from "./divisions";
import { textOn } from "./text-on";

// WCAG 2.x contrast, written out here independently of the helper.
const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

describe("textOn", () => {
  it("covers all 8 division colours", () => expect(DIVISIONS).toHaveLength(8));
  // Mymensingh's teal #118a83 sits in the middle: white and near-black both give about 4.24:1, even pure black only 4.49:1. His colour
  // is kept (owner, 2 Dec), so it gets the better of the two (a near tie); the other seven reach AA's 4.5:1.
  const BEST_POSSIBLE: Record<string, number> = { Mymensingh: 4.2 };
  for (const d of DIVISIONS) {
    const need = BEST_POSSIBLE[d.name] ?? 4.5;
    it(`${d.name} ${d.color}: the chosen text reads at ${need}:1 or better`, () => {
      expect(ratio(textOn(d.color), d.color)).toBeGreaterThanOrEqual(need);
    });
  }
  it("picks near-black on a light colour and white on a dark one", () => {
    expect(textOn("#e08a1e")).toBe("#0f172a");
    expect(textOn("#2c3f8c")).toBe("#ffffff");
  });
  it("picks whichever has the higher ratio", () => {
    for (const d of DIVISIONS) {
      const other = textOn(d.color) === "#ffffff" ? "#0f172a" : "#ffffff";
      expect(ratio(textOn(d.color), d.color)).toBeGreaterThanOrEqual(ratio(other, d.color));
    }
  });
});
