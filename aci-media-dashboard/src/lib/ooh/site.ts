import type { OohSiteRow } from "@/lib/ingest/readers/ooh-sites";
import { isIsoDate } from "@/lib/month";

// The stored OOH site: the data of the "ooh-sites" dataset is OohSite[]. `id` never changes (photos hang on it);
// dates are "YYYY-MM-DD" or ""; money is whole-precision BDT as uploaded.

export const OOH_SITES_KEY = "ooh-sites";

export type OohSite = {
  id: string; sl: number | null; location: string; city: string; brand: string; size: string;
  start: string; end: string; cost: number | null; vendor: string; lat: number | null; lng: number | null; photos: string[];
};

const numOrNull = (v: number | ""): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const dateOrEmpty = (v: string): string => (isIsoDate(v) ? v : "");

export function siteFromRow(row: OohSiteRow, id: string): OohSite {
  return {
    id, sl: numOrNull(row.sl), location: row.location, city: row.city ?? "", brand: row.brand, size: row.size,
    start: dateOrEmpty(row.start), end: dateOrEmpty(row.end), cost: numOrNull(row.cost), vendor: row.vendor,
    lat: numOrNull(row.lat), lng: numOrNull(row.lng), photos: [],
  };
}

export function hasPin(s: Pick<OohSite, "lat" | "lng">): s is Pick<OohSite, "lat" | "lng"> & { lat: number; lng: number } {
  return s.lat !== null && s.lng !== null;
}
