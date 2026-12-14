# Simpler ATL (TV) upload Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Replace the ATL card's "Check before publishing" pop-up with the drawn flow: a card with one live-month chip
per TV category, a short "Check N files" list (Ready / Needs you / Can't publish), a decide-once box for new brand
names, and a three-step first setup for new TV categories. Spec: `docs/spine/specs/2026-12-14-atl-upload-design.md`.
Drawings: canvas 29b37185-a970-4713-b061-f7cd4099a012 frames 10 to 17 (files `project/ATL-1-card` to `ATL-8-allbrands`).

**Architecture:** The server keeps its preview and publish routes. Preview gains a per-file `status`, `latestMonth` and
the category's list names; a new `names` decision (competitor / our brand / same as) becomes two new catalog changes
applied in the publish transaction. A known-category file with undecided new names is "needs". On the client, a new
`AtlCard` replaces `DataCard` for the ATL card only, built from one pure module (`atl-batch.ts`) and four small
components. Other cards keep `DataCard` and `FileBlock` unchanged.

**Tech Stack:** Next.js 16 App Router (read `node_modules/next/dist/docs/` before touching pages), React 19, Tailwind
v4, Drizzle + libSQL store, zod, Vitest, Playwright.

## Global Constraints

- App root: `aci-media-dashboard/` inside the worktree. Run commands there.
- Never touch `D:/media-mind-data`, not even to read or copy it. Store tests use `createTestStore()` only. Live tests use
  a scratch copy under the session scratchpad.
- No new store table and no migration. `dataset_version` and `upload_file` rows are never updated or deleted.
- Names: `cleanName` (1 to 120 chars) and `normName` from `src/store/catalog.ts` / `src/lib/names-normal.ts`.
- Competitor rules from ATL competitors stay as they are (own vs competitor only from the category's `ownBrands`;
  skipped names are known and never offered again).
- Only the ATL card changes. `DataCard`, `FileBlock`, `file-controls.tsx` keep working for every other card.
- UI: shared components in `src/components/ui` (Button, Badge, Dialog, Input, Select/DropdownMenu, Checkbox) and theme
  tokens only, no raw hex. Status colours: Ready = existing green token classes, Needs you = existing amber, Can't
  publish = existing red (as `file-block.tsx` chips use today). No em dashes in visible text. Sidebar not touched.
  Load the `design-taste-frontend` skill before each UI task. Check desktop and phone (375 px) screenshots.
- Copy: exact strings from the spec. Months use `monthLabel` ("Oct'26").
- Security (security-standard section 1): every id or name from the client is re-checked on the server against the
  file's own category (a "same as" target must be a competitor or own brand of that category, else it is added as a
  new competitor); zod limits on every new decision field; Drizzle only (parameterised); no new route, so the existing
  upload guards (`readUploadRequest`: who may upload, origin, size) cover everything; tests on the in-memory store only.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never commit `.spine/`, `src/.spine/`,
  `.claude/`, `.env.local`, or `node_modules`.

---

### Task 1: Store, two new catalog changes

**Files:**
- Modify: `src/store/catalog.ts` (`CatalogChange` union, `applyCatalogChanges`)
- Test: `src/store/catalog.test.ts` (new `describe("ATL name decisions")`)

**Interfaces:**
- Produces (new `CatalogChange` members):
  - `{ op: "addOwnBrands"; atlName: string; names: string[] }`: appends each name (cleaned, deduped by normName) to the
    category's `ownBrands`, keeping the 50 cap (`MAX_OWN_BRANDS`); a name already own is left alone. Category found by
    normName of `atlName`; unknown or hidden category throws `ValidationError` like `addAtl`'s business check.
  - `{ op: "competitorSameAs"; atlName: string; name: string; competitor: string }`: finds the competitor of that
    category by any spelling (`findCompetitorName(tx, atl.slug, normName(competitor))`); none found throws. Inserts an
    `atlCompetitorName` row `{ atlSlug, normName: normName(name), name, competitorId }` unless that spelling is already
    known to the category.

- [ ] **Step 1: Write the failing tests**

