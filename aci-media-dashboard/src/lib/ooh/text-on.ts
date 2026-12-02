// Which text colour reads best on a division's colour: near-black or white, whichever has the higher WCAG contrast ratio.

const DARK = "#0f172a";
const LIGHT = "#ffffff";

const channel = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
/** WCAG relative luminance of "#rrggbb". */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function textOn(hex: string): "#ffffff" | "#0f172a" {
  const l = luminance(hex);
  const onLight = (1 + 0.05) / (l + 0.05);
  const onDark = (l + 0.05) / (luminance(DARK) + 0.05);
  return onLight >= onDark ? LIGHT : DARK;
}

/** The opposite colour, for a thin halo round the text. */
export const haloOf = (text: "#ffffff" | "#0f172a") => (text === LIGHT ? DARK : LIGHT);
