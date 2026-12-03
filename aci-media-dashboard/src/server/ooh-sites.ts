import { z } from "zod";
import { detectFileType } from "@/lib/ingest/detect";
import { ReadError } from "@/lib/ingest/read-result";
import { readOohSites, type OohSiteRow } from "@/lib/ingest/readers/ooh-sites";
import { openWorkbook, type Workbook } from "@/lib/ingest/workbook";
import { checkXlsxBytes } from "@/lib/ingest/xlsx-check";
import { INVALID_INPUT } from "@/lib/messages";
import { MAX_NAME_CHARS, normName } from "@/lib/names-normal";
import {
  BAD_COST, COORD_MESSAGE, END_BEFORE_START, LOCATION_REQUIRED, MAX_BRAND_CHARS, MAX_PHOTOS, NO_SUCH_SITE, NOT_A_PHOTO, OUTSIDE_MAP, PHOTO_TOO_LARGE,
  SiteFieldsSchema, TOO_MANY_PHOTOS,
  addPhoto, addSites, deleteSite, editSite, mergeMaster, parsePaste, removePhoto, setPin, sitesVersion, unknownBrands,
} from "@/lib/ooh/edits";
import { OOH_SITES_KEY, type OohSite } from "@/lib/ooh/site";
import { applyCatalogChanges, cleanName, getCatalog, type CatalogChange } from "@/store/catalog";
import type { Store, StoreTx } from "@/store/client";
import { activeIfCurrentTx, getActiveData, publishVersionsTx, type DatasetSource } from "@/store/datasets";
import { MAX_PHOTO_BYTES, PHOTO_ID_RE, savePhoto, type PhotoType } from "@/store/ooh-photos";
import { ValidationError } from "./errors";
import { saveTx } from "./save-tx";

// The OOH sites write service (Phase 4 slice B): master-sheet upload, single-site changes and photos. Every change is a
// new version of the "ooh-sites" dataset, made inside one write transaction that first checks the version the admin
// opened (activeIfCurrentTx). Untrusted input: every id and business slug is checked here before it is used.

export const NOT_MASTER = "This isn't the Billboard master sheet. Choose the ACI CB Media Billboard Master Sheet (.xlsx).";
export const NO_BUSINESS = "That business doesn't exist.";
export const ONE_MASTER = "Choose one master sheet.";
const NO_ROWS = "No rows to add.";
// The photo messages live in @/lib/ooh/edits, so the browser's shrinker refuses with the same text.
export { NOT_A_PHOTO, PHOTO_TOO_LARGE };
/** Our messages outside the site fields; any other zod issue becomes INVALID_INPUT, so no schema detail reaches the screen. */
const KNOWN = new Set([LOCATION_REQUIRED, COORD_MESSAGE, END_BEFORE_START, BAD_COST, OUTSIDE_MAP, NO_SUCH_SITE]);
const MAX_PASTE_CHARS = 1_000_000;

export type NewBrand = { name: string; businessSlug: string };
export type MasterPreview = {
  fileName: string; rows: number; updated: number; added: number; kept: number; warnings: string[]; unknownBrands: string[];
  baseVersionId: number | null;
};
type MasterFile = { name: string; bytes: Uint8Array };
type Saved = { versionId: number; summary: string };

export const newHexId = (): string => crypto.randomUUID().replace(/-/g, "");

// ---- Input -----------------------------------------------------------------------------------------------------

const baseVersionId = z.number().int().positive().nullable();
/** A new brand is a part of a brand cell, so it may be as long as the cell; one too long for the Brands list is skipped. */
const newBrands = z.array(z.object({ name: z.string().trim().min(1).max(MAX_BRAND_CHARS), businessSlug: z.string().min(1).max(60) })).max(200);
/** A site or photo id: the server's 32 lowercase hex, checked for shape before any lookup. */
const hexId = z.string({ error: NO_SUCH_SITE }).regex(PHOTO_ID_RE, { error: NO_SUCH_SITE });

const PublishMasterSchema = z.object({ baseVersionId, newBrands });

export const SiteChangeSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("add"), baseVersionId, fields: SiteFieldsSchema, newBrands }),
  z.object({ op: z.literal("edit"), baseVersionId, siteId: hexId, fields: SiteFieldsSchema, newBrands }),
  z.object({ op: z.literal("delete"), baseVersionId, siteId: hexId }),
  z.object({ op: z.literal("pin"), baseVersionId, siteId: hexId, lat: z.number(), lng: z.number() }),
  z.object({ op: z.literal("paste"), baseVersionId, text: z.string().max(MAX_PASTE_CHARS), newBrands }),
  z.object({ op: z.literal("removePhoto"), baseVersionId, siteId: hexId, photoId: hexId }),
]);
type SiteChange = z.infer<typeof SiteChangeSchema>;

