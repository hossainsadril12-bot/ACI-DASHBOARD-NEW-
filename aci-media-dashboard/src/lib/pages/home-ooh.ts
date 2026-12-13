// src/lib/pages/home-ooh.ts
import { scopeText } from "@/lib/business-scope";
import { fyName, fyStartOfDate } from "@/lib/fy";
import { monthLabel } from "@/lib/ingest/cells";
import { isIsoDate } from "@/lib/month";
import { isLive, monthCost } from "@/lib/ooh/cost";
import type { OohSite } from "@/lib/ooh/site";
import { mnText } from "@/lib/pages/mn-format";
import { r6, sum } from "@/lib/pages/numbers";
import { oohView, type OohInput } from "@/lib/pages/ooh";

// 1 Home's OOH snapshot: the 2.3 builder's figures for the same sites, Business filter and Dhaka date (so Home and 2.3
// always agree), plus the two Home-only rules: this month's cost of the live sites, and the sites ending in 60 days.
// Pure; the page only renders this. Text is rounded here, at display.

export const ENDING_DAYS = 60;
export const ENDING_ROWS = 6;

export type HomeOohInput = {
  /** The active "ooh-sites" data; null when the store has no OOH sites dataset. */
  sites: OohSite[] | null;
  catalog: OohInput["catalog"];
  /** The Business filter; null = All businesses, else one business or a set (a person's businesses; a row of an unknown business is hidden). */
  business: OohInput["business"];
  /** "YYYY-MM-DD", Dhaka. */
  today: string;
};
export type HomeOohFigure = { label: string; value: string; unit?: "BDT Mn"; sub: string; warn?: boolean; /** The number behind `value` (BDT Mn unrounded). For the downloads. */ raw: number };
export type HomeOohEnding = { id: string; location: string; brand: string; ends: string };
export type HomeOohPin = { id: string; x: number; y: number; label: string };
export type HomeOoh = {
  title: string;
  sub: string;
  /** An OOH sites dataset exists (even an empty one). Without it the card shows the shared empty state. */
  hasData: boolean;
  /** In place of the figures: no site in view. Null when the figures show, or when there is no dataset. */
  message: string | null;
  /** Sites, FY cost, Running cost per month, Ending in 60 days; null with a message or without a dataset. */
  figures: HomeOohFigure[] | null;
  /** The first ENDING_ROWS sites ending in ENDING_DAYS days; null when none is ending (or no figures). */
  ending: { rows: HomeOohEnding[]; more: string | null } | null;
  /** Every site ending in ENDING_DAYS days (the card shows the first ENDING_ROWS), end date "YYYY-MM-DD". For the downloads. */
  endingAll: { location: string; brand: string; end: string }[];
  /** The mini map's pins and its accessible name; null with a message or without a dataset. */
  map: { pins: HomeOohPin[]; label: string } | null;
};

const SUB = "Billboard sites · contracts spread by day, BDT Mn";
const DAY = 86_400_000;
const utc = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return Date.UTC(y, m - 1, dd); };
/** Whole days from `from` to `to` (0 on the same day). */
const daysUntil = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const endsText = (n: number) => (n === 0 ? "today" : `in ${n} ${plural(n, "day", "days")}`);
const pinLabel = (location: string, brand: string) => [location, brand].map((x) => x.trim()).filter(Boolean).join(", ");

export function oohSnapshot(input: HomeOohInput): HomeOoh {
  const { sites, catalog, business, today } = input;
  const fyStart = fyStartOfDate(today);
  const fyShort = fyName(fyStart);
  const none = { title: `OOH snapshot · FY ${fyShort}`, sub: SUB, figures: null, ending: null, endingAll: [], map: null };
  if (!sites) return { ...none, hasData: false, message: null };

  // 2.3's own builder decides which sites the Business filter keeps, the FY cost and the pins.
  const view = oohView({ sites, catalog, business, fy: null, params: { fy: null, metric: "sites" }, today });
  const ids = new Set(view.sites.map((s) => s.id));
  const shown = sites.filter((s) => ids.has(s.id));
  if (!shown.length) return { ...none, hasData: true, message: business ? `No billboard sites for ${scopeText(business)}.` : "No billboard sites yet." };

  const month = today.slice(0, 7);
  const live = shown.filter((s) => isLive(s, today));
  const running = r6(sum(live.map((s) => monthCost(s, month))) / 1e6);
  const ending = shown
    .flatMap((s) => {
      if (!isIsoDate(s.end)) return [];
      const n = daysUntil(today, s.end);
      return n >= 0 && n <= ENDING_DAYS ? [{ s, n }] : [];
    })
    .sort((x, y) => x.s.end.localeCompare(y.s.end) || x.s.location.localeCompare(y.s.location, "en") || x.s.id.localeCompare(y.s.id));
  const pins = view.pins.map((p) => ({ id: p.id, x: p.x, y: p.y, label: pinLabel(p.location, p.brand) }));

  return {
    ...none,
    hasData: true,
    message: null,
    figures: [
      { label: "Sites", value: String(shown.length), sub: `${pins.length} on the map`, raw: shown.length },
      { label: `FY ${fyShort} cost`, value: mnText(view.total.fyMn), unit: "BDT Mn", sub: "contracts spread by day", raw: view.total.fyMn },
      { label: "Running cost per month", value: mnText(running), unit: "BDT Mn", sub: `${monthLabel(month)} share, ${live.length} live ${plural(live.length, "site", "sites")}`, raw: running },
      { label: `Ending in ${ENDING_DAYS} days`, value: String(ending.length), sub: plural(ending.length, "site", "sites"), warn: ending.length > 0, raw: ending.length },
    ],
    ending: ending.length
      ? {
          rows: ending.slice(0, ENDING_ROWS).map(({ s, n }) => ({ id: s.id, location: s.location, brand: s.brand, ends: endsText(n) })),
          more: ending.length > ENDING_ROWS ? `+${ending.length - ENDING_ROWS} more on the OOH page` : null,
        }
      : null,
    endingAll: ending.map(({ s }) => ({ location: s.location, brand: s.brand, end: s.end })),
    map: { pins, label: `Map of ${pins.length} billboard ${plural(pins.length, "site", "sites")} by division. Opens OOH Media Performance.` },
  };
}
