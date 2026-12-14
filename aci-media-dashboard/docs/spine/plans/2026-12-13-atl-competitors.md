# ATL competitors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Competitors listed under each TV category, with Rename (merge), Hide, Delete (skip) and Restore, shown in the
upload pop-up and on the Businesses & Brands business page. Spec: `docs/spine/specs/2026-12-13-atl-competitors-design.md`.

**Architecture:** Two new store tables hold each category's competitors and their spellings. Old uploads are never
changed; one pure function applies the rules (drop skipped, rename/merge, mark hidden) to a category's data before
`atlView` builds the page. Upload preview lists new competitor names per ATL file; a decision adds them on Publish.

**Tech Stack:** Next.js 16 App Router (read `node_modules/next/dist/docs/` before touching pages/actions), React 19,
Tailwind v4, Drizzle + libSQL store, Vitest, Playwright.

## Global Constraints

- App root: `aci-media-dashboard/` inside the worktree. Run commands there.
- Never touch `D:/media-mind-data`. Store tests use `createTestStore()` only.
- Store schema in `src/store/schema.ts`; migrations made with `npm run db:store:generate`, then hand-append the seed SQL.
- Old uploads (`dataset_version`, `upload_file`) are never updated or deleted.
- Names: `cleanName` (1 to 120 chars) and `normName` from `src/store/catalog.ts` / `src/lib/names-normal.ts`.
  Not-names: blank, "Others", "Total", "All" (by normName) are never competitors.
- UI: only shared components in `src/components/ui` (Card, Table, Badge, Button, Dialog, DropdownMenu, Input) and
  existing local patterns (`businesses/catalog-controls.tsx` FormDialog/HideToggle, `businesses/fields.tsx`). Theme tokens
  only, no raw hex. No em dashes in any visible text. The sidebar is not touched.
- Copy is plain and short. Exact strings are in the spec.
- Security: every new server action calls the existing admin guard used by `businesses/actions.ts` first; every id/slug
  from the client is re-checked in the store (competitor belongs to the category it claims). Parameterised queries only
  (Drizzle). Tests use the in-memory store.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never commit `.spine/`, `src/.spine/`,
  `.claude/`, `.env.local`, or `node_modules` (a junction in this worktree).

---

### Task 1: Store, competitors and their spellings

**Files:**
- Modify: `src/store/schema.ts` (add `atlCompetitor`, `atlCompetitorName`)
- Create: `drizzle-store/0005_*.sql` (generated) + appended seed SQL; `drizzle-store/meta/*` (generated)
- Create: `src/store/competitors.ts`
- Modify: `src/store/catalog.ts` (`Catalog.competitors`, `CatalogChange` op `addCompetitors`, `applyCatalogChanges`)
- Test: `src/store/competitors.test.ts`

**Interfaces (Produces):**
```ts
// src/store/catalog.ts
export type CatalogCompetitor = { id: number; atlSlug: string; name: string; hidden: boolean; skippedAt: Date | null; names: string[] }; // names: shown name first, then other spellings A-Z
// Catalog gains:
competitors: CatalogCompetitor[];                                   // sorted by name
competitorOf(atlSlug: string, name: string): CatalogCompetitor | null; // any spelling, skipped included
// CatalogChange gains:
| { op: "addCompetitors"; atlName: string; names: string[] }        // atlName = category name/title; finds it by normName
// src/store/competitors.ts
export async function renameCompetitor(store: Store, id: number, name: string): Promise<{ merged: boolean }>;
export async function setCompetitorHidden(store: Store, id: number, hidden: boolean): Promise<void>;
export async function skipCompetitor(store: Store, id: number): Promise<void>;     // Delete in the UI
export async function restoreCompetitor(store: Store, id: number): Promise<void>;
```
Rules: `addCompetitors` skips names that are not-names, our own brands of that category, or already match a spelling of
that category; inserts the competitor and its own spelling row. Rename: refuses a name that is one of the category's own
brands ("That is one of our brands."); if the new name matches another competitor of the same category, moves every
spelling of this one to that one, deletes this one, returns `{merged:true}`; else sets the name and adds the spelling if new.
Unknown id: `ValidationError("That competitor doesn't exist.")`.
Seed SQL (appended to the generated migration, after `--> statement-breakpoint`): for each `dataset` with key
`atl:<slug>` whose slug exists in `atl_category`, insert every distinct name from `json_each(data,'$.brands')` of its
active version that is not in that category's `own_brands` (case-insensitive, trimmed) and not '', others, total, all;
plus one `atl_competitor_name` row per competitor. Use `INSERT OR IGNORE`. Write a test that builds a store at
migration 0004 state is not possible, so instead export the seed as a function `seedCompetitorsSql` NOT needed: test the
seed by running the same SQL text (read from the migration file) against a test store that has an atl dataset.