```ts
describe("ATL name decisions", () => {
  it("addOwnBrands adds a name to the category's own brands once", async () => {
    const store = await createTestStore();
    await withCategory(store, "Savlon Soap", ["ACI Savlon Soap"]); // helper: business + addAtl via applyCatalogChanges
    await store.transaction((tx) => applyCatalogChanges(tx, [
      { op: "addOwnBrands", atlName: "savlon soap", names: ["Savlon Active", "savlon  active", "ACI Savlon Soap"] },
    ]));
    expect((await getCatalog(store)).atlOf("Savlon Soap")!.ownBrands).toEqual(["ACI Savlon Soap", "Savlon Active"]);
  });

  it("competitorSameAs adds a spelling to that category's competitor", async () => {
    const store = await createTestStore();
    await withCategory(store, "Diaper", ["Twinkle"]);
    await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addCompetitors", atlName: "Diaper", names: ["Huggies"] }]));
    await store.transaction((tx) => applyCatalogChanges(tx, [
      { op: "competitorSameAs", atlName: "Diaper", name: "Huggies Dry", competitor: "huggies" },
    ]));
    const cat = await getCatalog(store);
    expect(cat.competitorOf(cat.atlOf("Diaper")!.slug, "Huggies Dry")!.name).toBe("Huggies");
  });

  it("competitorSameAs refuses a competitor of another category", async () => {
    const store = await createTestStore();
    await withCategory(store, "Diaper", ["Twinkle"]);
    await withCategory(store, "Salt", ["ACI Pure Salt"]);
    await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addCompetitors", atlName: "Salt", names: ["Molla"] }]));
    await expect(store.transaction((tx) => applyCatalogChanges(tx, [
      { op: "competitorSameAs", atlName: "Diaper", name: "Molla Salt", competitor: "Molla" },
    ]))).rejects.toThrow();
  });
});
```

`withCategory(store, name, own)`: a local test helper that runs `applyCatalogChanges` with
`{ op: "addBusiness", name: "Toiletries" }` (once) and `{ op: "addAtl", name, businessSlug: "toiletries", ownBrands: own }`.

- [ ] **Step 2: Run** `npx vitest run src/store/catalog.test.ts -t "ATL name decisions"`. Expected: FAIL (unknown op).

- [ ] **Step 3: Implement.** Add both members to `CatalogChange`. In `applyCatalogChanges`, handle them before the
  `cleanName(change.name)` line like `addCompetitors`:

```ts
if (change.op === "addOwnBrands") { await addOwnBrands(tx, change.atlName, change.names); continue; }
if (change.op === "competitorSameAs") { await competitorSameAs(tx, change.atlName, change.name, change.competitor); continue; }
```

```ts
async function openAtl(db: StoreTx, atlName: string) {
  const [atl] = await db.select().from(atlCategory).where(eq(atlCategory.normName, normName(atlName))).limit(1);
  if (!atl || atl.hidden) throw new ValidationError(`The TV category "${atlName}" is not on the list.`);
  return atl;
}
async function addOwnBrands(db: StoreTx, atlName: string, names: string[]) {
  const atl = await openAtl(db, atlName);
  const own = cleanOwnBrands([...atl.ownBrands, ...names.map(cleanName)]); // dedupes by normName, caps at 50
  await db.update(atlCategory).set({ ownBrands: own }).where(eq(atlCategory.slug, atl.slug));
}
async function competitorSameAs(db: StoreTx, atlName: string, name: string, competitor: string) {
  const atl = await openAtl(db, atlName);
  const target = await findCompetitorName(db, atl.slug, normName(competitor));
  if (!target) throw new ValidationError(`"${competitor}" is not a competitor of ${atl.name}.`);
  const spelling = cleanName(name);
  if (await findCompetitorName(db, atl.slug, normName(spelling))) return;
  await db.insert(atlCompetitorName).values({ atlSlug: atl.slug, normName: normName(spelling), name: spelling, competitorId: target.competitorId });
}
```

  Read `cleanOwnBrands`, `findCompetitorName` and the `atlCategory.ownBrands` column type first and match them (if
  `cleanOwnBrands` throws past 50 instead of capping, keep its behaviour and assert it in a test).

