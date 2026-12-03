import { z } from "zod";
import type { OohSiteRow } from "@/lib/ingest/readers/ooh-sites";
import type { ManualVersion } from "@/lib/manual/rules";
import { INVALID_INPUT } from "@/lib/messages";
import { isIsoDate } from "@/lib/month";
import { normName } from "@/lib/names-normal";
import { ValidationError } from "@/lib/errors";
import { brandParts } from "./business";
import { inBangladeshBox } from "./divisions";
import { OOH_SITES_KEY, siteFromRow, type OohSite } from "./site";

// The OOH site edits: field rules, master sheet merge, paste parsing and single-site changes. Pure: ids come in from the caller.

export const LOCATION_REQUIRED = "Location is required.";
export const COORD_MESSAGE = "Latitude must be 20–27 and longitude 88–93 for Bangladesh.";
export const END_BEFORE_START = "End date can't be before the start date.";
export const BAD_COST = "Cost must be 0 or more.";
export const OUTSIDE_MAP = "That point is outside Bangladesh. Click inside the map.";
export const TOO_MANY_PHOTOS = "Up to 4 photos per site.";
export const NO_SUCH_SITE = "That site isn't on the list any more. Reload and try again.";
export const DUPLICATE_PHOTO = "That photo is already on this site.";
export const SL_MESSAGE = "SL must be a whole number from 0 to 100000.";
export const COST_TOO_LARGE = "Cost is too large.";
export const BAD_DATE = "Dates must be real dates (yyyy-mm-dd).";
export const tooLong = (field: string, max: number): string => `${field} is too long (${max} characters at most).`;
export const notText = (field: string): string => `${field} must be text.`;
/** A site's brand cell: several brands, "/"-separated, so longer than one name on the Brands list. */
export const MAX_BRAND_CHARS = 500;
export const MAX_PHOTOS = 4;
export const NOT_A_PHOTO = "Use a JPG, PNG or WebP photo.";
export const PHOTO_TOO_LARGE = "That photo is too large (max 20 MB).";

export type SiteFields = Omit<OohSite, "id" | "photos">;

const text = (field: string, max: number) => z.string({ error: notText(field) }).trim().max(max, { error: tooLong(field, max) });
const day = z.string({ error: BAD_DATE }).refine((v) => v === "" || isIsoDate(v), { error: BAD_DATE });
const coord = (min: number, max: number) =>
  z.number({ error: COORD_MESSAGE }).min(min, { error: COORD_MESSAGE }).max(max, { error: COORD_MESSAGE }).nullable();

export const SiteFieldsSchema: z.ZodType<SiteFields> = z
  .object({
    sl: z.number({ error: SL_MESSAGE }).int({ error: SL_MESSAGE }).min(0, { error: SL_MESSAGE }).max(100000, { error: SL_MESSAGE }).nullable(),
    location: z.string({ error: LOCATION_REQUIRED }).trim().min(1, { error: LOCATION_REQUIRED }).max(200, { error: tooLong("Location", 200) }),
    city: text("City", 120), brand: text("Brand", MAX_BRAND_CHARS), size: text("Size", 120),
    start: day, end: day,
    cost: z.number({ error: BAD_COST }).min(0, { error: BAD_COST }).max(1e12, { error: COST_TOO_LARGE }).nullable(),
    vendor: text("Vendor", 200),
    lat: coord(20, 27), lng: coord(88, 93),
  }, { error: INVALID_INPUT })
  .superRefine((f, ctx) => {
    if ((f.lat === null) !== (f.lng === null)) ctx.addIssue({ code: "custom", path: ["lat"], message: COORD_MESSAGE });
    if (f.start && f.end && f.end < f.start) ctx.addIssue({ code: "custom", path: ["end"], message: END_BEFORE_START });
  });

// ---- Master sheet merge -------------------------------------------------------------------------------------

export type MergeResult = { sites: OohSite[]; updated: number; added: number; kept: number };

/** A row updates the site with its SL, else the site with its location; each site is matched at most once. SL matches are
 *  made first for the whole sheet, so a location match never takes a site a later row names by SL. */
export function mergeMaster(existing: OohSite[], rows: OohSiteRow[], newId: () => string): MergeResult {
  const incoming = rows.map((r) => siteFromRow(r, ""));
  const matchOf: (number | undefined)[] = new Array(rows.length);
  const taken = new Set<number>();
  const claim = (i: number, j: number): void => { matchOf[i] = j; taken.add(j); };

  incoming.forEach((s, i) => {
    if (s.sl === null) return;
    const j = existing.findIndex((e, k) => !taken.has(k) && e.sl === s.sl);
    if (j >= 0) claim(i, j);
  });
  incoming.forEach((s, i) => {
    if (matchOf[i] !== undefined) return;
    const key = normName(s.location);
    const j = existing.findIndex((e, k) => !taken.has(k) && normName(e.location) === key);
    if (j >= 0) claim(i, j);
  });

  const sites = [...existing];
  const added: OohSite[] = [];
  incoming.forEach((s, i) => {
    const j = matchOf[i];
    if (j === undefined) { added.push({ ...s, id: newId() }); return; }
    const old = existing[j];
    sites[j] = { ...s, id: old.id, sl: s.sl ?? old.sl, city: s.city || old.city, photos: old.photos };
  });
  return { sites: [...sites, ...added], updated: taken.size, added: added.length, kept: existing.length - taken.size };
}

