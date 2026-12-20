/** Small helpers ported from the client's reader (template.html), so ported readers behave the same. */
export const xstr = (v: unknown): string => (v == null ? "" : String(v).trim());
export const round = (v: number, d: number): number => { const p = 10 ** d; return Math.round(v * p) / p; };
export const sum = <T>(rows: T[], f: (r: T) => number): number => rows.reduce((t, r) => t + f(r), 0);
export const pad2 = (n: number): string => String(n).padStart(2, "0");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-10" → "Oct'26" */
export const monthLabel = (m: string): string => { const [y, mo] = m.split("-"); return `${MON[Number(mo) - 1]}'${y.slice(2)}`; };

const PLAIN_NUM = /^-?(\d+(\.\d+)?|\.\d+)$/;
const GROUPED_NUM = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/;
/** Money as typed in Bangladesh: "Tk", "Tk.", "BDT" or "৳" in front and/or "/-" after, around a clean number. */
const MONEY = /^(?:(?:tk\.?|bdt|৳)\s*)?(-?(?:\d+(?:\.\d+)?|\.\d+|\d{1,3}(?:,\d{3})+(?:\.\d+)?))(?:\s*\/-)?$/i;
const LONE_DASH = /^[-–—]$/;
const NOT_APPLICABLE = /^n\/?a$/i;

/** Null, undefined, or text that is empty once trimmed. */
export const isBlank = (v: unknown): boolean => v == null || (typeof v === "string" && v.trim() === "");

/**
 * A cell as a number. A number is itself; blank, a lone dash, or "NA" / "N/A" (any case, "not applicable") is 0 and not junk; text that is only a number ("12,000", " 5000 ")
 * is that number, also with a "Tk" / "BDT" / "৳" prefix and/or a "/-" suffix ("Tk 5,000/-"). Anything else is 0 and junk, so the reader can warn.
 */
export function readNum(v: unknown): { n: number; junk: boolean } {
  if (typeof v === "number") return Number.isFinite(v) ? { n: v, junk: false } : { n: 0, junk: true };
  if (isBlank(v)) return { n: 0, junk: false };
  if (typeof v === "string") {
    const t = v.trim();
    if (LONE_DASH.test(t) || NOT_APPLICABLE.test(t)) return { n: 0, junk: false };
    if (PLAIN_NUM.test(t) || GROUPED_NUM.test(t)) return { n: Number(t.replace(/,/g, "")), junk: false };
    const money = MONEY.exec(t);
    if (money && (money[0] !== money[1])) return { n: Number(money[1].replace(/,/g, "")), junk: false };
  }
  return { n: 0, junk: true };
}
