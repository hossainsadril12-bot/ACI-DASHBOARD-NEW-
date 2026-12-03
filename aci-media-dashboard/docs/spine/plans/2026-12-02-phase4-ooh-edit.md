# Phase 4 slice B: OOH admin editing — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On page 2.3 the admin can keep the billboard sites up to date. Every change is a new "OOH sites" version in Upload History. Viewers see none of the editing controls, and the server refuses them. The admin can:
- upload the master sheet (merging by SL, then location; photos kept);
- Add billboard, Edit, and Delete (which asks first);
- Paste from Excel, in master sheet column order;
- Set on map / Move pin;
- add photos (up to 4 per site).

**Architecture:**
- The pure site edits live in `src/lib/ooh/edits.ts`: merge, paste parsing, add/edit/delete/pin/photo, version shape.
- Photos live in a new append-only `ooh_photo` table (`src/store/ooh-photos.ts`).
- One server module, `src/server/ooh-sites.ts`, does the work. Each operation:
  1. checks with zod;
  2. opens a write transaction that refuses a stale version (`activeIfCurrentTx`);
  3. adds any new brands to the list;
  4. publishes.
- Entry points:
  - the master sheet goes through two API routes that reuse the upload request checks;
  - photos go through their own capped API route;
  - every other change is one server action;
  - photos are served by a public GET route.
- The client dialogs on `/ooh` call these. The page reads `admin` and passes it down.

**Tech Stack:** Next.js 16 App Router (cacheComponents), React 19, TypeScript strict, Tailwind 4, shadcn on base-ui, Drizzle + libsql store (drizzle-kit migrations in `drizzle-store/`), zod 4, Vitest, Playwright.

**Spec:** `docs/spine/specs/2026-12-02-phase4-ooh-design.md` (slice B, decisions 1 and 3, Assumed). **Branch:** `phase4-ooh-edit` (cut from main after slice A).

## Global Constraints

- PRD v2.1 wins over his template. Decisions in the spec win over both.
- **Every change is a version.**
  - Master sheet upload: source `upload`, with the original file kept.
  - Every other change (add, edit, delete, pin, paste, photo add or remove): source `manual`.
  - A change is refused when the sites changed since the page loaded, with `STALE_MESSAGE` from `src/store/datasets.ts` (exact text: "This data changed after you opened it. Reload to see the latest, then make your change again.").
- **Unknown brands never block** (Sadril, 2 Dec 2026):
  - An upload or paste preview lists brands not on the Brands list as "Not on your list", with Add it (pick a business).
  - Publish still works.
  - Sites whose brands are all unknown count under "No business".
  - Added brands go onto the list in the same transaction as the version.
- **Master sheet merge:**
  - A row updates the site with the same SL. With no SL match, it updates the site with the same location (`normName`). Otherwise it is new.
  - Sites not in the sheet are kept.
  - Photos and the site `id` are kept. A kept site's `city` stays when the sheet has none.
- **Site id and photo id:** 32 lowercase hex characters (`crypto.randomUUID()` without dashes), made on the server only, and never changed.
- **Form validation, exact messages:**
  - "Location is required."
  - "Latitude must be 20–27 and longitude 88–93 for Bangladesh." (also when only one of the two is given)
  - "End date can't be before the start date."
  - "Cost must be 0 or more."
- **Map pin:** the click must be inside lat 20.5–26.7, lng 88–92.8 (`inBangladeshBox`), or "That point is outside Bangladesh. Click inside the map." Coordinates are saved to 6 decimals.
- **Photos:**
  - Up to 4 per site ("Up to 4 photos per site.").
  - JPG, PNG or WebP only ("Use a JPG, PNG or WebP photo."). The type is detected from the bytes, never from the client.
  - At most 20 MB before shrinking ("That photo is too large (max 20 MB).").
  - The browser shrinks each photo to at most 1600 px on its long side, as JPEG quality 0.85.
  - The server accepts at most 4 MB, capped while reading.
  - Photos are never deleted. Removing one only drops it from the site's list.
  - Served publicly by id with `X-Content-Type-Options: nosniff`, the stored type, and long immutable caching.
- **Delete asks first:** "Delete <location>? You can restore it from Upload History."
- **Edit keeps** the site's `id`, `sl` (unless the admin changes it in the form), and photos.
- **Upload size:** up to 60 MB through the existing upload request checks (admin first, same origin, content-length cap, stream cap).
- Viewers see no editing control. Every write checks `requireAdmin()` (or `isAdmin()` in a route) **before** reading the body.
- Units, names and texts follow slice A: whole taka uses `formatTaka` (en-IN, "3,26,094"). Names from his files are React text.
- **Front end:** every UI task (Tasks 5, 6) loads the `design-taste-frontend` skill before writing UI. It works inside the project conventions: Wix dashboard + Mixpanel references, existing shared components (`Dialog`, `Button`, `Input`, `Label`, `Table`, `SegmentedLinks`, `NoDataYet`), the navy palette, `dark:` classes, and no new UI library.
- No new npm dependency.
- Tests use his real master sheet `Asset/xlsx/ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx`. Expected values come from his cells, the answer key `sites.json`, or a hand calculation in the test, never from the code under test. Real-file tests use `describe.skipIf(!hasClientFiles)`.
- Small commits. Messages end with the session's Co-Authored-By line.