- [ ] **Step 4: Run** the same command. Expected: PASS. Then `npx vitest run src/store`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(atl-upload): store changes for our-brand and same-as name decisions`.

---

### Task 2: Preview status, newest month, and the names decision

**Files:**
- Modify: `src/server/ingest.ts` (`DecisionsSchema`, `FilePreview`, `prepareFile` ATL part, `prepareAll`, `applyChanges`)
- Test: `src/server/ingest.test.ts` (new `describe("ATL upload status and names")`; update existing known-category
  new-competitor tests near :898 that expect `canPublish: true`)

**Interfaces:**
- Consumes: Task 1 changes.
- Produces:
  - `DecisionsSchema.names: z.array(z.object({ name: z.string().max(120), action: z.enum(["competitor", "own", "same"]), target: z.string().max(120).nullish() })).max(500).default([])`; `Decisions` gains `names`.
  - `FilePreview.status: "ready" | "needs" | "blocked"`.
  - `FilePreview.latestMonth: string | null` (ATL only: `monthLabel` of the newest month, e.g. "Oct'26").
  - `FilePreview.atlListNames: string[]` (known category only: its competitors' names that are not skipped, then its
    own brands, sorted; empty otherwise). The "same as" choices.
  - Exported const `NEW_NAMES_REASON = (n: number) => `${n} new ${n === 1 ? "brand" : "brands"} to check``.

Rules in `prepareFile`, ATL with a **known** category (`knownSlug !== null`):
- `offered` as today. A name is decided when it is in `decisions.competitors` (Add all) or has a `decisions.names`
  entry (matched by normName). Decided names become changes, in this order, after today's `addCompetitors` push:
  - `competitor` -> collected into the same `addCompetitors` change;
  - `own` -> one `{ op: "addOwnBrands", atlName, names }`;
  - `same` with a target that is a non-skipped competitor of this category -> `{ op: "competitorSameAs", atlName, name, competitor: target }`;
    with a target that is one of the category's own brands (normName) -> added to the `addOwnBrands` names;
    any other target -> treated as `competitor`.
- `preview.newCompetitors` = offered names not decided. If any remain: `return block(NEW_NAMES_REASON(n), null)` with
  `status: "needs"` (replace today's "N new competitors found." warning for known categories).
- New category (`knownSlug === null`): unchanged (Add all through `decisions.competitors`, never blocks).

Status everywhere: `ready` when `canPublish`; `needs` when blocked by `needsBusiness`, `newCategory`,
`newBusinesses` or undecided new names; `blocked` for read errors, wrong file, and "Two files are for X" (set in
`prepareAll`). Set it in `block()` (pass the status) and at the end of `prepareFile`.

`applyChanges`: add cases `addOwnBrands` and `competitorSameAs` that call `applyCatalogChanges(tx, [change])` (their
`atlName` is a name, so no slug remap is needed; the category is added earlier in the same transaction when new).

- [ ] **Step 1: Write the failing tests** (use the existing ATL fixtures/helpers in `ingest.test.ts`; `savlonFile()`
  stands for the helper there that builds an ATL workbook with given brand rows, and `publishCategory` for the
  existing setup that publishes a known category first; reuse their real names):

```ts
describe("ATL upload status and names", () => {
  it("a known category with a new name needs the user", async () => {
    const store = await storeWithSavlon(["Lux", "Dettol"]);      // category known, competitors Lux and Dettol
    const [p] = await previewUploads(store, [savlonFile(["ACI Savlon Soap", "Lux", "Dettol", "Meril"])]);
    expect(p.status).toBe("needs");
    expect(p.canPublish).toBe(false);
    expect(p.blockReason).toBe("1 new brand to check");
    expect(p.newCompetitors).toEqual(["Meril"]);
    expect(p.latestMonth).toMatch(/^[A-Z][a-z]{2}'\d{2}$/);
    expect(p.atlListNames).toEqual(["ACI Savlon Soap", "Dettol", "Lux"]);
  });

  it("each names action makes the file ready and is saved on publish", async () => {
    const store = await storeWithSavlon(["Lux", "Dettol"]);
    const file = savlonFile(["ACI Savlon Soap", "Lux", "Dettol", "Meril", "Savlon Active", "Lux Soap", "Zoo"]);
    const names = [
      { name: "Meril", action: "competitor" as const },
      { name: "Savlon Active", action: "own" as const },
      { name: "Lux Soap", action: "same" as const, target: "Lux" },
      { name: "Zoo", action: "same" as const, target: "Not On List" },
    ];
    const [p] = await previewUploads(store, [{ ...file, decisions: { businesses: [], brands: [], competitors: [], names } }]);
    expect(p.status).toBe("ready");
    await publishUploads(store, [{ ...file, decisions: { businesses: [], brands: [], competitors: [], names } }]);
    const cat = await getCatalog(store);
    const slug = cat.atlOf("Savlon Soap")!.slug;
    expect(cat.atlOf("Savlon Soap")!.ownBrands).toContain("Savlon Active");
    expect(cat.competitorOf(slug, "Lux Soap")!.name).toBe("Lux");
    expect(cat.competitorOf(slug, "Meril")).not.toBeNull();
    expect(cat.competitorOf(slug, "Zoo")).not.toBeNull(); // unknown target: added as a new competitor
  });

  it("a read error is blocked, a new category needs the user", async () => {
    const store = await createTestStore();
    const [bad, fresh] = await previewUploads(store, [notAnAtlFile(), savlonFile(["ACI Savlon Soap", "Lux"])]);
    expect(bad.status).toBe("blocked");
    expect(fresh.status).toBe("needs");
    expect(fresh.newCategory).not.toBeNull();
  });
});
```

  Write the helpers `storeWithSavlon`, `savlonFile`, `notAnAtlFile` from what `ingest.test.ts` already uses for its
  ATL tests (read :762 to :960 first); do not invent a new workbook builder if one exists.

- [ ] **Step 2: Run** `npx vitest run src/server/ingest.test.ts -t "ATL upload status and names"`. Expected: FAIL.
- [ ] **Step 3: Implement** the rules above. Keep the publish re-read: `publishUploads` already re-runs `prepareAll` and
  refuses a blocked file, so a "needs" file can never be published.
- [ ] **Step 4: Run** `npx vitest run src/server src/app/api src/lib/ingest`. Expected: PASS after updating the old
  known-category new-competitor tests to the new "needs" rule (state the change in the commit body).
- [ ] **Step 5: Commit** `feat(atl-upload): preview status, newest month and decide-once names`.

---

### Task 3: Pure batch logic for the ATL card

**Files:**
- Create: `src/app/(modules)/data-entry/atl-batch.ts`
- Modify: `src/app/(modules)/data-entry/logic.ts` (`RowDraft.names`, `emptyDraft`, `toDecisions` sends `names`)
- Modify: `src/store/datasets.ts` (add `listAtlLive`)
- Test: `src/app/(modules)/data-entry/atl-batch.test.ts`, `src/store/datasets.test.ts` (one test for `listAtlLive`)

**Interfaces:**
- Consumes: `FilePreview.status`, `latestMonth`, `atlListNames`, `newCompetitors`, `newCategory`, `newBrands`, `atlCategory`.
- Produces:

```ts
// logic.ts
export type NameChoice = { name: string; action: "competitor" | "own" | "same"; target: string | null };
// RowDraft gains: names: NameChoice[]  (emptyDraft: names: []); toDecisions copies valid entries (name and target <= 120 chars, max 500).

// datasets.ts
export type AtlLive = { datasetKey: string; months: string[]; createdAt: Date };
export async function listAtlLive(store: Store): Promise<AtlLive[]>; // active atl:* versions, months from the version summary JSON

// atl-batch.ts
export type AtlStatus = "ready" | "needs" | "blocked";
export type AtlLine = { index: number; category: string; status: AtlStatus; rows: number; month: string | null; newNames: number; reason: string | null; note: string | null };
export function atlLines(previews: FilePreview[], fileNames: string[]): AtlLine[];
export function statusCounts(lines: AtlLine[]): { ready: number; needs: number; blocked: number };
export function footNote(lines: AtlLine[], liveMonth: (category: string) => string | null): string;
export type NameRow = { key: string; name: string; categories: string[]; options: { value: string; label: string }[] };
export function nameRows(previews: FilePreview[]): NameRow[];
export function applyNames(drafts: RowDraft[], previews: FilePreview[], choices: NameChoice[]): RowDraft[];
export function isSetup(previews: FilePreview[], drafts: RowDraft[]): boolean;
export type SetupCounts = { categories: number; newBusinesses: number; needBusiness: number; brands: number; ours: number; competitors: number };
export function setupCounts(previews: FilePreview[], drafts: RowDraft[]): SetupCounts;
export function addAllSetup(drafts: RowDraft[], previews: FilePreview[]): RowDraft[];
export function readyIndexes(previews: FilePreview[]): number[];
export type AtlChip = { slug: string; name: string; month: string; fresh: boolean };
export function atlChips(live: AtlLive[], atl: readonly { slug: string; name: string; businessSlug: string }[], scope: BusinessScope): AtlChip[];
export function lastUploadLine(chips: AtlChip[], live: AtlLive[]): string | null;
```

Behaviour:
- `atlLines`: category = `preview.atlCategory?.name ?? preview.newCategory?.title ?? fileNames[i]`; rows = `rowCount`;
  month = `latestMonth`; newNames = `newCompetitors.length` when status is "needs" and the category is known;
  reason = first error, else `blockReason`, for "blocked"; note = first warning for "ready" (e.g. same file as in use).
- `footNote`: any needs -> "Ready files can go live now. The rest keep last month's data until sorted."; else blocked
  only -> "Rice will be left out. Its Sep'26 data stays live." with the real category names joined by ", " and the
  live month from `liveMonth` (no month known -> "Rice will be left out."); else "".
- `nameRows`: one row per distinct normName across files whose category is known and status "needs"; `categories` =
  those files' categories; `options` = union of those files' `atlListNames`, each `{ value: name, label: name }`.
- `applyNames`: for each file, sets `draft.names` to the choices whose normName is in that file's `newCompetitors`.
- `isSetup`: true when any preview has `newCategory` or any draft has `atl` set (a category being set up stays in setup
  after Confirm).
- `addAllSetup`: for every setup file sets `competitors = preview.newCompetitors` and ticks every `brands` entry
  (our brands not on the brand list), like `addAllCompetitors` does today.
- `readyIndexes`: indexes with `status === "ready"`.
- `atlChips`: one chip per live version in scope (use `inScope(scope, datasetBusiness(key, atl))`), name from the
  catalog by slug (`atl:<slug>`), month = `monthLabel(last of months)`, fresh = createdAt within 10 minutes of the
  newest live createdAt; sorted by catalog order of names.
- `lastUploadLine`: "Last upload: 12 files, today 11:40. See Upload History for the files." (count of fresh chips,
  `whenDhaka` of the newest createdAt, "1 file" singular); null when nothing is live.

- [ ] **Step 1: Write the failing tests** in `atl-batch.test.ts` with a `preview(over: Partial<FilePreview>)` factory
  (all FilePreview fields with neutral defaults). Cover, with exact expected values:

```ts
it("lines show status, rows, month and the reason", () => {
  const lines = atlLines([
    preview({ status: "ready", atlCategory: { name: "Savlon Soap", ownBrands: [] }, rowCount: 212, latestMonth: "Oct'26" }),
    preview({ status: "needs", atlCategory: { name: "Diaper", ownBrands: [] }, newCompetitors: ["Molfix", "Huggies"], blockReason: "2 new brands to check" }),
    preview({ status: "blocked", errors: ["The Dash Board sheet is missing in this file."] }),
  ], ["a.xlsx", "b.xlsx", "rice.xlsx"]);
  expect(lines.map((l) => [l.category, l.status, l.newNames, l.reason])).toEqual([
    ["Savlon Soap", "ready", 0, null], ["Diaper", "needs", 2, null], ["rice.xlsx", "blocked", 0, "The Dash Board sheet is missing in this file."],
  ]);
  expect(statusCounts(lines)).toEqual({ ready: 1, needs: 1, blocked: 1 });
});
it("a name in two files is one row with both categories' choices", () => { /* Diaper + Spices both offer "Radhuni" */ });
it("applyNames gives each file only its own names", () => { /* two drafts, three choices */ });
it("setup counts and Add all", () => { /* newCategory preview with newCompetitors and newBrands */ });
it("chips: month, fresh within 10 minutes, scope", () => { /* three live versions, one older by an hour, one out of scope */ });
it("footNote for needs, for blocked only, and none", () => { /* exact strings above */ });
```

  Each commented test must be written in full with concrete inputs and `toEqual` on exact outputs before Step 2.
  Plus in `logic.test.ts`: `toDecisions` sends `names` and drops an entry with a 121-character target.
  Plus in `datasets.test.ts`: `listAtlLive` returns only `atl:*` active versions with their months.

- [ ] **Step 2: Run** `npx vitest run "src/app/(modules)/data-entry" src/store/datasets.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same. Expected: PASS.
- [ ] **Step 5: Commit** `feat(atl-upload): batch logic, live chips and name choices`.

---

### Task 4: ATL card and Check N files (frames 10, 11, 13, 14)

**Files:**
- Create: `src/app/(modules)/data-entry/atl-card.tsx` (card face with chips + drop area + dialog shell and state)
- Create: `src/app/(modules)/data-entry/atl-check-list.tsx` (the list, pills, foot note, buttons)
- Modify: `src/app/(modules)/data-entry/page.tsx` (ATL card uses `AtlCard`; loads `listAtlLive`; viewers get the chips
  without the drop area)
- Test: `src/app/(modules)/data-entry/atl-check-list.test.tsx`, `src/app/(modules)/data-entry/atl-card.test.tsx`

**Interfaces:**
- Consumes: Task 3 functions; `postUploads`, `uploadForm`, `toDecisions`, `takeFiles`, `startDraft`, `publishedMessage`.
- Produces:
  - `AtlCard({ state, chips, lastUpload, businesses, canEnter }: { state: CardState; chips: AtlChip[]; lastUpload: string | null; businesses: BusinessOption[]; canEnter: boolean })`.
  - `AtlCheckList({ lines, liveMonth, busy, onSort, onRemove, onPublish }: { lines: AtlLine[]; liveMonth: (c: string) => string | null; busy: boolean; onSort: () => void; onRemove: (index: number) => void; onPublish: () => void })`.
  - `AtlCard` holds `files`, `drafts`, `previews` like `DataCard` (copy its newest-request-wins `check()` and `apply()`),
    plus `view: "list" | "names" | "setup" | "categories" | "brands"`.

Behaviour (exact copy in the spec "ATL card" and "Check N files" sections):
- Card: title, line, chips grid (3 columns desktop, 2 phone; green month when `fresh`), drop area with "Drop the Dash
  Board files here", "All 13 at once, or only the ones that changed." (the number is the chip count when > 0, else the
  line is "All at once, or only the ones that changed."), Choose files button (hidden input, `multiple`, `.xlsx`),
  `lastUpload` line under it. `canEnter` false: chips only.