const PhotoInputSchema = z.object({ baseVersionId, siteId: hexId });

/** Every site-field message is written for the admin (Task 2), so it is shown as is; anything else must be one of ours. */
function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const r = schema.safeParse(input);
  if (r.success) return r.data;
  const shown = r.error.issues.find((i) => i.path[0] === "fields" || KNOWN.has(i.message));
  throw new ValidationError(shown?.message ?? INVALID_INPUT);
}

// ---- Shared steps ----------------------------------------------------------------------------------------------

async function publishSites(tx: StoreTx, sites: OohSite[], summary: string, source: DatasetSource, extra: { warnings?: string[]; file?: MasterFile } = {}): Promise<Saved> {
  const v = sitesVersion(sites, summary, extra.warnings);
  const file = extra.file ? { name: extra.file.name, bytes: Buffer.from(extra.file.bytes) } : undefined;
  const [versionId] = await publishVersionsTx(tx, [{ ...v, source, file }]);
  return { versionId, summary };
}

/**
 * Adds the brands the admin placed, inside the version's transaction. Every business must be visible on the list, even for
 * a name that ends up skipped. Only names in this change's unknown list, and not on the list already, are added.
 */
async function addNewBrands(tx: StoreTx, list: NewBrand[], sites: Pick<OohSite, "brand">[]): Promise<void> {
  const catalog = await getCatalog(tx);
  const unknown = new Set(unknownBrands(sites, catalog.brandOf).map(normName));
  const changes: CatalogChange[] = [];
  const seen = new Set<string>();
  for (const nb of list) {
    const biz = catalog.businesses.find((b) => b.slug === nb.businessSlug && !b.hidden);
    if (!biz) throw new ValidationError(NO_BUSINESS);
    // Longer than a Brands list name: it stays not on the list (unknown brands never block), and the save goes on.
    if (nb.name.trim().replace(/\s+/g, " ").length > MAX_NAME_CHARS) continue;
    const name = cleanName(nb.name);
    const key = normName(name);
    if (!unknown.has(key) || seen.has(key) || catalog.brandOf(name)) continue;
    seen.add(key);
    changes.push({ op: "addBrand", name, businessSlug: biz.slug });
  }
  if (changes.length) await applyCatalogChanges(tx, changes);
}

// ---- Master sheet ----------------------------------------------------------------------------------------------

/** His master sheet's rows and the reader's warnings. Anything that isn't that sheet is refused with a plain message. */
function readMaster(file: MasterFile): { rows: OohSiteRow[]; warnings: string[] } {
  const check = checkXlsxBytes(file.bytes); // never parse a file that could unpack past the cap
  if (!check.ok) throw new ValidationError(check.reason);
  let wb: Workbook;
  try {
    wb = openWorkbook(file.bytes);
  } catch {
    throw new ValidationError(NOT_MASTER);
  }
  const d = detectFileType(wb);
  if (d.status !== "sure" || d.type !== "ooh-sites") throw new ValidationError(NOT_MASTER);
  try {
    const r = readOohSites(wb);
    return { rows: r.data, warnings: r.warnings };
  } catch (e) {
    if (e instanceof ReadError) throw new ValidationError(e.message);
    throw e;
  }
}

export async function previewMaster(store: Store, file: MasterFile): Promise<MasterPreview> {
  const { rows, warnings } = readMaster(file);
  const active = await getActiveData<OohSite[]>(store, OOH_SITES_KEY);
  const merged = mergeMaster(active?.data ?? [], rows, newHexId);
  const catalog = await getCatalog(store);
  return {
    fileName: file.name, rows: rows.length, updated: merged.updated, added: merged.added, kept: merged.kept, warnings,
    unknownBrands: unknownBrands(merged.sites, catalog.brandOf), baseVersionId: active?.versionId ?? null,
  };
}

export async function publishMaster(store: Store, file: MasterFile, input: unknown): Promise<Saved> {
  const { baseVersionId: base, newBrands: list } = parse(PublishMasterSchema, input);
  const { rows, warnings } = readMaster(file);
  return saveTx(store, async (tx) => {
    const active = await activeIfCurrentTx<OohSite[]>(tx, OOH_SITES_KEY, base);
    const merged = mergeMaster(active?.data ?? [], rows, newHexId); // merged again here: the preview is never trusted
    await addNewBrands(tx, list, merged.sites);
    const summary = `Master sheet: ${merged.updated} updated, ${merged.added} new, ${merged.kept} kept.`;
    return publishSites(tx, merged.sites, summary, "upload", { warnings, file });
  });
}

