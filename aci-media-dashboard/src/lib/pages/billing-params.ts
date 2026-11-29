// The address parameters and small text helpers the billing builders (5.1 to 5.4) share. Strings only, allowlisted
// by shape; each view then checks the values against its data.

export type FyChoice = number | "all";
export type SearchParams = Record<string, string | string[] | undefined>;

export const str = (sp: SearchParams, k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");

const MAX_SEARCH = 100;
/** The `q` search text: a trimmed string of 1 to 100 characters, else none. */
export function parseSearch(sp: SearchParams): string | null {
  const q = str(sp, "q").trim();
  return q && q.length <= MAX_SEARCH ? q : null;
}
/** The asked FY: "all" or a 4-digit start year, else none (the default). */
export function parseFy(sp: SearchParams): FyChoice | null {
  const fy = str(sp, "fy");
  return fy === "all" ? "all" : /^\d{4}$/.test(fy) ? Number(fy) : null;
}
/** A "1" switch such as `unbilled=1` or `all=1`. */
export const parseFlag = (sp: SearchParams, k: string): boolean => str(sp, k) === "1";
/** Plain, case-insensitive substring search over the given texts; never a pattern. No search keeps everything. */
export function matchesSearch(q: string | null, texts: string[]): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  return texts.some((t) => t.toLowerCase().includes(needle));
}
/** "k=v&k=v" with each value encoded. */
export const query = (pairs: [string, string][]): string => pairs.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

/** The asked FY when it is "all" or in the data; else the newest FY in the data (All years when there is none). */
export function resolveFy(asked: FyChoice | null, years: number[]): FyChoice {
  if (asked === "all" || (asked !== null && years.includes(asked))) return asked;
  return years[0] ?? "all";
}

/** "1 line", "2 lines". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