- Dialog title "Check N files". Pills for non-zero counts ("10 ready", "2 need you", "1 can't publish"). One row per
  line: category, pill, "N rows", month or, for needs, "N new brands to check" with **Sort it**; blocked rows red with
  the reason and **Remove**; ready rows with a note show it in muted text. Foot note from `footNote`. Buttons
  **Sort the N left** (needs > 0, opens names view) and **Publish N ready** (disabled at 0 or while busy).
- Publish sends only `readyIndexes(previews)` files and their drafts. Toast `publishedMessage(...)`, and when files
  were left out a second line "Left out: Rice." Then clear and `router.refresh()`.
- When `isSetup(previews, drafts)` the dialog shows Task 6's setup view instead (until Task 6 lands, render the list).
- Reading: skeleton rows with the file names while checking (reuse the `SkeletonBlock` look).

- [ ] **Step 1:** Load `design-taste-frontend`. Write failing component tests (Testing Library, as `new-competitors.test.tsx`
  does): pills and rows render from lines; Sort it calls `onSort`; Remove calls `onRemove(2)`; "Publish 1 ready"
  disabled when ready is 0; foot note text. For `atl-card.test.tsx`: chips render name and month, fresh chip has the
  green class, viewer sees no "Choose files".
- [ ] **Step 2: Run** `npx vitest run "src/app/(modules)/data-entry/atl-"`. Expected: FAIL.
- [ ] **Step 3: Implement**, then wire `page.tsx`: `const live = await listAtlLive(store)`;
  `const chips = atlChips(live, catalog.atl, scope)`; for the card whose `card.type === "atl"` render
  `<AtlCard state={c} chips={chips} lastUpload={lastUploadLine(chips, live)} businesses={businesses} canEnter={enter} />`.