// ---- Single-site changes ---------------------------------------------------------------------------------------

const locationOf = (sites: OohSite[], id: string): string => {
  const s = sites.find((x) => x.id === id);
  if (!s) throw new ValidationError(NO_SUCH_SITE);
  return s.location;
};

async function applyChange(tx: StoreTx, sites: OohSite[], change: SiteChange, newId: () => string): Promise<Saved & { siteId?: string }> {
  switch (change.op) {
    case "add": {
      const siteId = newId();
      const next = addSites(sites, [change.fields], () => siteId);
      await addNewBrands(tx, change.newBrands, [change.fields]);
      return { ...(await publishSites(tx, next, `Added ${change.fields.location}`, "manual")), siteId };
    }
    case "edit": {
      const next = editSite(sites, change.siteId, change.fields);
      await addNewBrands(tx, change.newBrands, [change.fields]);
      return publishSites(tx, next, `Edited ${change.fields.location}`, "manual");
    }
    case "delete": {
      const { sites: next, removed } = deleteSite(sites, change.siteId);
      return publishSites(tx, next, `Deleted ${removed.location}`, "manual");
    }
    case "pin": {
      const next = setPin(sites, change.siteId, change.lat, change.lng);
      return publishSites(tx, next, `Pin set for ${locationOf(sites, change.siteId)}`, "manual");
    }
    case "paste": {
      const { rows } = parsePaste(change.text);
      if (rows.length === 0) throw new ValidationError(NO_ROWS);
      const next = addSites(sites, rows, newId);
      await addNewBrands(tx, change.newBrands, rows);
      return publishSites(tx, next, `Pasted ${rows.length} ${rows.length === 1 ? "site" : "sites"}`, "manual");
    }
    case "removePhoto": {
      const next = removePhoto(sites, change.siteId, change.photoId);
      return publishSites(tx, next, `Photo removed from ${locationOf(sites, change.siteId)}`, "manual");
    }
  }
}

/** One site change (add, edit, delete, pin, paste, removePhoto) as a new manual version, if nobody changed the sites since `baseVersionId`. */
export async function saveSiteChange(store: Store, input: unknown, newId: () => string = newHexId): Promise<Saved & { siteId?: string }> {
  const change = parse(SiteChangeSchema, input);
  return saveTx(store, async (tx) => {
    const active = await activeIfCurrentTx<OohSite[]>(tx, OOH_SITES_KEY, change.baseVersionId);
    return applyChange(tx, active?.data ?? [], change, newId);
  });
}

// ---- Photos ----------------------------------------------------------------------------------------------------

const startsWith = (bytes: Uint8Array, sig: number[], at = 0): boolean =>
  bytes.length >= at + sig.length && sig.every((b, i) => bytes[at + i] === b);
const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));

/** The photo's type from its first bytes, never from the client: JPEG, PNG or WebP, else null. */
export function sniffImage(bytes: Uint8Array): PhotoType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return "image/webp";
  return null;
}

/** Stores a photo's bytes and adds its id to the site, as one new manual version. The ids arrive raw from the form; zod checks them. */
export async function addSitePhoto(
  store: Store, input: { baseVersionId: unknown; siteId: unknown; bytes: Uint8Array }, newId: () => string = newHexId,
): Promise<{ versionId: number; photoId: string }> {
  const { baseVersionId: base, siteId } = parse(PhotoInputSchema, { baseVersionId: input.baseVersionId, siteId: input.siteId });
  const bytes = input.bytes;
  const type = bytes instanceof Uint8Array ? sniffImage(bytes) : null;
  if (!type) throw new ValidationError(NOT_A_PHOTO);
  if (bytes.length > MAX_PHOTO_BYTES) throw new ValidationError(PHOTO_TOO_LARGE);
  return saveTx(store, async (tx) => {
    const active = await activeIfCurrentTx<OohSite[]>(tx, OOH_SITES_KEY, base);
    const sites = active?.data ?? [];
    const site = sites.find((s) => s.id === siteId);
    if (!site) throw new ValidationError(NO_SUCH_SITE);
    if (site.photos.length >= MAX_PHOTOS) throw new ValidationError(TOO_MANY_PHOTOS);
    const photoId = newId();
    await savePhoto(tx, { id: photoId, type, bytes: Buffer.from(bytes) });
    const { versionId } = await publishSites(tx, addPhoto(sites, siteId, photoId), `Photo added to ${site.location}`, "manual");
    return { versionId, photoId };
  });
}