- [ ] Write failing tests: add via applyCatalogChanges (dedupe, own brand skipped, not-names skipped), competitorOf by
      alias, rename simple (old spelling still matches), rename merge, rename to own brand refused, hide, skip, restore,
      unknown id, seed SQL on a store with one active atl dataset.
- [ ] Run `npx vitest run src/store/competitors.test.ts` → FAIL.
- [ ] Implement schema, generate migration, append seed, implement functions and getCatalog loading.
- [ ] Run the test file and `npx vitest run src/store` → PASS. `npx tsc --noEmit` clean.
- [ ] Commit `feat(atl): competitors per TV category in the store`.

### Task 2: Rules applied to the ATL numbers

**Files:**
- Create: `src/lib/pages/atl-competitors.ts`
- Modify: `src/lib/pages/atl.ts` (`AtlInput.catalog.competitors?` optional; apply in `atlView`)
- Test: `src/lib/pages/atl-competitors.test.ts`, extend `src/lib/pages/atl.test.ts`

**Interfaces:**
- Consumes: `CatalogCompetitor` (only fields `atlSlug, name, hidden, skippedAt, names`).
- Produces:
```ts
export type CompetitorRule = { atlSlug: string; name: string; hidden: boolean; skippedAt: Date | null; names: string[] };
/** Drops skipped rows, renames to the shown name, merges same-name rows per month, dedupes data.brands.
 *  own (normName set) is never touched. Returns the new data and the normNames of hidden competitors (shown names). */
export function applyCompetitors(data: AtlCategory, own: Set<string>, rules: CompetitorRule[]): { data: AtlCategory; hidden: Set<string> };
```
Merge of two rows: grp, ngrp, sp, spots, sov, soe summed (r6); reach max; acd GRP-weighted; cprp = sp/ngrp when ngrp>0
else 0. In `atlView`: build each `Cat` from `applyCompetitors(s.data, own, rulesFor(slug))`; hidden names are removed from
`set`, `ranking`, `competitors` lines, `focusOptions`, and the overview `leader` pick (pick the top non-hidden other brand),
while totals, SOV, rank and `onAir` counts keep them. With no `competitors` in the catalog nothing changes (existing tests
keep passing).

- [ ] Failing tests: skipped row gone from totals; rename shows new name; two spellings in one month merge with the sums
      above; hidden gone from set/ranking/focus but in setTotal and rank; own brand with same spelling untouched.
- [ ] Run → FAIL. Implement. Run `npx vitest run src/lib/pages` → PASS. tsc clean.
- [ ] Commit `feat(atl): rename, hide and skip rules on the ATL numbers`.

### Task 3: Upload, new competitors per TV category

**Files:**
- Modify: `src/server/ingest.ts` (DecisionsSchema `competitors`, FilePreview `newCompetitors`, prepare, applyChanges case)
- Modify: `src/app/(modules)/data-entry/logic.ts` (decisions shape for competitors, if decisions are built there)
- Create: `src/app/(modules)/data-entry/new-competitors.tsx`
- Modify: `src/app/(modules)/data-entry/data-card.tsx` (render the section above file blocks; Add all / Undo)
- Test: extend `src/server/ingest.test.ts`, `src/app/(modules)/data-entry/logic.test.ts`; create
  `src/app/(modules)/data-entry/new-competitors.test.tsx` if the repo has component tests of this kind (see `phone-keys.test.tsx`).