- [ ] **Step 4: Run** the data-entry tests and `npx tsc --noEmit`. Expected: PASS, clean.
- [ ] **Step 5:** Desktop and 375 px screenshots of the card and the list on the 3100 dev server (temp store). Commit
  `feat(atl-upload): ATL card with live months and Check N files`.

---

### Task 5: Decide-once box for new brand names (frame 12)

**Files:**
- Create: `src/app/(modules)/data-entry/atl-names-box.tsx`
- Modify: `src/app/(modules)/data-entry/atl-card.tsx` (view "names")
- Test: `src/app/(modules)/data-entry/atl-names-box.test.tsx`

**Interfaces:**
- Consumes: `nameRows`, `applyNames`, `NameChoice`.
- Produces: `AtlNamesBox({ rows, files, onBack, onDone }: { rows: NameRow[]; files: number; onBack: () => void; onDone: (choices: NameChoice[]) => void })`.

Behaviour: title "N new brands in N files" (singular forms), line "Decide each brand once. It is used in every file it
appears in." One row per `NameRow`: name, "Found in Diaper" (categories joined by ", "), a choice control with
**New competitor** (default), **Our brand**, **Same as …** (then a pick of `options`; Done disabled until picked).
When a row has two or more categories and Same as is chosen, show under it "In the other categories it is added as a
new competitor." Buttons **Back to the list** and **Done, N files ready** (N = files that will be ready). `onDone`
-> `apply(applyNames(drafts, previews, choices))` then back to the list (the server preview confirms "ready").