**Security constraints** (`security-standard` §1, the rules this slice touches):
- Rule 1: no secrets in code.
- Rule 3: every write route and action is authenticated and authorised on the server. `requireAdmin()` / `isAdmin()` runs first; no route relies on the client hiding a button.
- Rule 4, object-level access: every `siteId`, `photoId` and `businessSlug` that arrives in a body or URL is checked against the stored version or the catalog before it is used. An unknown site gets "That site isn't on the list any more. Reload and try again." An unknown business gets "That business doesn't exist."
- Rule 6: parameterised queries only, through Drizzle in `src/store/`.
- Rule 8: the version transition is guarded inside the transaction (`activeIfCurrentTx` under BEGIN IMMEDIATE). Two overlapping saves cannot both apply; the loser gets `STALE_MESSAGE`. A race test is required.
- Rule 9:
  - Input is validated on the server with zod.
  - The `ooh_photo` table has CHECK constraints (id format, type list, size bounds) and append-only triggers.
  - Uploads are capped while reading and content-sniffed from the bytes.
- Rule 11: tests use `createTestStore()` or the e2e temp store, behind `isE2eTempStore`. Never `D:/media-mind-data`.
- **Section 2 checklist, per task:**
  - Task 4 adds routes:
    - the gate chain (admin first, same-origin for POST);
    - explicit refusal codes with plain messages and no stack traces;
    - the upload cap and sniffing;
    - security headers on the photo GET;
    - a mutation-proved viewer-refusal test for every route and action.
  - Task 3 adds the money-like version transition: a race test.
  - Task 1 adds DB constraints and triggers.

---

## File structure (seams)

| File | Responsibility | Seam |
|---|---|---|
| `src/store/schema.ts` + `drizzle-store/0003_*.sql` | `ooh_photo` table, checks, append-only triggers | table `oohPhoto` |
| `src/store/ooh-photos.ts` | Save and read photo bytes | `savePhoto`, `getPhoto`, `PHOTO_ID_RE`, `PHOTO_TYPES`, `MAX_PHOTO_BYTES` |
| `src/lib/ooh/edits.ts` | Pure site edits, merge, paste parsing, version shape | see Task 2 |
| `src/server/save-tx.ts` | The shared write-transaction wrapper (moved from manual-entry) | `saveTx` |
| `src/server/ooh-sites.ts` | Every OOH write: preview/publish master, site changes, photo add | see Task 3 |
| `src/server/upload-request.ts` | Add: return the form too; a shared capped-body reader | `readUploadRequest` (+`form`), `readCappedForm` |
| `src/app/api/ooh/master/preview/route.ts`, `publish/route.ts` | Master sheet upload | POST |
| `src/app/api/ooh/photos/route.ts` | Photo upload | POST |
| `src/app/api/ooh/photos/[id]/route.ts` | Photo bytes, public | GET |
| `src/app/(modules)/ooh/actions.ts` | Site changes as one server action | `saveOohSiteAction` |
| `src/app/(modules)/ooh/admin/*.tsx` | Admin dialogs and toolbar (client) | see Task 5 |
| `src/app/(modules)/ooh/photo-shrink.ts` | Browser shrink, plus a pure size helper | `fitWithin`, `shrinkPhoto` |
| `e2e/ooh-edit.spec.ts` | The slice B browser test | — |

---

### Task 1: The photo table and store

**Files:**
- Modify: `src/store/schema.ts` (add `oohPhoto`)
- Create: `drizzle-store/0003_<generated>.sql` via `npm run db:store:generate`, then hand-append the triggers. The journal and snapshot in `drizzle-store/meta/` are updated by the generator.
- Create: `src/store/ooh-photos.ts`, `src/store/ooh-photos.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const PHOTO_ID_RE = /^[0-9a-f]{32}$/;
  export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
  export type PhotoType = (typeof PHOTO_TYPES)[number];
  export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
  export async function savePhoto(db: Store | StoreTx, input: { id: string; type: PhotoType; bytes: Buffer }): Promise<void>;
  export async function getPhoto(store: Store, id: string): Promise<{ type: PhotoType; bytes: Buffer } | null>; // null for a bad id too
  ```

- [ ] **Step 1: Write the failing test** `src/store/ooh-photos.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { createTestStore } from "./test-store";
import { getPhoto, MAX_PHOTO_BYTES, savePhoto } from "./ooh-photos";

const ID = "0123456789abcdef0123456789abcdef";
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe("ooh photos", () => {
  it("saves and reads back the bytes and type", async () => {
    const store = await createTestStore();
    await savePhoto(store, { id: ID, type: "image/png", bytes: png });
    expect(await getPhoto(store, ID)).toEqual({ type: "image/png", bytes: png });
  });
  it("returns null for an unknown or malformed id without querying oddly", async () => {
    const store = await createTestStore();
    expect(await getPhoto(store, ID)).toBeNull();
    expect(await getPhoto(store, "../etc/passwd")).toBeNull();
    expect(await getPhoto(store, "ABCDEF0123456789ABCDEF0123456789")).toBeNull();
  });
  it("the database refuses a bad id, a bad type, an empty or oversize photo", async () => {
    const store = await createTestStore();
    await expect(savePhoto(store, { id: "short", type: "image/png", bytes: png })).rejects.toThrow();
    await expect(savePhoto(store, { id: ID, type: "image/gif" as never, bytes: png })).rejects.toThrow();
    await expect(savePhoto(store, { id: ID, type: "image/png", bytes: Buffer.alloc(0) })).rejects.toThrow();
    await expect(savePhoto(store, { id: ID, type: "image/png", bytes: Buffer.alloc(MAX_PHOTO_BYTES + 1) })).rejects.toThrow();
  });
  it("photos are never changed or deleted", async () => {
    const store = await createTestStore();
    await savePhoto(store, { id: ID, type: "image/png", bytes: png });
    await expect(store.$client.execute({ sql: "UPDATE ooh_photo SET type = 'image/jpeg' WHERE id = ?", args: [ID] })).rejects.toThrow(/cannot be changed/);
    await expect(store.$client.execute({ sql: "DELETE FROM ooh_photo WHERE id = ?", args: [ID] })).rejects.toThrow(/cannot be deleted/);
  });
});
```