// ---- Paste --------------------------------------------------------------------------------------------------

export type PasteResult = { rows: SiteFields[]; skipped: { line: number; text: string; reason: string }[] };

const OUTSIDE_BD = "Latitude/longitude outside Bangladesh.";

/** null for an empty cell, NaN for a cell that isn't a number once commas and spaces are removed. */
function pasteNumber(cell: string): number | null {
  const t = cell.replace(/[,\s]/g, "");
  if (!t) return null;
  return /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(t) ? Number(t) : Number.NaN;
}
const isNumber = (n: number | null): n is number => n !== null && !Number.isNaN(n);

type PasteRecord = { line: number; raw: string; cells: string[] };

/** Index of the quote that closes a quoted cell whose text starts at `from` ("" is a quote inside it), or -1. */
function closingQuote(text: string, from: number): number {
  for (let j = from; j < text.length; j++) {
    if (text[j] !== '"') continue;
    if (text[j + 1] === '"') { j++; continue; }
    return j;
  }
  return -1;
}

const lineBreaks = (s: string): number => (s.match(/\r\n|\r|\n/g) ?? []).length;

/** Splits clipboard text the way Excel and Google Sheets write it: tabs between cells, line breaks between rows. A cell that
 *  starts with a double quote is quoted: it may hold tabs and line breaks, and "" inside it is one quote. A quote that never
 *  closes is plain text. `line` is the 1-based text line the row starts on. */
function pasteRecords(text: string): PasteRecord[] {
  const out: PasteRecord[] = [];
  let i = 0;
  let line = 1;
  while (i < text.length) {
    const start = i;
    const startLine = line;
    const cells: string[] = [];
    for (;;) {
      let cell = "";
      if (text[i] === '"') {
        const close = closingQuote(text, i + 1);
        if (close >= 0) {
          const body = text.slice(i + 1, close);
          cell = body.replace(/""/g, '"');
          line += lineBreaks(body);
          i = close + 1;
        }
      }
      while (i < text.length && text[i] !== "\t" && text[i] !== "\n" && text[i] !== "\r") cell += text[i++];
      cells.push(cell.trim());
      if (text[i] !== "\t") break;
      i++;
    }
    const end = i;
    if (text[i] === "\r") i++;
    if (text[i] === "\n") i++;
    if (i > end) line++;
    out.push({ line: startLine, raw: text.slice(start, end), cells });
  }
  return out;
}

/** The master-sheet reader's brand rule (readOohSites), so a pasted site and an uploaded one store the same text. */
const pasteBrand = (cell: string): string => cell.split("/").map((s) => s.trim()).filter(Boolean).join(" / ");

/** The master-sheet reader's text rules (readOohSites): whitespace, line breaks included, squeezed to one space and trimmed;
 *  location also loses a trailing ".". The reader keeps them inline, so they are restated here, and a test reads the same
 *  cells through readOohSites and parsePaste to keep the two in step. */
const squeeze = (cell: string): string => cell.replace(/\s+/g, " ").trim();
const pasteLocation = (cell: string): string => squeeze(cell).replace(/\.$/, "");

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** yyyy-mm-dd, d/m/yyyy, dd/mm/yyyy or dd-Mon-yyyy (English short month, any case) as yyyy-mm-dd. Text it can't read as a
 *  real date comes back unchanged, so the field rules refuse it with their plain message instead of blanking it. */
