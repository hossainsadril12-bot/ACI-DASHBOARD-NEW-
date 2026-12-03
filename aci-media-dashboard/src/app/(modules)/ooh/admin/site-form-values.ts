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

/** "24.582612, 90.394811", as Google Maps copies a point, into the two boxes; anything else is null. */
export function splitLatLng(text: string): { lat: string; lng: string } | null {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  return m ? { lat: m[1], lng: m[2] } : null;
}