- [ ] **Step 2: Run and see it fail.** `npx vitest run src/store/ooh-photos.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

In `src/store/schema.ts`, after `uploadFile`:
```ts
/** OOH site photos (Phase 4). Append-only like Upload History: a site's version lists the photo ids it shows. */
export const oohPhoto = sqliteTable(
  "ooh_photo",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    bytes: blob("bytes", { mode: "buffer" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [
    check("ooh_photo_id_format", sql`length(${t.id}) = 32 AND ${t.id} NOT GLOB '*[^0-9a-f]*'`),
    check("ooh_photo_type_valid", sql`${t.type} IN ('image/jpeg', 'image/png', 'image/webp')`),
    check("ooh_photo_size_valid", sql`${t.sizeBytes} > 0 AND ${t.sizeBytes} <= 4194304 AND ${t.sizeBytes} = length(${t.bytes})`),
  ],
);
```
Run `npm run db:store:generate`, which creates `drizzle-store/0003_*.sql`. Append to that file:
```sql
--> statement-breakpoint
CREATE TRIGGER `ooh_photo_no_update` BEFORE UPDATE ON `ooh_photo`
BEGIN SELECT RAISE(ABORT, 'Photos cannot be changed.'); END;
--> statement-breakpoint
CREATE TRIGGER `ooh_photo_no_delete` BEFORE DELETE ON `ooh_photo`
BEGIN SELECT RAISE(ABORT, 'Photos cannot be deleted.'); END;
```

`src/store/ooh-photos.ts`:
```ts
import { eq } from "drizzle-orm";
import type { Store, StoreTx } from "./client";
import { oohPhoto } from "./schema";

// OOH site photos: bytes in the store so a backup stays one file. Ids are 32 hex characters made on the server.

export const PHOTO_ID_RE = /^[0-9a-f]{32}$/;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

export async function savePhoto(db: Store | StoreTx, input: { id: string; type: PhotoType; bytes: Buffer }): Promise<void> {
  await db.insert(oohPhoto).values({ id: input.id, type: input.type, sizeBytes: input.bytes.length, bytes: input.bytes });
}

export async function getPhoto(store: Store, id: string): Promise<{ type: PhotoType; bytes: Buffer } | null> {
  if (!PHOTO_ID_RE.test(id)) return null;
  const [row] = await store.select({ type: oohPhoto.type, bytes: oohPhoto.bytes }).from(oohPhoto).where(eq(oohPhoto.id, id)).limit(1);
  return row ? { type: row.type as PhotoType, bytes: row.bytes } : null;
}
```

- [ ] **Step 4: Run.** `npx vitest run src/store` and `npx tsc --noEmit -p .`. Expected: PASS. The existing store tests, which migrate a fresh store, still pass. `src/store/restore.ts` `newestMigration` picks up the new journal entry.

- [ ] **Step 5: Commit.** `feat(ooh): append-only photo table`.

---

### Task 2: Pure site edits

**Files:**
- Create: `src/lib/ooh/edits.ts`, `src/lib/ooh/edits.test.ts`

**Interfaces:**
- Consumes: `OohSite`, `siteFromRow`, `OOH_SITES_KEY` (`site.ts`); `inBangladeshBox` (`divisions.ts`); `brandParts` (`business.ts`); `OohSiteRow`; `normName`; `ValidationError` from `src/server/errors.ts`; `ManualVersion` from `src/lib/manual/rules.ts`.
- Produces:
  ```ts
  export const LOCATION_REQUIRED = "Location is required.";
  export const COORD_MESSAGE = "Latitude must be 20–27 and longitude 88–93 for Bangladesh.";
  export const END_BEFORE_START = "End date can't be before the start date.";
  export const BAD_COST = "Cost must be 0 or more.";
  export const OUTSIDE_MAP = "That point is outside Bangladesh. Click inside the map.";
  export const TOO_MANY_PHOTOS = "Up to 4 photos per site.";
  export const NO_SUCH_SITE = "That site isn't on the list any more. Reload and try again.";
  export const MAX_PHOTOS = 4;
  export type SiteFields = Omit<OohSite, "id" | "photos">;
  export const SiteFieldsSchema: z.ZodType<SiteFields>;  // messages above; trims text
  export type MergeResult = { sites: OohSite[]; updated: number; added: number; kept: number };
  export function mergeMaster(existing: OohSite[], rows: OohSiteRow[], newId: () => string): MergeResult;
  export type PasteResult = { rows: SiteFields[]; skipped: { line: number; text: string; reason: string }[] };
  export function parsePaste(text: string): PasteResult;
  export function addSites(sites: OohSite[], fields: SiteFields[], newId: () => string): OohSite[];
  export function editSite(sites: OohSite[], id: string, fields: SiteFields): OohSite[];
  export function deleteSite(sites: OohSite[], id: string): { sites: OohSite[]; removed: OohSite };
  export function setPin(sites: OohSite[], id: string, lat: number, lng: number): OohSite[];
  export function addPhoto(sites: OohSite[], id: string, photoId: string): OohSite[];
  export function removePhoto(sites: OohSite[], id: string, photoId: string): OohSite[];
  export function unknownBrands(sites: Pick<OohSite, "brand">[], brandOf: (n: string) => unknown): string[]; // distinct by normName, first spelling, first-seen order
  export function sitesVersion(sites: OohSite[], summary: string, warnings?: string[]): ManualVersion<OohSite[]>;
  ```
- Behaviour:
  - **`SiteFieldsSchema`:**
    - `sl`: int 0–100000 or null.
    - `location`: trimmed, 1–200 characters.
    - `city`, `size`: ≤ 120. `vendor`: ≤ 200. `brand`: ≤ 500.
    - `start`/`end`: "" or a valid ISO date.
    - `cost`: null or 0–1e12.
    - `lat` 20–27, `lng` 88–93, both null or both numbers.
    - `end` ≥ `start` when both are set.
    - Every lat/lng issue reports `COORD_MESSAGE`.
  - **`mergeMaster`:** as the Global Constraints say. The incoming fields come from `siteFromRow`. An existing site is matched at most once; a second row that would match it is added as new. The output keeps the existing order, with new sites at the end.
  - **`parsePaste`:**
    - Rows are split on line breaks and columns on tabs, in the order Sl · Location · Brand · Size · Start · End · Amount · Vendor · Latitude · Longitude.
    - The first line is a heading, and is skipped silently, when its Location cell contains "location" (any case) and its Latitude cell is not a number.
    - Blank lines are ignored.
    - Dates may be `yyyy-mm-dd`, `d/m/yyyy`, `dd/mm/yyyy` or `dd-Mon-yyyy` (how his sheet reaches the clipboard). A blank date stays "". Any other text skips the row with the date message, never a silent blank (locked rule: never guess silently; controller, 2 Dec).
    - Numbers may have commas.
    - Skip reasons are "no location", and "latitude/longitude outside Bangladesh" (outside 20–27 / 88–93, or only one of the two given).
    - Each kept row is then checked with `SiteFieldsSchema`. A row that fails becomes a skip with the schema message as its reason.
  - **Site edits:**
    - `editSite` keeps `id` and `photos`.
    - `deleteSite`, `editSite`, `setPin`, `addPhoto` and `removePhoto` throw `ValidationError(NO_SUCH_SITE)` for an unknown id.
    - `setPin` throws `OUTSIDE_MAP` unless `inBangladeshBox`, and rounds to 6 decimals.
    - `addPhoto` throws `TOO_MANY_PHOTOS` at 4.
    - `removePhoto` drops the id, and throws `NO_SUCH_SITE` when the photo isn't on the site.
  - **`sitesVersion`:** `datasetKey` `OOH_SITES_KEY`, kind `"ooh-sites"`, label `"OOH sites, N sites"` (singular "1 site"), and summary `{ summary, months: [], rowCount: sites.length, warnings }`.

- [ ] **Step 1: Write the failing tests.** Cover each behaviour above with hand-made sites. Add these real-file tests (`skipIf(!hasClientFiles)`):
  - Merging his sheet into an empty list gives 40 added.
  - Merging his sheet again into that result gives 40 updated, 0 added and 0 kept, keeps every id, and keeps a photo id that was put on SL 1.
  - Removing SL 40's row from the rows and merging gives 39 updated, 0 added and 1 kept.
  - A row whose SL is null but whose location equals an existing site's (different case and spaces) updates that site.
  - `unknownBrands` over his 40 sites, with a brandOf that knows only "ACI Pure Salt", lists "Savlon All Brand", "Twinkle Baby Dipaer", "Freedom Sanitary Napkin", "Savlon Respect Adult Diaper" and "Savlon Soap" in first-seen order. Check that order against his sheet by hand and write it in the test.

  Paste tests:
  - a heading line skipped;
  - `3/11/2026` → "2026-11-03";
  - "1,20,000" → 120000;
  - a row with no location → skip "no location";
  - a row with lat 10 → skip "latitude/longitude outside Bangladesh";
  - a row with end before start → skip "End date can't be before the start date.".
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement** to the behaviour above. Keep it pure. Import `ValidationError` like `src/lib/manual/rules.ts` does.
- [ ] **Step 4: Run.** `npx vitest run src/lib/ooh`, tsc, eslint. PASS.
- [ ] **Step 5: Commit.** `feat(ooh): pure site edits, master merge and paste parsing`.

---

### Task 3: The OOH write service

**Files:**
- Create: `src/server/save-tx.ts`. Move `isLockError` and `saveTx` from `src/server/manual-entry.ts` here, exported, and import them back in manual-entry; its behaviour is unchanged and its tests still pass.
- Create: `src/server/ooh-sites.ts`, `src/server/ooh-sites.test.ts`

**Interfaces:**
- Consumes: Task 1 (`savePhoto`, `PHOTO_TYPES`, `MAX_PHOTO_BYTES`), Task 2, `activeIfCurrentTx`, `publishVersionsTx`, `getActiveData`, `STALE_MESSAGE`, `getCatalog`, `applyCatalogChanges`, `cleanName`, `openWorkbook`, `detectFileType`, `readOohSites`, `ReadError`.
- Produces:
  ```ts
  export const NOT_MASTER = "This isn't the Billboard master sheet. Choose the ACI CB Media Billboard Master Sheet (.xlsx).";
  export const NO_BUSINESS = "That business doesn't exist.";
  export type NewBrand = { name: string; businessSlug: string };
  export type MasterPreview = { fileName: string; rows: number; updated: number; added: number; kept: number; warnings: string[]; unknownBrands: string[]; baseVersionId: number | null };
  export async function previewMaster(store: Store, file: { name: string; bytes: Uint8Array }): Promise<MasterPreview>;
  export async function publishMaster(store: Store, file: { name: string; bytes: Uint8Array }, input: unknown /* { baseVersionId, newBrands } */): Promise<{ versionId: number; summary: string }>;
  export const SiteChangeSchema: z.ZodType; // discriminated on op: "add" | "edit" | "delete" | "pin" | "paste" | "removePhoto", each with baseVersionId
  export async function saveSiteChange(store: Store, input: unknown, newId?: () => string): Promise<{ versionId: number; summary: string; siteId?: string }>;
  export function sniffImage(bytes: Uint8Array): PhotoType | null; // JPEG FF D8 FF; PNG 89 50 4E 47 0D 0A 1A 0A; WebP "RIFF"....“WEBP”
  export async function addSitePhoto(store: Store, input: { baseVersionId: number | null; siteId: string; bytes: Uint8Array }, newId?: () => string): Promise<{ versionId: number; photoId: string }>;
  export const newHexId: () => string; // crypto.randomUUID().replace(/-/g, "")
  ```
- Rules:
  - **Master sheet, both functions:**
    1. Open the workbook. `detectFileType` must be `{ status: "sure", type: "ooh-sites" }`, otherwise `NOT_MASTER`.
    2. Read with `readOohSites`. A `ReadError` becomes a `ValidationError` with its message.
    3. Merge into the active version's data (`[]` when there is none).
  - **Preview** returns the counts, the reader warnings (all of them; the UI shows 8 then "…and n more"), the unknown brands over the merged sites, and `baseVersionId` = the active version id or null.
  - **Publish:**
    - zod `{ baseVersionId: int>0|null, newBrands: [{ name: trimmed 1–120, businessSlug: 1–60 }] max 200 }`, then `saveTx`.
    - `activeIfCurrentTx(tx, OOH_SITES_KEY, base)`, then merge again inside the transaction (never trust the preview).
    - `newBrands`: each business must be visible on the catalog (`NO_BUSINESS`). Only names in the merge's unknown list, not already on the list, are added via `applyCatalogChanges` `addBrand`.
    - Then `publishVersionsTx` with source `"upload"` and `file: { name, bytes }`. The summary reads "Master sheet: X updated, Y new, K kept."
  - **`saveSiteChange`:**
    - Ops:
      - `add` (fields, newBrands) → summary "Added <location>".
      - `edit` (siteId, fields, newBrands) → "Edited <location>".
      - `delete` (siteId) → "Deleted <location>".
      - `pin` (siteId, lat, lng) → "Pin set for <location>".
      - `paste` (text, newBrands) → "Pasted N sites". It refuses "No rows to add." when nothing is kept.
      - `removePhoto` (siteId, photoId) → "Photo removed from <location>".
    - Every `siteId`/`photoId` must match `PHOTO_ID_RE`'s shape (32 hex) before lookup. Unknown ones get `NO_SUCH_SITE`.
    - All inside `saveTx` with `activeIfCurrentTx`. Publish with source `"manual"` via `sitesVersion`.
    - `add`/`paste` return the new site id(s) for the UI: `siteId` for `add`.
  - **`addSitePhoto`:**
    - `sniffImage` must return a type ("Use a JPG, PNG or WebP photo.").
    - Size ≤ `MAX_PHOTO_BYTES` ("That photo is too large (max 20 MB).". The browser already shrank it; past 4 MB here means the shrink was bypassed).
    - Then `saveTx`: `activeIfCurrentTx`, check the site exists and has fewer than 4 photos, `savePhoto`, publish `addPhoto(...)` with the summary "Photo added to <location>".
  - zod errors map to the known messages (Task 2 constants), otherwise "Some values could not be saved. Check them and try again.", as `manual-entry.ts` `parse` does.

- [ ] **Step 1: Write the failing tests** `src/server/ooh-sites.test.ts` with `createTestStore()` and his master sheet (`skipIf`):
  - preview on an empty store gives rows 40, added 40, baseVersionId null;
  - a non-master file (`makeXlsx` with an FY-like sheet) gives `NOT_MASTER`;
  - publish creates a version with source `upload` and its file;
  - a second preview gives updated 40 / added 0;
  - publish with a stale `baseVersionId` gives `STALE_MESSAGE`;
  - **race:** two publishes from the same base run concurrently (`Promise.allSettled`), exactly one succeeds, and the other gets `STALE_MESSAGE`;
  - `newBrands` with a hidden or unknown business gives `NO_BUSINESS`;
  - a valid `newBrands` entry is on the catalog afterwards, in the same version transaction;
  - every op of `saveSiteChange` gives its exact summary;
  - an unknown or malformed siteId gives `NO_SUCH_SITE`;
  - edit keeps id and photos;
  - pin outside gives `OUTSIDE_MAP`;
  - `sniffImage` on JPEG, PNG and WebP byte headers, and refusing a GIF and an SVG text;
  - `addSitePhoto` stores the bytes (`getPhoto`), puts the photo id on the site in a new version, refuses a 5th photo, and refuses a stale base.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.** Move `saveTx` first and run `npx vitest run src/server/manual-entry.test.ts` to confirm nothing changed.
- [ ] **Step 4: Run.** `npx vitest run src/server src/lib/ooh src/store`, tsc, eslint. PASS.
- [ ] **Step 5: Commit.** `feat(ooh): write service for master sheet, site changes and photos`.

---

### Task 4: Routes and the server action, with security tests

**Files:**
- Modify: `src/server/upload-request.ts`.
  - Extract the admin, origin and capped-body reading into `readCappedForm(req: Request, cap: number): Promise<{ ok: true; form: FormData } | { ok: false; status: number; error: string }>`.
  - `readUploadRequest` uses it with the existing cap and also returns `form`.
  - Existing upload route tests stay green.
- Create:
  - `src/app/api/ooh/master/preview/route.ts`
  - `src/app/api/ooh/master/publish/route.ts`
  - `src/app/api/ooh/photos/route.ts`
  - `src/app/api/ooh/photos/[id]/route.ts`
  - `src/app/api/ooh/ooh-routes.test.ts`
- Create: `src/app/(modules)/ooh/actions.ts` (`"use server"`), `src/app/(modules)/ooh/actions.test.ts`

**Interfaces:**
- **`POST /api/ooh/master/preview`**:
  - multipart `files` with exactly 1 file ("Choose one master sheet.");
  - response `{ error: null, ok: true, preview: MasterPreview }`, or `{ error }` with 400/403/413.
- **`POST /api/ooh/master/publish`**:
  - multipart `files` (1) plus a `decisions` string field, JSON `{ baseVersionId, newBrands }`;
  - response `{ error: null, ok: true, versionId, summary }`;
  - `revalidatePath("/ooh")` and `revalidatePath("/data-entry")`.
- **`POST /api/ooh/photos`**:
  - `readCappedForm(req, MAX_PHOTO_BYTES + 64 * 1024)`, fields `siteId`, `baseVersionId` ("" means null) and `photo` (File);
  - response `{ error: null, ok: true, versionId, photoId }`;
  - `revalidatePath("/ooh")`.
- **`GET /api/ooh/photos/[id]`**:
  - no sign-in;
  - id must match `PHOTO_ID_RE`, else 404 "Not found.";
  - headers `Content-Type` (stored), `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=31536000, immutable`, `Content-Security-Policy: default-src 'none'; img-src 'self'`.
- **`saveOohSiteAction(input: unknown): Promise<ManualSaveState & { siteId?: string }>`**:
  - `requireAdmin()` first, then `saveSiteChange`;
  - `revalidatePath("/ooh")`, `revalidatePath("/data-entry")`;
  - errors through `toActionError`.

- [ ] **Step 1: Write the failing tests.** Follow `src/app/api/uploads/upload-routes.test.ts` for how it fakes the admin session and builds requests; read it first.
  - **Viewer refusals:** each POST route returns 403 with "Only the admin can change data. Please sign in.", and the store is not touched (no new version). The action returns that error.
  - **Mutation-prove each refusal:** comment out the admin check in a backup copy outside `src/`, see the test go red, then restore from the backup.
  - **Cross-site:** a POST with a foreign `Origin` gets 403 "Cross-site upload refused.".
  - **Photo route:**
    - a content-length over the cap gives 413;
    - a body that grows past the cap while streaming gives 413;
    - a GIF gives 400 "Use a JPG, PNG or WebP photo.";
    - a valid PNG gives 200, and the version has the photo.
  - **GET:**
    - a bad id gives 404;
    - an unknown id gives 404;
    - a stored photo gives 200 with the exact headers and bytes;
    - it works without an admin session.
  - **Master routes with his sheet:** preview gives 200 with 40 added; publish gives 200, and the Upload History lists it with its file.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.** Refusals are plain JSON or text with no stack traces (`failure()`).
- [ ] **Step 4: Run.** `npx vitest run src/app/api src/server "src/app/(modules)/ooh"`, tsc, eslint. PASS.
- [ ] **Step 5: Commit.** `feat(ooh): admin-only routes and action for site edits; public photo route`.

---

### Task 5: Admin dialogs on the OOH page

**Load the `design-taste-frontend` skill before writing any UI in this task.**

**Files:**
- Modify: `src/app/(modules)/ooh/page.tsx`. Pass `admin`, the active `baseVersionId` (`sites?.versionId ?? null`), and `businesses` (visible catalog businesses `{ slug, name }`) to the body. The admin's empty state shows an "Upload master sheet" button, opening the same dialog with base null, plus "Add billboard". The viewer's empty state keeps the slice A note.
- Modify: `ooh-body.tsx`, `ooh-map.tsx` (toolbar slot), `sites-table.tsx` (admin "+ Photo" and "Edit" column), `site-dialog.tsx` (admin "Edit" button).
- Create:
  - `src/app/(modules)/ooh/admin/admin-context.tsx`: `OohAdminProvider { admin, baseVersionId, businesses }` and `useOohAdmin()`. Null for viewers, so no admin UI renders.
  - `admin/toolbar.tsx`: "Upload master sheet", "Paste from Excel", and "Add billboard" (primary). Only when admin.
  - `admin/master-dialog.tsx`:
    - pick an .xlsx, "Reading…", then the preview text "N billboard rows read. X update existing sites, Y are new. K sites already in the dashboard are not in this sheet and will be kept." (singular forms for 1; the kept sentence is left out when K is 0; controller, 3 Dec);
    - up to 8 warnings plus "…and n more";
    - the "Not on your list" list, each with Add it (business select), using `admin/brand-picks.tsx`;
    - the button "Update N sites";
    - on success it says "N billboard sites updated from the master sheet." and calls `router.refresh()`.
  - `admin/paste-dialog.tsx`:
    - a textarea, with an example row in master sheet order;
    - the preview lists the rows to add and the skipped rows with reasons. Parse on the client with `parsePaste` for the preview; the server parses again;
    - Not on your list / Add it;
    - the button "Add N sites".
  - `admin/site-form-dialog.tsx`, Add billboard and Edit:
    - fields SL, Brand, Location*, City / district, Size / format, Vendor, Start, End, Cost (BDT), Latitude, Longitude;
    - it shows the business found ("Business: Salt" or "Business: not on your list");
    - the Google Maps tip;
    - photos: 96×68 thumbnails with ×, "No photos yet", and "Upload photo" (edit mode only; add first, then photos);
    - "Delete site", red, edit mode only, opens a confirm dialog with the exact text;
    - Cancel and Save. Errors show near the field, using the server's messages.
  - `admin/brand-picks.tsx`: the shared "Not on your list" list, where Add it gives a business `<select>` and collects `newBrands`.
  - `src/app/(modules)/ooh/photo-shrink.ts`:
    - `fitWithin(w, h, max = 1600): { w: number; h: number }` (pure, tested);
    - `shrinkPhoto(file: File): Promise<Blob>`, which refuses non-images and files over 20 MB with the exact messages, draws to a canvas with `fitWithin`, and encodes `image/jpeg` at 0.85.
- Every write: call the action or route with `baseVersionId`. On `STALE_MESSAGE`, show it with a "Reload" button (`router.refresh()`). On success, `router.refresh()`.
- Tests:
  - `photo-shrink.test.ts` for `fitWithin`: 4000×3000 gives 1600×1200; 1000×800 is unchanged; 900×3000 gives 480×1600.
  - Extend `ooh-body.test.tsx`: with `admin` false, no toolbar, no "+ Photo", no Edit; with true, they render.
  - Render tests for the master dialog's preview text and the paste preview, with a fixed preview object.

- [ ] Steps: tests first (fail), implement, `npx vitest run "src/app/(modules)/ooh"`, tsc, eslint, a browser check on a scratch store (`scratchpad/media-mind-e2e-<name>`, never `D:/media-mind-data`), commit `feat(ooh): admin upload, paste, add, edit, delete and photos on 2.3`.

---

### Task 6: Set on map / Move pin

**Load the `design-taste-frontend` skill before writing any UI in this task.**

**Files:**
- Modify: `src/app/(modules)/ooh/ooh-map.tsx`, `ooh-sites-context.tsx`, `sites-table.tsx` (admin "Set on map" / "Move pin" in the Map pin column), `site-dialog.tsx` (same button).
- Create: `src/app/(modules)/ooh/admin/pick-banner.tsx`
- Test: `src/app/(modules)/ooh/map-view.test.ts` (a pure `screenToLngLat` helper, if added), and `ooh-body.test.tsx`.

Behaviour (spec, slice B):
- **Starting pick mode:** "Set on map" or "Move pin" starts pick mode for that site. It clears the division selection. If the site has a pin, the map jumps to it at 6× (`fitBox` on the pin point, 6).
- **Banner** over the map: a white panel with an amber edge reading "Click on the map to place '<location>'", the hint "Zoom in with + / − or scroll for an exact spot.", and a Cancel button. Esc also cancels.
- **While picking:**
  - the cursor is a crosshair;
  - division clicks and pin clicks are off;
  - wheel zoom and drag pan still work.
- **Saving the pin:** a click that is not a drag (`isClick`) converts the point with the SVG screen matrix and `unproject`, rounded to 6 decimals.
  - Outside the box: the banner shows "That point is outside Bangladesh. Click inside the map." and stays in pick mode.
  - Otherwise it calls `saveOohSiteAction({ op: "pin", siteId, lat, lng, baseVersionId })`.
  - On success it leaves pick mode, refreshes, and focuses the pin (amber).
  - On a stale error it shows the error with Reload.
- Viewers never see these buttons.

- [ ] Steps: tests first, implement, run vitest/tsc/eslint, a browser check on a scratch store, commit `feat(ooh): set or move a pin by clicking the map`.

---

### Task 7: Slice A carry-overs

From the slice A final review, deferred to this slice.

**Files:** `src/lib/pages/ooh.ts`, `ooh.test.ts`, `src/app/(modules)/ooh/division-table.tsx`, `src/lib/fy.ts`, `src/lib/ooh/cost.ts`, `src/lib/pages/fy-spend.ts`, a new `src/lib/pages/mn-format.ts`, `client-bundle.test.ts`, `src/lib/ooh/site.test.ts`, `cost.test.ts`.

1. **"Not on map" row.**
   - The division table gets a "Not on map" row before Total when `noPin.count > 0`, so the rows add up to the Total.
   - Builder: `OohView.notOnMap: { sites, live, contractMn, fyMn, share } | null`, with the share of FY cost like the other rows.
   - Test that the 8 rows plus Not on map sum to the Total for sites, contract and FY.
2. **Light formatting module.** Move `formatMn` and `mnText` to `src/lib/pages/mn-format.ts`. `fy-spend.ts` re-exports them, so importers keep working. The OOH client files import from `mn-format`. Extend the client-bundle guard to refuse value imports of `@/lib/pages/fy-spend` in `src/app/(modules)/ooh/*.tsx`.
3. **One FY-start helper.** Add `fyStartOfDate(date: "YYYY-MM-DD"): number` to `src/lib/fy.ts`, tested. Use it in `ooh.ts` (`fyStartOfDay`) and in `cost.ts` (`fyOf`). `currentFyStart` uses it too.
4. **Bars versus KPI.** Bars keep only lines with FY to date above 0. When the sum of negative lines is not 0, add a note to `spend`: "Includes credits of x.xx Mn not shown as bars." The UI shows it under the bars. Tested with a hand-made negative line.
5. **Task 1 test gaps:** `hasPin` true, `city` passthrough, a leap-day overlap (2028-02-29), and zero or negative cost not spread.

- [ ] Steps: tests first, implement, `npx vitest run src/lib "src/app/(modules)/ooh"`, tsc, eslint, commit `refactor(ooh): not-on-map row, light Mn format module, one FY-start helper, credit note`.

---

### Task 8: Browser test for slice B

**Files:** Create `e2e/ooh-edit.spec.ts`. Run it in the `chromium` project, after `ooh-page.spec.ts`, which runs earlier in alphabetical order. The tests are serial, and a test only relies on state that its own `beforeAll` sets up.

Cases:
1. **Viewer:** no toolbar, no "+ Photo", no Edit or Set on map. A POST from the viewer context to each `/api/ooh/*` POST route gets 403.
2. **Admin, master sheet upload:**
   - Upload his master sheet through the dialog.
   - The preview says "40 billboard rows read. 40 update existing sites, 0 are new. 0 sites…" when slice A's spec has seeded the same 40. Work out the expected counts in the test from the active version via the e2e store.
   - The "Not on your list" names equal the test's own unknown-brand list from the reader rows and the e2e catalog.
   - Publish. A new "OOH sites" row appears in Upload History with its file.
3. **Add billboard:**
   - Location "E2E Test Site", Brand "ACI Pure Salt", start and end dates, cost 120000, no coordinates.
   - Save. The table shows it with "Not on map", and the Total sites is up by 1.
4. **Set on map:**
   - For "E2E Test Site", click Set on map. The banner shows.
   - Click inside Dhaka division. The pin appears in Dhaka, and the Dhaka sites count is up by 1.
   - Click outside the outline but inside the panel corner (outside the box): the outside message shows.
5. **Photo:** upload a small generated JPEG (a fixture made in the test with a canvas in the page, or a tiny JPEG byte array written to a temp file). The thumbnail shows. The hover tooltip of that pin shows the image. `GET /api/ooh/photos/<id>` returns `image/jpeg` with `nosniff`.
6. **Edit:** change the cost to 150000. The table shows "1,50,000", and the photo is kept.
7. **Paste:** paste 2 rows in master sheet order, one valid and one with lat 10. The preview shows 1 to add and 1 skipped with the reason. Add. The total sites is up by 1.
8. **Delete:** delete "E2E Test Site". The confirm text is exact, and the site is gone.
9. **Restore:** restore the version before the delete from Upload History. The site is back with its photo.
10. **Stale:**
    - open the Add dialog in two pages;
    - save in the first, then save in the second;
    - the second gets the exact stale message, and Reload works.
11. **Phone 375 px:** the dialogs fit, with no sideways page scroll.
12. **Dark mode:** the dialogs are readable. Put the theme back.

Clean-up: specs share the e2e temp store, so the spec leaves sites in a known state. It restores the version from before it started, by `versionId` through the UI or `restoreVersion` in `withE2eStore`.

- [ ] Steps: write the spec. Run `npx playwright test e2e/ooh-page.spec.ts e2e/ooh-edit.spec.ts --project=chromium`, then `npx vitest run` and `npx next build`. Commit `test(ooh): slice B browser test`.

---

## After the tasks (controller)

- Final whole-branch review, the review receipt, and the release checks (`npm audit --omit=dev`, gitleaks if installed).
- Merge `--no-ff` into main, and push main and the branch to `personal`.
- Tick p4-01, p4-02, p4-05, p4-06 and p4-12. Slice C follows: Home snapshot, Phase 4 walk p4-90, gate p4-09.
