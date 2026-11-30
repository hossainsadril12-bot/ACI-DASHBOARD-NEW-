import fs from "node:fs";
import { describe, expect, it } from "vitest";

// The grand-total band (spec: Dark palette): one token, muted-strong, a step above muted in both themes.

const css = fs.readFileSync("src/app/globals.css", "utf8");
const block = (selector: string) => css.slice(css.indexOf(`${selector} {`), css.indexOf("}", css.indexOf(`${selector} {`)));
const value = (selector: string, name: string) => block(selector).match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim();
/** The oklch lightness, 0 to 1, from "oklch(0.928 …)" or "oklch(92.8% …)". */
const lightness = (v: string) => {
  const m = /^oklch\(([\d.]+)(%?)/.exec(v)!;
  return Number(m[1]) / (m[2] ? 100 : 1);
};
const tailwind = fs.readFileSync("node_modules/tailwindcss/theme.css", "utf8");

describe("muted-strong", () => {
  it("is a Tailwind colour", () => {
    expect(block("@theme inline")).toMatch(/--color-muted-strong:\s*var\(--muted-strong\);/);
  });
  it("is gray-200 in light mode, so the light totals do not change", () => {
    const gray200 = tailwind.match(/--color-gray-200:\s*oklch\(([\d.]+)% ([\d.]+) ([\d.]+)\);/)!;
    const [l, c, h] = value(":root", "muted-strong")!.match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/)!.slice(1).map(Number);
    expect(l * 100).toBeCloseTo(Number(gray200[1]), 6);
    expect([c, h]).toEqual([Number(gray200[2]), Number(gray200[3])]);
  });
  it("is a step lighter than muted in dark mode, still below the text", () => {
    const strong = lightness(value(".dark", "muted-strong")!);
    expect(strong).toBeGreaterThan(lightness(value(".dark", "muted")!) + 0.04);
    expect(strong).toBeLessThan(0.4);
  });
});