- [ ] **Step 1:** Load `design-taste-frontend`. Failing tests: rows, default choice, Same as needs a pick, `onDone`
  receives `[{ name: "Molfix", action: "competitor", target: null }, { name: "Huggies Dry", action: "same", target: "Huggies" }]`.
- [ ] **Step 2: Run** `npx vitest run "src/app/(modules)/data-entry/atl-names-box"`. Expected: FAIL.
- [ ] **Step 3: Implement** with real `<button>`/`<select>` or the shared Select, labels tied to each row's name.
- [ ] **Step 4: Run** again and the data-entry folder. Expected: PASS.
- [ ] **Step 5:** Screenshots desktop and phone. Commit `feat(atl-upload): decide new brand names once`.

---

### Task 6: First setup: steps, categories table, brands view (frames 15 to 17)

**Files:**
- Create: `src/app/(modules)/data-entry/atl-setup.tsx` (three steps), `atl-categories-table.tsx`, `atl-brands-view.tsx`
- Modify: `src/app/(modules)/data-entry/atl-card.tsx` (views "setup", "categories", "brands")
- Test: `atl-setup.test.tsx`, `atl-categories-table.test.tsx`, `atl-brands-view.test.tsx` (same folder)

**Interfaces:**
- Consumes: `setupCounts`, `addAllSetup`, `undoCompetitors`, `categoryDefaults`, `pickValue`, `NEW_BUSINESS`, `BusinessPick`.
- Produces:
  - `AtlSetup({ counts, firstUpload, categories, categoriesDone, brandsDone, readyCount, busy, onCategories, onBrands, onPublish, onCancel })`
    where `categories: { name: string; guessed: boolean }[]`.
  - `AtlCategoriesTable({ rows, businesses, onBack, onConfirm })` with
    `rows: { index: number; name: string; business: BusinessPick; ownBrands: string[]; fileBrands: string[]; competitors: number }[]`
    and `onConfirm(next: { index: number; business: BusinessPick; ownBrands: string[] }[])`.
  - `AtlBrandsView({ rows, total, ours, added, busy, onAddAll, onUndo, onBack })` with
    `rows: { category: string; ours: string[]; names: string[] }[]`.

