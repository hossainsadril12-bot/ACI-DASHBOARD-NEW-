import {
  BAD_COST, BAD_DATE, COORD_MESSAGE, COST_TOO_LARGE, END_BEFORE_START, LOCATION_REQUIRED, SL_MESSAGE, SiteFieldsSchema, type SiteFields,
} from "@/lib/ooh/edits";
import type { OohSite } from "@/lib/ooh/site";

// The Add billboard / Edit form's values. Every box is text; readForm checks them with the server's own schema, so the
// messages under the boxes are the server's messages, before and after the round trip.

export type FieldKey = "sl" | "brand" | "location" | "city" | "size" | "vendor" | "start" | "end" | "cost" | "lat" | "lng";
export type FormValues = Record<FieldKey, string>;
export type FieldErrors = Partial<Record<FieldKey, string>>;

export const EMPTY_FORM: FormValues = { sl: "", location: "", city: "", brand: "", size: "", start: "", end: "", cost: "", vendor: "", lat: "", lng: "" };

const str = (n: number | null): string => (n === null ? "" : String(n));

export function formFromSite(s: OohSite): FormValues {
  return {
    sl: str(s.sl), location: s.location, city: s.city, brand: s.brand, size: s.size, start: s.start, end: s.end,
    cost: str(s.cost), vendor: s.vendor, lat: str(s.lat), lng: str(s.lng),
  };
}

/** A blank box is null; grouping commas and spaces are dropped; anything else that isn't a number is NaN for the schema to refuse. */
function num(text: string): number | null {
  const t = text.replace(/[,\s]/g, "");
  if (!t) return null;
  return /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(t) ? Number(t) : Number.NaN;
}

const KEYS = new Set<string>(Object.keys(EMPTY_FORM));

/** The site fields, or the first message for each box. A longitude message shows under the latitude box (they sit together). */
export function readForm(v: FormValues): { ok: true; fields: SiteFields } | { ok: false; errors: FieldErrors } {
  const r = SiteFieldsSchema.safeParse({
    sl: num(v.sl), location: v.location, city: v.city, brand: v.brand, size: v.size, start: v.start, end: v.end,
    cost: num(v.cost), vendor: v.vendor, lat: num(v.lat), lng: num(v.lng),
  });
  if (r.success) return { ok: true, fields: r.data };
  const errors: FieldErrors = {};
  for (const issue of r.error.issues) {
    const p = String(issue.path[0] ?? "");
    const key = (p === "lng" ? "lat" : KEYS.has(p) ? p : "location") as FieldKey;
    errors[key] ??= issue.message;
  }
  return { ok: false, errors };
}

const BY_MESSAGE = new Map<string, FieldKey>([
  [LOCATION_REQUIRED, "location"], [COORD_MESSAGE, "lat"], [END_BEFORE_START, "end"], [BAD_COST, "cost"], [COST_TOO_LARGE, "cost"],
  [SL_MESSAGE, "sl"], [BAD_DATE, "start"],
]);
/** tooLong() and notText() start with the field's name. */
const BY_PREFIX: [string, FieldKey][] = [["Location ", "location"], ["City ", "city"], ["Brand ", "brand"], ["Size ", "size"], ["Vendor ", "vendor"]];

/** The box a server message belongs under, or null for a message about the whole save (stale, generic). */
export function fieldOfMessage(message: string): FieldKey | null {
  return BY_MESSAGE.get(message) ?? BY_PREFIX.find(([p]) => message.startsWith(p))?.[1] ?? null;
}

/** The boxes in the form's order: a failed save puts the cursor in the first one with an error. */
const ORDER: FieldKey[] = ["sl", "brand", "location", "city", "size", "vendor", "start", "end", "cost", "lat", "lng"];
export const firstInvalid = (errors: FieldErrors): FieldKey | null => ORDER.find((k) => errors[k]) ?? null;

/** The errors once box `k` changes: its own, and the one it shares (latitude/longitude show one message under
 *  Latitude; End's message is about Start too). */
export function clearedErrors(errors: FieldErrors, k: FieldKey): FieldErrors {
  const gone = new Set<FieldKey>([k, ...(k === "lng" ? ["lat" as const] : []), ...(k === "start" ? ["end" as const] : [])]);
  return Object.fromEntries(Object.entries(errors).filter(([key]) => !gone.has(key as FieldKey))) as FieldErrors;
}

/** After a stale refusal, Reload waits for the page's new version (`awaiting` is the version refused against); when it
 *  arrives, a new generation remounts the form from the refreshed site. The same object back means no change. */
export type ReloadState = { gen: number; awaiting: number | null };
export function reloadStep(s: ReloadState, pageVersion: number | null): ReloadState {
  return s.awaiting !== null && pageVersion !== s.awaiting ? { gen: s.gen + 1, awaiting: null } : s;
}

/** The version this page's own last write made, while the page still shows an older one (the refresh has not landed);
 *  else null. Edit opened in that window would fill from the old site and save against the new version. */
export function versionAhead(baseVersion: number | null, pageVersion: number | null): number | null {
  return baseVersion !== null && (pageVersion === null || pageVersion < baseVersion) ? baseVersion : null;
}

/** What the Add / Edit dialog shows: the form; "loading" while the page is behind `awaitVersion` (a site this page just
 *  added, or any write this page made just before Edit opened), so the form never fills from an older site than the
 *  version its save goes against; "gone" when the site is not in the page's version. Versions only go up. */
export function formView(o: { siteId: string | null; found: boolean; pageVersion: number | null; awaitVersion: number | null }): "form" | "loading" | "gone" {
  if (!o.siteId) return "form";
  if (o.awaitVersion !== null && (o.pageVersion === null || o.pageVersion < o.awaitVersion)) return "loading";
  return o.found ? "form" : "gone";
}

/** "24.582612, 90.394811", as Google Maps copies a point, into the two boxes; anything else is null. */
export function splitLatLng(text: string): { lat: string; lng: string } | null {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  return m ? { lat: m[1], lng: m[2] } : null;
}
