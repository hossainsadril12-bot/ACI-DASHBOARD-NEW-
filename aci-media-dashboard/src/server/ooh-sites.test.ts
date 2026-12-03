import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { readOohSites } from "@/lib/ingest/readers/ooh-sites";
import { clientFile, hasClientFiles, makeXlsx } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import {
  BAD_COST, COORD_MESSAGE, END_BEFORE_START, LOCATION_REQUIRED, NO_SUCH_SITE, OUTSIDE_MAP, TOO_MANY_PHOTOS, sitesVersion, type SiteFields,
} from "@/lib/ooh/edits";
import { OOH_SITES_KEY, type OohSite } from "@/lib/ooh/site";
import { createBrand, createBusiness, getCatalog, setBusinessHidden } from "@/store/catalog";
import type { Store } from "@/store/client";
import { STALE_MESSAGE, getActiveData, listHistory, publishVersion } from "@/store/datasets";
import { getFile } from "@/store/files";
import { MAX_PHOTO_BYTES, getPhoto, savePhoto } from "@/store/ooh-photos";
import { createTestStore } from "@/store/test-store";
import { ValidationError } from "./errors";
import {
  NOT_MASTER, NO_BUSINESS, addSitePhoto, newHexId, previewMaster, publishMaster, saveSiteChange, sniffImage,
} from "./ooh-sites";

const MASTER = "ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx";
const INVALID_INPUT = "Some values could not be saved. Check them and try again.";
const NOT_A_PHOTO = "Use a JPG, PNG or WebP photo.";
const PHOTO_TOO_LARGE = "That photo is too large (max 20 MB).";

const opened: Store[] = [];
afterAll(() => { for (const s of opened.splice(0)) s.$client.close(); });

/** 32 lowercase hex characters, like the server's ids. */
const hex = (n: number): string => n.toString(16).padStart(32, "0");
const ids = (from = 0x1000) => { let i = from; return () => hex(++i); };

const fields = (over: Partial<SiteFields> = {}): SiteFields => ({
  sl: 1, location: "Gulshan 1", city: "Dhaka", brand: "Savlon", size: "W 20' x H 10'",
  start: "2026-11-01", end: "2026-11-30", cost: 1000, vendor: "V", lat: 23.78, lng: 90.41, ...over,
});
const site = (id: string, over: Partial<OohSite> = {}): OohSite => ({ id, ...fields(), photos: [], ...over });

const JPEG = (n = 16) => { const b = new Uint8Array(n); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; };
const PNG = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const WEBP = () => new Uint8Array([...Buffer.from("RIFF"), 4, 0, 0, 0, ...Buffer.from("WEBPVP8 ")]);

let store: Store;
const versions = async () => (await listHistory(store)).length;
const activeSites = async () => (await getActiveData<OohSite[]>(store, OOH_SITES_KEY))?.data ?? [];
const seed = async (sites: OohSite[]) =>
  (await publishVersion(store, { ...sitesVersion(sites, "seed"), source: "manual" })).versionId;

beforeEach(async () => {
  store = await createTestStore();
  opened.push(store);
  await createBusiness(store, "Salt");
  await createBusiness(store, "Toiletries");
  await createBusiness(store, "Old Co");
  await setBusinessHidden(store, "old-co", true);
  await createBrand(store, "toiletries", "Savlon");
});

async function refused(p: Promise<unknown>, message: string): Promise<void> {
  const e = await p.then(() => null, (err: unknown) => err);
  expect(e).toBeInstanceOf(ValidationError);
  expect((e as Error).message).toBe(message);
}

// ---- Master sheet ----------------------------------------------------------------------------------------------