Behaviour (exact copy in the spec "First setup" section):
- Setup line: first upload (`chips.length === 0`) -> "This is your first ATL upload, so nothing is on your list yet. Set
  it up once. Next month this is skipped."; else "N new TV categories. Set them up once." Pills from `setupCounts`.
  Step 1 chips green (guessed business) / red (needs one), **Check categories**. Step 2 **Check brands**. Step 3
  disabled "Opens when the two above are done." until `categoriesDone && brandsDone`, then **Publish N**
  (N = `readyIndexes` count). Foot "Nothing goes live until you press Publish." and **Cancel**.
- `categoriesDone` = every setup file's draft has `atl` with a business and at least one own brand.
  `brandsDone` = Add all pressed (every setup file's `competitors` equals its `newCompetitors` offer).
- Table: row per new category with tick box, name, business select (existing businesses + "New business…", default
  from `categoryDefaults`; red "Pick a business" when empty), our brands as removable chips plus "+ add" from
  `fileBrands`, "+ N competitors". Ticked rows show a bar "N ticked  Put them under [select]  New business" that sets
  every ticked row's business. Foot "Businesses you type here are added to Businesses & Brands." **Back** and
  **Confirm N categories** (enabled when every row has a business and an own brand). Confirm writes each draft's
  `atl = { title, business, ownBrands }` and previews again.
- Brands view: "N new brands", "N are ours. N are competitors, each shown under the TV category it was found in."
  Box "Add all N to your list" / "You can rename, hide or delete any brand later in Businesses & Brands." /
  **Add all N** (after adding: "Added. Undo"). "Or look through them first, category by category." rows: category,
  our brand chips (green), first 3 competitor names and "+N more" (expands, as `firstNames`); first 6 rows, then
  "N more TV categories <names> Show". **Back**; "Then: N ready, Publish N."
- Phone: table rows become stacked cards (name, business select, our brands, competitors).

- [ ] **Step 1:** Load `design-taste-frontend`. Failing tests: setup Publish disabled until both done; table Confirm
  disabled with a red row, bulk "Put them under" sets ticked rows; brands view Add all calls `onAddAll`, "+4 more" expands.
- [ ] **Step 2: Run** `npx vitest run "src/app/(modules)/data-entry/atl-"`. Expected: FAIL for the new files.
- [ ] **Step 3: Implement** and wire into `AtlCard` (`isSetup` picks the setup view; setup files publish with the other
  ready files).
- [ ] **Step 4: Run** the data-entry folder and `npx tsc --noEmit`. Expected: PASS, clean.
- [ ] **Step 5:** Screenshots of frames 15 to 17 states, desktop and phone. Commit
  `feat(atl-upload): first setup with categories table and brands view`.

---

### Task 7: Browser tests and old tests brought up to date

**Files:**
- Create: `e2e/atl-upload.spec.ts`
- Modify: `e2e/phase2a-upload.spec.ts`, `e2e/phase2c-names.spec.ts`, `e2e/atl-competitors.spec.ts`, `e2e/atl.spec.ts`,
  `e2e/mobile.spec.ts` (only their ATL-card steps, to the new screens; non-ATL steps unchanged)

**Interfaces:** Consumes the screens from Tasks 4 to 6 (role and name selectors from the exact copy).

- [ ] **Step 1: Write `e2e/atl-upload.spec.ts`** on the 3100 server with the temp store and test admin
  (`e2e/helpers.ts`, `admin-credentials.ts`), using the real files from `Asset/xlsx/` (skip when missing, as `atl.spec.ts`
  does):
  1. First setup: drop 3 Dash Board files into an empty store; "This is your first ATL upload" shows; Check categories,
     put one red row under "New business" "Foods", Confirm; Check brands, Add all; Publish 3; card shows 3 chips with
     green months and the Last upload line.
  2. Monthly with a new name: publish one category, then upload a copy whose brand list has one extra row (build it with
     the existing ATL workbook helper in `e2e/helpers.ts` or `src/lib/ingest` test fixtures); the row says "Needs you"
     and "1 new brand to check"; Sort it; choose Same as an existing competitor; Done; Publish 1 ready.
  3. A wrong file left out: drop a ready file and a non-ATL workbook; the bad row is red with its reason; Publish 1
     ready publishes only the good one; the toast says "Left out:".
  4. Phone 375 px: the list and the categories table fit without sideways scroll.
- [ ] **Step 2: Run** `npx playwright test e2e/atl-upload.spec.ts`. Expected: PASS.
- [ ] **Step 3:** Update the five older specs' ATL steps; run `npx playwright test`. Expected: all PASS.
- [ ] **Step 4:** Full `npx vitest run`, `npx tsc --noEmit`, `npx eslint .`. Expected: PASS, clean (warnings only in
  files this branch does not touch).
- [ ] **Step 5: Commit** `test(atl-upload): browser tests for setup, decide-once and left-out files`.