**Interfaces:**
- Consumes: `Catalog.competitorOf`, change op `addCompetitors`.
- Produces: `Decisions.competitors: string[]` (zod `z.array(z.string().max(120)).max(500).default([])`);
  `FilePreview.newCompetitors: string[]` (ATL only; [] otherwise); `FilePreview.atlCategory: { name: string; ownBrands: string[] } | null`
  for the section's row (the known or decided category; null when undecided).
Behaviour per spec "Upload". The `addCompetitors` change is pushed last for the file so the category exists first; in
`applyChanges` pass it through to `applyCatalogChanges`. Decided names leave `newCompetitors`; the section then shows the
"will be added" line with Undo (clears that batch's competitor decisions). Warning "N new competitors found." only for
undecided names. Never sets `canPublish` false.
UI: Card-less section inside the dialog body, heading "New competitors, by TV category", one row per file: category name,
our brand(s) as `Badge variant="success"`, first 3 names as `Badge variant="outline"`, a "+N more" link-button that expands
the rest, and at the top right one `Button` "Add all N". Phone width: rows stack.

- [ ] Failing tests: preview lists non-own, non-known names; known spelling and skipped names excluded; new category lists
      all non-own; decision adds on publish and the names appear in getCatalog().competitors for that slug; decision with
      a name not in the file ignored; non-ATL files have [].
- [ ] Run → FAIL. Implement server, then UI. Run ingest + data-entry tests → PASS. tsc + lint clean.
- [ ] Commit `feat(atl): upload lists new competitors by TV category with Add all`.

### Task 4: Businesses & Brands, TV categories with competitors

**Files:**
- Modify: `src/app/(modules)/businesses/actions.ts` (4 admin-only actions)
- Modify: `src/app/(modules)/businesses/[slug]/page.tsx` (TV categories card, Skipped names card)
- Create: `src/app/(modules)/businesses/competitor-controls.tsx` (client: row menu, Rename dialog, Delete dialog, Restore)
- Create: `src/app/(modules)/businesses/tv-categories.tsx` (client: open/close rows, Show N more)
- Test: extend `src/app/(modules)/businesses/actions.test.ts`; phone keys if tables use `phone={{keys}}`

**Interfaces:**
- Consumes: Task 1 store functions, `getCatalog`.
- Produces actions (same style/return shape as the existing ones in actions.ts):
  `renameCompetitorAction`, `setCompetitorHiddenAction`, `deleteCompetitorAction`, `restoreCompetitorAction`; each
  revalidates the businesses pages and `/atl`.
UI per spec "Businesses & Brands". Toasts via sonner: Rename "Renamed." / "Merged into X."; Delete '"X" deleted.';
Restore '"X" restored.'. Editors and viewers see the lists without menus.

- [ ] Failing tests: each action refuses a non-admin; rename/merge/hide/delete/restore call through and revalidate.
- [ ] Run → FAIL. Implement. Run businesses tests → PASS. tsc + lint clean.
- [ ] Commit `feat(atl): TV categories with competitors on the business page`.

### Task 5: End to end

**Files:** Create `e2e/atl-competitors.spec.ts` (use `e2e/helpers.ts`; pattern from `e2e/phase2c-names.spec.ts` and
`e2e/phase2a-upload.spec.ts`; test admin; port 3100).
Flow: upload one ATL file with a new category (helper), see the New competitors section, Add all, publish; open the
business page, open the category, see competitors; rename one to another's name → merged; hide one; delete one → in
Skipped names; restore → back. Skips when `Asset/xlsx` is missing, like the others.

- [ ] Write the spec, run `npx playwright test e2e/atl-competitors.spec.ts` → PASS.
- [ ] Commit `test(atl): end-to-end competitors`.