describe.skipIf(!hasClientFiles)("previewMaster and publishMaster on his master sheet", () => {
  const file = () => ({ name: MASTER, bytes: new Uint8Array(clientFile(MASTER)) });

  it("previews his 40 sites on an empty store as 40 new, with the reader's warnings and no base version", async () => {
    const p = await previewMaster(store, file());
    const read = readOohSites(openWorkbook(new Uint8Array(clientFile(MASTER))));
    expect(p).toMatchObject({ fileName: MASTER, rows: 40, updated: 0, added: 40, kept: 0, baseVersionId: null });
    expect(p.warnings).toEqual(read.warnings);
    // SL 1 is "ACI Pure Salt" in his sheet; nothing but Savlon is on the list.
    expect(p.unknownBrands).toContain("ACI Pure Salt");
    expect(await versions()).toBe(0);
  });

  it("publishes an upload version that keeps his file, then a second preview updates all 40", async () => {
    const res = await publishMaster(store, file(), { baseVersionId: null, newBrands: [] });
    expect(res.summary).toBe("Master sheet: 0 updated, 40 new, 0 kept.");
    const [h] = await listHistory(store);
    expect(h).toMatchObject({ versionId: res.versionId, datasetKey: OOH_SITES_KEY, kind: "ooh-sites", source: "upload", fileName: MASTER });
    expect(Buffer.compare((await getFile(store, h.fileId!))!.bytes, clientFile(MASTER))).toBe(0);
    const sites = await activeSites();
    expect(sites).toHaveLength(40);
    for (const s of sites) expect(s.id).toMatch(/^[0-9a-f]{32}$/);

    const again = await previewMaster(store, file());
    expect(again).toMatchObject({ rows: 40, updated: 40, added: 0, kept: 0, baseVersionId: res.versionId });

    const second = await publishMaster(store, file(), { baseVersionId: res.versionId, newBrands: [] });
    expect(second.summary).toBe("Master sheet: 40 updated, 0 new, 0 kept.");
    expect((await activeSites()).map((s) => s.id)).toEqual(sites.map((s) => s.id));
  });

  it("refuses a stale base version and writes nothing", async () => {
    await publishMaster(store, file(), { baseVersionId: null, newBrands: [] });
    await refused(publishMaster(store, file(), { baseVersionId: null, newBrands: [] }), STALE_MESSAGE);
    expect(await versions()).toBe(1);
  });

  it("lets exactly one of two publishes from the same base through (race)", async () => {
    const results = await Promise.allSettled([
      publishMaster(store, file(), { baseVersionId: null, newBrands: [] }),
      publishMaster(store, file(), { baseVersionId: null, newBrands: [] }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const loser = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(loser.reason).toBeInstanceOf(ValidationError);
    expect(loser.reason.message).toBe(STALE_MESSAGE);
    expect(await versions()).toBe(1);
    expect(await activeSites()).toHaveLength(40);
  });

  it.each([
    ["a hidden business", "old-co"],
    ["a business that doesn't exist", "no-such-business"],
  ])("refuses a new brand under %s and writes nothing", async (_name, businessSlug) => {
    await refused(publishMaster(store, file(), { baseVersionId: null, newBrands: [{ name: "ACI Pure Salt", businessSlug }] }), NO_BUSINESS);
    expect(await versions()).toBe(0);
    expect((await getCatalog(store)).brandOf("ACI Pure Salt")).toBeNull();
  });

  it("adds a brand from the sheet's unknown list in the same transaction, and only those", async () => {
    await publishMaster(store, file(), {
      baseVersionId: null,
      newBrands: [{ name: " ACI Pure Salt ", businessSlug: "salt" }, { name: "Not In His Sheet", businessSlug: "salt" }],
    });
    const catalog = await getCatalog(store);
    expect(catalog.brandOf("ACI Pure Salt")).toMatchObject({ name: "ACI Pure Salt", businessSlug: "salt" });
    expect(catalog.brandOf("Not In His Sheet")).toBeNull();
    expect((await previewMaster(store, file())).unknownBrands).not.toContain("ACI Pure Salt");
  });

  it("adds no brand when the version is refused as stale", async () => {
    await publishMaster(store, file(), { baseVersionId: null, newBrands: [] });
    await refused(publishMaster(store, file(), { baseVersionId: null, newBrands: [{ name: "ACI Pure Salt", businessSlug: "salt" }] }), STALE_MESSAGE);
    expect((await getCatalog(store)).brandOf("ACI Pure Salt")).toBeNull();
  });

  it.each([
    ["version id 0", { baseVersionId: 0, newBrands: [] }],
    ["no newBrands", { baseVersionId: null }],
    ["201 new brands", { baseVersionId: null, newBrands: Array.from({ length: 201 }, (_, i) => ({ name: `B${i}`, businessSlug: "salt" })) }],
    ["a blank brand name", { baseVersionId: null, newBrands: [{ name: "  ", businessSlug: "salt" }] }],
  ])("refuses %s with the plain message", async (_name, input) => {
    await refused(publishMaster(store, file(), input), INVALID_INPUT);
    expect(await versions()).toBe(0);
  });
});

describe("previewMaster and publishMaster on other files", () => {
  const xlsx = (rows: unknown[][], name = "Sheet1") => ({ name: "file.xlsx", bytes: new Uint8Array(makeXlsx([{ name, rows }])) });

  it("refuses a file that isn't the Billboard master sheet", async () => {
    const fy = xlsx([["Business", "Brand", "Media"], ["Brand", "Media", "Jul"], ["Savlon", "TV", 1]], "Final Report");
    await refused(previewMaster(store, fy), NOT_MASTER);
    await refused(publishMaster(store, fy, { baseVersionId: null, newBrands: [] }), NOT_MASTER);
    expect(await versions()).toBe(0);
  });

  it("refuses bytes that aren't an Excel file, before opening them", async () => {
    const text = { name: "sites.xlsx", bytes: new TextEncoder().encode("SL,OOH Location,Latitude,Longitude") };
    await expect(previewMaster(store, text)).rejects.toThrow(/not an Excel \(\.xlsx\) file/);
  });

  it("turns the reader's refusal into a plain message", async () => {
    // Detected as the master sheet ("latitude" anywhere in a cell), but the reader wants a cell starting with "Lat".
    const odd = xlsx([["SL", "OOH Location", "GPS Latitude", "GPS Longitude"], [1, "Gulshan", 23.7, 90.4]]);
    await refused(previewMaster(store, odd), 'Couldn\'t find the header row (it needs "OOH Location" and "Latitude").');
  });
});

// ---- Single-site changes ---------------------------------------------------------------------------------------

describe("saveSiteChange", () => {
  const A = hex(0xa), B = hex(0xb), P1 = hex(0x01), P2 = hex(0x02);
  const two = () => [site(A, { location: "Gulshan 1", photos: [P1, P2] }), site(B, { sl: 2, location: "Banani 11" })];

  it("adds a site with a server id: Added <location>", async () => {
    const res = await saveSiteChange(store, { op: "add", baseVersionId: null, fields: fields({ location: "Mohakhali" }), newBrands: [] }, ids());
    expect(res.summary).toBe("Added Mohakhali");
    expect(res.siteId).toBe(hex(0x1001));
    const [h] = await listHistory(store);
    expect(h).toMatchObject({ versionId: res.versionId, source: "manual", fileId: null });
    expect(await activeSites()).toEqual([{ ...fields({ location: "Mohakhali" }), id: hex(0x1001), photos: [] }]);
  });

  // A brand cell may be 500 characters, but a Brands list name at most 120: a pick for a longer part must not fail the
  // whole save. The long part stays off the list (unknown brands never block); the other pick is added.
  it("saves a site whose brand part is longer than the Brands list allows, with a pick for it", async () => {
    const long = "X".repeat(300);
    const res = await saveSiteChange(store, {
      op: "add", baseVersionId: null, fields: fields({ brand: `${long} / Mojo` }),
      newBrands: [{ name: long, businessSlug: "salt" }, { name: "Mojo", businessSlug: "salt" }],
    }, ids());
    expect(res.summary).toBe("Added Gulshan 1");
    expect((await activeSites())[0].brand).toBe(`${long} / Mojo`);
    const catalog = await getCatalog(store);
    expect(catalog.brandOf("Mojo")).toMatchObject({ name: "Mojo", businessSlug: "salt" });
    expect(catalog.brandOf(long)).toBeNull();
  });
  it("still refuses a new brand name longer than the brand field itself (501 characters)", async () => {
    await refused(saveSiteChange(store, {
      op: "add", baseVersionId: null, fields: fields(), newBrands: [{ name: "X".repeat(501), businessSlug: "salt" }],
    }, ids()), INVALID_INPUT);
    expect(await versions()).toBe(0);
  });

  it("makes real 32-hex ids by default", () => {
    expect(newHexId()).toMatch(/^[0-9a-f]{32}$/);
    expect(newHexId()).not.toBe(newHexId());
  });

  it("edits a site, keeping its id and photos: Edited <location>", async () => {
    const base = await seed(two());
    const res = await saveSiteChange(store, { op: "edit", baseVersionId: base, siteId: A, fields: fields({ location: "Gulshan 2", cost: 5 }), newBrands: [] });
    expect(res.summary).toBe("Edited Gulshan 2");
    expect((await activeSites())[0]).toEqual({ ...fields({ location: "Gulshan 2", cost: 5 }), id: A, photos: [P1, P2] });
  });

  it("deletes a site: Deleted <location>", async () => {
    const base = await seed(two());
    const res = await saveSiteChange(store, { op: "delete", baseVersionId: base, siteId: B });
    expect(res.summary).toBe("Deleted Banani 11");
    expect((await activeSites()).map((s) => s.id)).toEqual([A]);
  });

  it("sets a pin to 6 decimals: Pin set for <location>", async () => {
    const base = await seed(two());
    const res = await saveSiteChange(store, { op: "pin", baseVersionId: base, siteId: B, lat: 23.79412345, lng: 90.40456789 });
    expect(res.summary).toBe("Pin set for Banani 11");
    expect((await activeSites())[1]).toMatchObject({ lat: 23.794123, lng: 90.404568 });
  });

  it("refuses a pin outside Bangladesh", async () => {
    const base = await seed(two());
    await refused(saveSiteChange(store, { op: "pin", baseVersionId: base, siteId: B, lat: 27.5, lng: 90 }), OUTSIDE_MAP);
    expect(await versions()).toBe(1);
  });

  it("pastes rows: Pasted N sites", async () => {
    const text = "SL\tLocation\tBrand\n7\tMirpur 10\tSavlon\t\t\t\t500\tV\t23.8\t90.36\n8\tUttara\tSavlon";
    const res = await saveSiteChange(store, { op: "paste", baseVersionId: null, text, newBrands: [] }, ids());
    expect(res.summary).toBe("Pasted 2 sites");
    expect((await activeSites()).map((s) => [s.id, s.location])).toEqual([[hex(0x1001), "Mirpur 10"], [hex(0x1002), "Uttara"]]);
  });

  it("says Pasted 1 site for a one-row paste", async () => {
    const res = await saveSiteChange(store, { op: "paste", baseVersionId: null, text: "7\tMirpur 10\tSavlon", newBrands: [] }, ids());
    expect(res.summary).toBe("Pasted 1 site");
  });

  it("refuses a paste that keeps no row", async () => {
    await refused(saveSiteChange(store, { op: "paste", baseVersionId: null, text: "SL\tLocation\n\t\n5\t\tno location", newBrands: [] }), "No rows to add.");
    expect(await versions()).toBe(0);
  });

  it("removes a photo from the site but keeps its bytes: Photo removed from <location>", async () => {
    await savePhoto(store, { id: P1, type: "image/jpeg", bytes: Buffer.from(JPEG()) });
    const base = await seed(two());
    const res = await saveSiteChange(store, { op: "removePhoto", baseVersionId: base, siteId: A, photoId: P1 });
    expect(res.summary).toBe("Photo removed from Gulshan 1");
    expect((await activeSites())[0].photos).toEqual([P2]);
    expect(await getPhoto(store, P1)).not.toBeNull();
  });

  // A malformed id is refused before any lookup, even when a stored site carries it (his old data used "s01").
  it.each([
    ["an unknown id", hex(0xc), false],
    ["a short id", "s01", true],
    ["upper-case hex", A.toUpperCase(), true],
    ["33 characters", `${A}0`, true],
    ["a path", "../../etc/passwd", true],
    ["a number", 10, false],
  ])("refuses %s as a site that isn't on the list, for every op", async (_name, siteId, stored) => {
    const base = await seed([...two(), ...(stored ? [site(String(siteId), { photos: [P1] })] : [])]);
    for (const change of [
      { op: "edit", siteId, fields: fields(), newBrands: [] },
      { op: "delete", siteId },
      { op: "pin", siteId, lat: 23.8, lng: 90.4 },
      { op: "removePhoto", siteId, photoId: P1 },
    ]) await refused(saveSiteChange(store, { ...change, baseVersionId: base }), NO_SUCH_SITE);
    expect(await versions()).toBe(1);
  });

  it.each([["an unknown photo", hex(0xd)], ["a malformed photo id, even one on the site", "x"]])("refuses %s", async (_name, photoId) => {
    const base = await seed([site(A, { location: "Gulshan 1", photos: [P1, "x"] })]);
    await refused(saveSiteChange(store, { op: "removePhoto", baseVersionId: base, siteId: A, photoId }), NO_SUCH_SITE);
  });

  it.each([
    ["no location", { location: " " }, LOCATION_REQUIRED],
    ["a latitude without longitude", { lng: null }, COORD_MESSAGE],
    ["an end before the start", { start: "2026-11-02", end: "2026-11-01" }, END_BEFORE_START],
    ["a negative cost", { cost: -1 }, BAD_COST],
  ])("refuses fields with %s with the form's message", async (_name, over, message) => {
    await refused(saveSiteChange(store, { op: "add", baseVersionId: null, fields: fields(over as Partial<SiteFields>), newBrands: [] }), message);
    expect(await versions()).toBe(0);
  });

  // Messages written for the site form but not in the service's own list: shown because they come from `fields`.
  it.each([
    ["an SL that isn't whole", { sl: 1.5 }, "SL must be a whole number from 0 to 100000."],
    ["a date that isn't real", { start: "2026-13-01" }, "Dates must be real dates (yyyy-mm-dd)."],
  ])("passes through the field message for %s", async (_name, over, message) => {
    await refused(saveSiteChange(store, { op: "add", baseVersionId: null, fields: fields(over as Partial<SiteFields>), newBrands: [] }), message);
    await refused(saveSiteChange(store, { op: "edit", baseVersionId: null, siteId: hex(0xa), fields: fields(over as Partial<SiteFields>), newBrands: [] }), message);
  });

  it.each([
    ["an unknown op", { op: "move", baseVersionId: null }],
    ["version id 0", { op: "delete", baseVersionId: 0, siteId: hex(1) }],
    ["no fields", { op: "add", baseVersionId: null, newBrands: [] }],
    ["a form", new FormData()],
  ])("refuses %s with the plain message", async (_name, input) => {
    await refused(saveSiteChange(store, input), INVALID_INPUT);
  });

  it("refuses a stale base version and writes nothing", async () => {
    const base = await seed(two());
    await saveSiteChange(store, { op: "delete", baseVersionId: base, siteId: B });
    await refused(saveSiteChange(store, { op: "delete", baseVersionId: base, siteId: A }), STALE_MESSAGE);
    expect(await versions()).toBe(2);
  });

  it("lets exactly one of two changes from the same base through (race)", async () => {
    const base = await seed(two());
    const results = await Promise.allSettled([
      saveSiteChange(store, { op: "delete", baseVersionId: base, siteId: A }),
      saveSiteChange(store, { op: "delete", baseVersionId: base, siteId: B }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const loser = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(loser.reason.message).toBe(STALE_MESSAGE);
    expect(await activeSites()).toHaveLength(1);
  });

  it.each([["a hidden business", "old-co"], ["an unknown business", "nope"]])("refuses a new brand under %s", async (_name, businessSlug) => {
    await refused(saveSiteChange(store, {
      op: "add", baseVersionId: null, fields: fields({ brand: "Neem" }), newBrands: [{ name: "Neem", businessSlug }],
    }), NO_BUSINESS);
    expect(await versions()).toBe(0);
  });

  it("adds the change's unknown brands to the list in the same transaction, and only those", async () => {
    await saveSiteChange(store, {
      op: "add", baseVersionId: null, fields: fields({ brand: "Neem / Savlon" }),
      newBrands: [{ name: "Neem", businessSlug: "toiletries" }, { name: "Elsewhere", businessSlug: "toiletries" }, { name: "Savlon", businessSlug: "salt" }],
    });
    const catalog = await getCatalog(store);
    expect(catalog.brandOf("Neem")).toMatchObject({ businessSlug: "toiletries" });
    expect(catalog.brandOf("Elsewhere")).toBeNull();
    expect(catalog.brandOf("Savlon")).toMatchObject({ businessSlug: "toiletries" });
  });

  it("adds brands from an edit and a paste too, and none from a stale change", async () => {
    const base = await seed(two());
    const edit = await saveSiteChange(store, {
      op: "edit", baseVersionId: base, siteId: A, fields: fields({ brand: "Neem" }), newBrands: [{ name: "Neem", businessSlug: "toiletries" }],
    });
    await saveSiteChange(store, { op: "paste", baseVersionId: edit.versionId, text: "9\tKawran Bazar\tPure Salt", newBrands: [{ name: "Pure Salt", businessSlug: "salt" }] });
    await refused(saveSiteChange(store, {
      op: "add", baseVersionId: base, fields: fields({ brand: "Late" }), newBrands: [{ name: "Late", businessSlug: "salt" }],
    }), STALE_MESSAGE);
    const catalog = await getCatalog(store);
    expect(catalog.brandOf("Neem")).toMatchObject({ businessSlug: "toiletries" });
    expect(catalog.brandOf("Pure Salt")).toMatchObject({ businessSlug: "salt" });
    expect(catalog.brandOf("Late")).toBeNull();
  });
});

// ---- Photos ----------------------------------------------------------------------------------------------------

describe("sniffImage", () => {
  it("knows JPEG, PNG and WebP by their bytes", () => {
    expect(sniffImage(JPEG())).toBe("image/jpeg");
    expect(sniffImage(PNG())).toBe("image/png");
    expect(sniffImage(WEBP())).toBe("image/webp");
  });

  it.each([
    ["a GIF", new Uint8Array([...Buffer.from("GIF89a"), 1, 0, 1, 0, 0, 0])],
    ["an SVG", new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
    ["a RIFF that isn't WebP", new Uint8Array([...Buffer.from("RIFF"), 4, 0, 0, 0, ...Buffer.from("WAVE")])],
    ["two JPEG bytes", new Uint8Array([0xff, 0xd8])],
    ["nothing", new Uint8Array()],
  ])("refuses %s", (_name, bytes) => {
    expect(sniffImage(bytes)).toBeNull();
  });
});

describe("addSitePhoto", () => {
  const A = hex(0xa);

  it("stores the bytes and puts the photo on the site in a new version", async () => {
    const base = await seed([site(A, { location: "Gulshan 1" })]);
    const bytes = PNG();
    const res = await addSitePhoto(store, { baseVersionId: base, siteId: A, bytes }, ids());
    expect(res.photoId).toBe(hex(0x1001));
    expect(await getPhoto(store, res.photoId)).toEqual({ type: "image/png", bytes: Buffer.from(bytes) });
    expect((await activeSites())[0].photos).toEqual([res.photoId]);
    const [h] = await listHistory(store);
    expect(h).toMatchObject({ versionId: res.versionId, source: "manual" });
    expect(h.summary).toMatchObject({ summary: "Photo added to Gulshan 1" });
  });

  it("refuses a 5th photo and stores nothing", async () => {
    const base = await seed([site(A, { photos: [hex(1), hex(2), hex(3), hex(4)] })]);
    await refused(addSitePhoto(store, { baseVersionId: base, siteId: A, bytes: JPEG() }, ids()), TOO_MANY_PHOTOS);
    expect(await getPhoto(store, hex(0x1001))).toBeNull();
    expect(await versions()).toBe(1);
  });

  it("takes a 4th photo", async () => {
    const base = await seed([site(A, { photos: [hex(1), hex(2), hex(3)] })]);
    await addSitePhoto(store, { baseVersionId: base, siteId: A, bytes: WEBP() }, ids());
    expect((await activeSites())[0].photos).toHaveLength(4);
  });

  it("refuses a stale base and stores nothing", async () => {
    const base = await seed([site(A)]);
    await addSitePhoto(store, { baseVersionId: base, siteId: A, bytes: JPEG() }, ids(0x2000));
    await refused(addSitePhoto(store, { baseVersionId: base, siteId: A, bytes: JPEG() }, ids()), STALE_MESSAGE);
    expect(await getPhoto(store, hex(0x1001))).toBeNull();
  });

  it.each([["an unknown site", hex(0xc)], ["a malformed site id, even one that is stored", "s01"]])("refuses %s", async (_name, siteId) => {
    const base = await seed([site(A), site("s01")]);
    await refused(addSitePhoto(store, { baseVersionId: base, siteId, bytes: JPEG() }, ids()), NO_SUCH_SITE);
    expect(await getPhoto(store, hex(0x1001))).toBeNull();
  });

  it("refuses bytes that aren't a JPG, PNG or WebP, whatever the caller says", async () => {
    const base = await seed([site(A)]);
    await refused(addSitePhoto(store, { baseVersionId: base, siteId: A, bytes: new TextEncoder().encode("<svg></svg>") }, ids()), NOT_A_PHOTO);
  });

  it("takes a photo of exactly the cap and refuses one byte more", async () => {
    const base = await seed([site(A)]);
    const ok = await addSitePhoto(store, { baseVersionId: base, siteId: A, bytes: JPEG(MAX_PHOTO_BYTES) }, ids());
    await refused(addSitePhoto(store, { baseVersionId: ok.versionId, siteId: A, bytes: JPEG(MAX_PHOTO_BYTES + 1) }, ids(0x2000)), PHOTO_TOO_LARGE);
    expect(await getPhoto(store, hex(0x2001))).toBeNull();
  });
});
