import { fyMonths, fyStartOfDate } from "@/lib/fy";
import { isIsoDate } from "@/lib/month";
import type { OohSite } from "./site";

// The PRD's OOH cost rule: a contract's cost spread evenly by day, start and end both counted. Pure, full precision.

type Dated = Pick<OohSite, "start" | "end" | "cost">;
const DAY = 86_400_000;
const utc = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return Date.UTC(y, m - 1, dd); };
const validPeriod = (s: Pick<OohSite, "start" | "end">) => isIsoDate(s.start) && isIsoDate(s.end) && s.end >= s.start;

export function canSpread(s: Dated): boolean {
  return validPeriod(s) && s.cost !== null && s.cost > 0;
}

export function siteDays(s: Dated): number | null {
  return canSpread(s) ? Math.round((utc(s.end) - utc(s.start)) / DAY) + 1 : null;
}

/** Days of [a, b] inside [c, d], all "YYYY-MM-DD". */
const overlap = (a: string, b: string, c: string, d: string) => {
  const lo = a > c ? a : c;
  const hi = b < d ? b : d;
  return hi < lo ? 0 : Math.round((utc(hi) - utc(lo)) / DAY) + 1;
};

export function monthCost(s: Dated, month: string): number {
  const days = siteDays(s);
  if (days === null) return 0;
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return (s.cost! / days) * overlap(s.start, s.end, `${month}-01`, `${month}-${String(last).padStart(2, "0")}`);
}

export function fyCost(s: Dated, fyStart: number): number {
  return fyMonths(fyStart).reduce((a, m) => a + monthCost(s, m), 0);
}

export function perMonth(s: Dated): number | null {
  const days = siteDays(s);
  return days === null ? null : (s.cost! / days) * 365 / 12;
}

export type SiteStatus = "live" | "upcoming" | "ended" | "nodates";

/** Live: a valid period covering today. Upcoming / Ended: a valid period after / before today. No dates: no valid period. */
export function siteStatus(s: Pick<OohSite, "start" | "end">, today: string): SiteStatus {
  if (!validPeriod(s)) return "nodates";
  if (today < s.start) return "upcoming";
  if (today > s.end) return "ended";
  return "live";
}

export function isLive(s: Pick<OohSite, "start" | "end">, today: string): boolean {
  return validPeriod(s) && s.start <= today && today <= s.end;
}

export function fyStartsOf(s: Pick<OohSite, "start" | "end">): number[] {
  if (!validPeriod(s)) return [];
  const out: number[] = [];
  for (let f = fyStartOfDate(s.start); f <= fyStartOfDate(s.end); f++) out.push(f);
  return out;
}
