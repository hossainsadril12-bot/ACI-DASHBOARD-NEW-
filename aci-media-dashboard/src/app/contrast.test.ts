import fs from "node:fs";
import { describe, expect, it } from "vitest";

// WCAG AA (4.5:1) for the Delta Navy text and fill pairs, in both themes.

const css = fs.readFileSync("src/app/globals.css", "utf8");
const block = (selector: string) => css.slice(css.indexOf(`${selector} {`), css.indexOf("}", css.indexOf(`${selector} {`)));
const value = (selector: string, name: string) => block(selector).match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim();

const hexRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const oklchRgb = (v: string) => {
  const [L, C, H] = v.match(/^oklch\(([\d.]+)%?\s+([\d.]+)\s+([\d.]+)/)!.slice(1).map(Number);
  const l0 = L > 1 ? L / 100 : L, a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
  const l = (l0 + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (l0 - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (l0 - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return lin.map((c) => Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)));
};
const lum = (rgb: number[]) => { const [r, g, b] = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (x: string, y: string) => { const [p, q] = [x, y].map((v) => lum(v.startsWith("#") ? hexRgb(v) : oklchRgb(v))); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };

const PAIRS: [string, string][] = [
  ["foreground", "background"], ["foreground", "card"], ["muted-foreground", "card"], ["muted-foreground", "background"],
  ["primary-foreground", "primary"], ["primary", "card"], ["accent-foreground", "accent"], ["sidebar-foreground", "sidebar"],
  ["sidebar-primary-foreground", "sidebar-primary"], ["success-foreground", "success"], ["warning-foreground", "warning"],
  ["danger-foreground", "danger"],
];

describe("Delta Navy contrast", () => {
  for (const sel of [":root", ".dark"]) {
    for (const [fg, bg] of PAIRS) {
      it(`${sel}: ${fg} on ${bg} is at least 4.5:1`, () => {
        const f = value(sel, fg), b = value(sel, bg);
        expect(f, `--${fg}`).toBeTruthy();
        expect(b, `--${bg}`).toBeTruthy();
        expect(ratio(f!, b!)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
  it("pins the brand green", () => {
    expect(value(":root", "primary")).toBe("#007F48");
    expect(value(".dark", "primary")).toBe("#3DD68C");
  });
});