function pasteDate(cell: string): string {
  const t = cell.trim();
  if (!t || /^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  let day: string, month: number, year: string;
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  const named = /^(\d{1,2})-([a-z]{3})-(\d{4})$/i.exec(t);
  if (slash) [day, month, year] = [slash[1], Number(slash[2]), slash[3]];
  else if (named && MONTHS.includes(named[2].toLowerCase())) [day, month, year] = [named[1], MONTHS.indexOf(named[2].toLowerCase()) + 1, named[3]];
  else return t;
  const iso = `${year}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`;
  return isIsoDate(iso) ? iso : t;
}

/** Rows copied from a sheet: tab-separated, Sl · Location · Brand · Size · Start · End · Amount · Vendor · Latitude · Longitude. */
export function parsePaste(text: string): PasteResult {
  const rows: SiteFields[] = [];
  const skipped: PasteResult["skipped"] = [];
  let first = true;
  for (const { line, raw, cells } of pasteRecords(text)) {
    if (cells.every((x) => !x)) continue;
    const cell = (k: number): string => cells[k] ?? "";
    const isFirst = first;
    first = false;
    const heading = /location/i.test(cell(1)) && !isNumber(pasteNumber(cell(8))) && !isNumber(pasteNumber(cell(0)));
    if (isFirst && heading) continue;

    const skip = (reason: string): void => { skipped.push({ line, text: raw, reason }); };
    const location = pasteLocation(cell(1));
    if (!location) { skip("No location."); continue; }
    const sl = pasteNumber(cell(0));
    if (sl !== null && Number.isNaN(sl)) { skip("SL isn't a number."); continue; }
    const cost = pasteNumber(cell(6));
    if (cost !== null && Number.isNaN(cost)) { skip("Amount isn't a number."); continue; }
    const lat = pasteNumber(cell(8));
    if (lat !== null && Number.isNaN(lat)) { skip("Latitude isn't a number."); continue; }
    const lng = pasteNumber(cell(9));
    if (lng !== null && Number.isNaN(lng)) { skip("Longitude isn't a number."); continue; }
    if ((lat === null) !== (lng === null)) { skip(OUTSIDE_BD); continue; }
    if (lat !== null && lng !== null && (lat < 20 || lat > 27 || lng < 88 || lng > 93)) { skip(OUTSIDE_BD); continue; }

    // As the master-sheet reader does: SL 0 is blank, and cost is rounded to 2 decimals.
    const r = SiteFieldsSchema.safeParse({
      sl: sl || null, location, city: "", brand: pasteBrand(cell(2)), size: squeeze(cell(3)),
      start: pasteDate(cell(4)), end: pasteDate(cell(5)), cost: cost === null ? null : Math.round(cost * 100) / 100,
      vendor: cell(7), lat, lng,
    });
    if (r.success) rows.push(r.data);
    else skip(r.error.issues[0].message);
  }
  return { rows, skipped };
}

// ---- Single-site edits --------------------------------------------------------------------------------------

function indexOf(sites: OohSite[], id: string): number {
  const i = sites.findIndex((s) => s.id === id);
  if (i < 0) throw new ValidationError(NO_SUCH_SITE);
  return i;
}

function replaceAt(sites: OohSite[], i: number, s: OohSite): OohSite[] {
  return sites.map((x, k) => (k === i ? s : x));
}

export function addSites(sites: OohSite[], fields: SiteFields[], newId: () => string): OohSite[] {
  // The server-made id and an empty photo list win over any id/photos key the fields carry.
  return [...sites, ...fields.map((f) => ({ ...f, id: newId(), photos: [] }))];
}

export function editSite(sites: OohSite[], id: string, fields: SiteFields): OohSite[] {
  const i = indexOf(sites, id);
  // The site's id and stored photos win over any id/photos key the fields carry.
  return replaceAt(sites, i, { ...fields, id, photos: sites[i].photos });
}

export function deleteSite(sites: OohSite[], id: string): { sites: OohSite[]; removed: OohSite } {
  const i = indexOf(sites, id);
  return { sites: sites.filter((_, k) => k !== i), removed: sites[i] };
}

/** Map pin coordinates are kept to 6 decimals (about 0.1 m). */
export const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;

export function setPin(sites: OohSite[], id: string, lat: number, lng: number): OohSite[] {
  const i = indexOf(sites, id);
  if (!inBangladeshBox(lat, lng)) throw new ValidationError(OUTSIDE_MAP);
  return replaceAt(sites, i, { ...sites[i], lat: round6(lat), lng: round6(lng) });
}

export function addPhoto(sites: OohSite[], id: string, photoId: string): OohSite[] {
  const i = indexOf(sites, id);
  if (sites[i].photos.includes(photoId)) throw new ValidationError(DUPLICATE_PHOTO);
  if (sites[i].photos.length >= MAX_PHOTOS) throw new ValidationError(TOO_MANY_PHOTOS);
  return replaceAt(sites, i, { ...sites[i], photos: [...sites[i].photos, photoId] });
}

export function removePhoto(sites: OohSite[], id: string, photoId: string): OohSite[] {
  const i = indexOf(sites, id);
  if (!sites[i].photos.includes(photoId)) throw new ValidationError(NO_SUCH_SITE);
  return replaceAt(sites, i, { ...sites[i], photos: sites[i].photos.filter((p) => p !== photoId) });
}

// ---- Brands and versions ------------------------------------------------------------------------------------

/** Brands in the sites' brand text that the Brands list doesn't know: once each (normName), first spelling, first-seen order. */
export function unknownBrands(sites: Pick<OohSite, "brand">[], brandOf: (n: string) => unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of sites) for (const part of brandParts(s.brand)) {
    const key = normName(part);
    if (seen.has(key) || brandOf(part)) continue;
    seen.add(key);
    out.push(part);
  }
  return out;
}

export function sitesVersion(sites: OohSite[], summary: string, warnings: string[] = []): ManualVersion<OohSite[]> {
  const n = sites.length;
  return {
    datasetKey: OOH_SITES_KEY, kind: "ooh-sites", label: `OOH sites, ${n} ${n === 1 ? "site" : "sites"}`,
    summary: { summary, months: [], rowCount: n, warnings }, data: sites,
  };
}
