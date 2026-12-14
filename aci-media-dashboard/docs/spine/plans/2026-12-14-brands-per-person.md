# Per-person access, part 2: brands per person. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The admin can limit a person to some brands inside each of their businesses, and every page, total, filter list, download and manual save then shows or changes only those brands.

**Architecture:**
- The store keeps `staff.brands` (null = all brands; else `{ businessSlug: brandId[] }`), checked in `src/store/staff.ts` and backed by two database triggers.
- The access seam (`src/auth/access.ts`) puts the brand limit inside the `BusinessScope` the pages already get, for the set scope and for the one business a person picks.
- `src/lib/business-scope.ts` gains `brandInScope` and `rowInScope`. Every builder that filters rows carrying a brand calls `rowInScope` (business and brand from one value). The business-only `inScope` stays for whole datasets and lists, and a guard test lists every file allowed to import it.
- ATL applies the limit only to the "ours" set of a category (owner decision 2). Downloads call the same builders, so they follow with no code change.

**Tech Stack:** Next.js 16 (App Router, server actions, proxy), React 19, Drizzle SQLite (`@libsql/client`), zod, Vitest, Playwright, base-ui, lucide, Tailwind v4.

Spec: `docs/spine/specs/2026-12-14-brands-per-person-design.md` (part 1: `docs/spine/specs/2026-12-13-per-person-access-design.md`). Read both first.

All commands run from the app folder: `D:\ACI Dashboard Research\.claude\worktrees\brands-per-person\aci-media-dashboard` (branch `brands-per-person`).

## Global Constraints

- Never touch `D:/media-mind-data`. Unit tests use `createTestStore()` (an in-memory store) only. E2E uses the temp store and test admin that `playwright.config.ts` sets up on port 3100.
- Never `git add` `.spine/`, `src/.spine/`, `.claude/` or `.env.local`. Commit with explicit paths only, never `git add -A` or `git add .`.
- Every commit message ends with the trailer line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- This Next.js has breaking changes (`AGENTS.md`). This plan adds no new Next API: it changes existing pages, a server action file and builders only. Before using any Next API not already used in the file you edit, read the guide in `node_modules/next/dist/docs/`.
- No new routes, no proxy change, no new dependency.
- UI copy is plain and short, with no em dashes in visible text. The exact strings: "All brands", "Some brands", "Brands for {business}", "Under each business you tick, keep All brands or pick some.", "Pick at least one brand, or all brands.", "Pick all brands, or some.", "Unknown brand.", "Pick some businesses before you limit brands.", "You can only change rows for your own brands.", people list "All brands" / "1 brand" / "{n} brands" / "{n} brands + {m} whole business(es)", My Access heading "Brands" with lines "{business}: {brand}, {brand}" or "{business}: All brands".
- UI follows the project's own components and the 7.1 form's existing classes (`OPTION_ROW`, `TICK`, `HINT_TEXT`, `ERROR_TEXT` in `person-form.tsx`), lucide icons, `dark:` variants on every colour, labels above inputs. The Task 7 implementer loads the `design-taste-frontend` skill before writing UI.
- Hidden brands (6.4) are never offered as a new choice in the brand picker. A hidden brand the person already has stays listed, marked "(hidden)", and the server keeps it on save. The server refuses a hidden brand the person did not already have.
- A brand-limited person is always business-limited (`brands` non-null needs `businesses` non-null). Source Excel files stay refused to them.
- OOH sites: a site's brand is the first brand in its brand text that the list knows and whose business exists (the same brand that already gives the site its business). The site shows when that brand is in the person's list.
- ATL: in a business with a brand limit, a category shows only when its own brands include at least one of the person's brands; "ours" is the category's own brands that are the person's; every other line on air stays (market), and the category's other own brands get the "aci" tag like any other ACI brand.

**Security constraints (security-standard section 1, verbatim, the rules this plan's code touches):**
1. **No secrets in code.** API keys, tokens, passwords, signing secrets and connection strings live only in git-ignored env files and the host's secret store. Never in source, tests, docs, fixtures, client bundles or commit history.
3. **Every route is authenticated and authorised on the server.** Token verification, then (where the project sells products or plans) the subscription check, then the role check, then the handler. Admin routes check an audited admin list where one exists, or an explicit admin role. No route relies on the client hiding a button.
4. **Object-level access on every id.** Every id that arrives in a URL **or a request body** is checked against the caller's tenant and permissions before it is read, written or joined. A foreign-key match proves only that the row exists somewhere, not that the caller owns it. Lists are scoped on the server, never filtered on the client.
5. **One owner of identity.** Where identity is a separate service, only it creates users, sets roles or touches passwords, and products read identity and never write it. In a single app, identity writes live in one module. A role removal takes effect on the next request.
6. **Parameterised queries only.** No string-built SQL. Never interpolate a JS array or user value into a SQL template. Database roles follow least privilege, one role per product where the platform allows.
9. **Input is validated on the server, and the database enforces key invariants itself.** CHECK, NOT NULL, UNIQUE and FK constraints for rules that must never break, so a route that forgets is still refused. Uploads: size cap enforced while reading, content type detected from the bytes, never trusted from the client.
11. **Tests never touch production.** Every test refuses to run unless the database is the named development target. Tests create their own tenants or use fixed test tenants. They never discover "another org", because that can land on a real customer.
12. **No production action without the owner's explicit OK.** Queries, writes, migrations, deploys and pushes included. Read-only is not a licence.
13. **No claim without proof.** A security fix is reported as fixed only when a test demonstrates it.

Section 2 items per task:
- Task 1 (store, migration): database constraints back the business rule (triggers); every brand id from the body is checked against the catalog and the person's businesses; tests on the test store only.
- Tasks 2 to 6 (scope and builders): a cross-tenant test runs in both directions with a positive control, **mutation-proved** (break the guard on a backup copy outside the tree, see the test go red, copy the backup back; never `git checkout`).
- Task 6 (manual save action path) and Task 7 (7.1 server actions): every changed action stays behind its gate (`requireDataEntry()` / `requireAdmin()` first); every id in the body is checked (brand ids, business slugs, bill SL); refusals return a plain message, no stack trace or SQL text.

Mutation-proof recipe used below (bash):
```bash
BK="${TMPDIR:-/tmp}/mm-mutation"; mkdir -p "$BK"
cp <file> "$BK/backup"           # 1. back up
# 2. break the guard with the Edit tool as the step says
npx vitest run <test file>       # 3. must FAIL
cp "$BK/backup" <file>           # 4. restore from the backup copy
npx vitest run <test file>       # 5. must PASS again
```

---

## File structure (seams)

- `src/store/schema.ts` + `drizzle-store/0005_*.sql`: the `staff.brands` column and two triggers. Seam: the column type `Record<string, number[]> | null`.
- `src/store/staff.ts`: the only place that writes people. Seam: `type BrandAccess`, `StaffInput.brands?`, `Staff.brands`, the messages `UNKNOWN_BRAND`, `PICK_A_BRAND`, `BRANDS_NEED_BUSINESSES`; `createStaff` and `updateStaff` check the list.
- `src/lib/business-scope.ts`: the scope type and its checks. Seam: `type BrandLimit`, `BusinessScope` (with optional `brands`), `inScope` (business only), `hasBrandLimit`, `brandInScope`, `rowInScope`, `isOneBusiness`.
- `src/auth/access.ts`: who is asking. Seam: `Person` (staff `brands: BrandLimit | null`), `businessScopeFor`, `canGetSourceFiles`.
- `src/lib/ooh/business.ts`: Seam: `siteBrand(brandText, catalog)`, `siteBusiness` (unchanged result).
- Page builders (`src/lib/pages/{fy-spend,calendar,billing,ooh-bills,ooh,digital,influencer,atl,home}.ts`): each input's `brandOf` may return an `id`; each filters with `rowInScope`. Digital seam: `sourcesInView(sources, business, brandOf, files?)` drops other brands' rows.
- `src/server/manual-entry.ts`: Seam: `ownRow(catalog, scope, biz, b)`, `NOT_YOUR_BRAND`; `saveFy` and `changeBillboard` refuse other brands.
- `src/app/(modules)/data-entry/manual-data.ts`: opens only `ownRow` rows and the person's brands.
- `src/lib/brand-scope-guard.test.ts`: the list of files allowed to import the business-only `inScope`.
- 7.1 UI (`src/app/(modules)/settings/users/*`): Seam: `parseBrands(fd, businesses)`, `PersonField` gains `"brands"`, `BrandOption`, `brandOptions`, `PersonRow.brands`, `brandsText`.
- 7.3 (`src/lib/pages/settings.ts`, `src/app/(modules)/settings/access/*`): Seam: `roleView(person, catalog, brandCatalog?)` and `RoleView.brands?`.
- `e2e/per-person-brands.spec.ts`: the browser flow.

---

### Task 1: Store column, migration with triggers, staff validation, backup and restore

**Files:**
- Modify: `src/store/schema.ts` (staff table, after `businesses`)
- Create: `drizzle-store/0005_<generated>.sql`, `drizzle-store/meta/0005_snapshot.json`, `drizzle-store/meta/_journal.json` (via `npm run db:store:generate`, then hand-append the triggers to the SQL file)
- Modify: `src/store/staff.ts`
- Test: `src/store/staff.test.ts`, `src/store/backup.test.ts`

**Interfaces:**
- Consumes: `createBusiness`, `createBrand`, `setBrandHidden` from `src/store/catalog.ts`; `brand` table from `schema.ts`.
- Produces:
```ts
// src/store/staff.ts
export type BrandAccess = Record<string, number[]> | null;
export type Staff = { id: string; name: string; role: StaffRole; active: boolean; mustChange: boolean; sections: SectionKey[];
  businesses: string[] | null; brands: BrandAccess; createdAt: Date; updatedAt: Date };
export type StaffInput = { name: string; role: StaffRole; sections: SectionKey[]; businesses: string[] | null; brands?: BrandAccess };
export const UNKNOWN_BRAND = "Unknown brand.";
export const PICK_A_BRAND = "Pick at least one brand, or all brands.";
export const BRANDS_NEED_BUSINESSES = "Pick some businesses before you limit brands.";
// createStaff / updateStaff / getStaff / listStaff keep their signatures and now read and write `brands`.
```

- [ ] **Step 1: Write the failing store tests**

In `src/store/staff.test.ts`, add `import { eq } from "drizzle-orm";` at the top, change the catalog import to `import { createBrand, createBusiness, setBrandHidden } from "./catalog";`, add `BRANDS_NEED_BUSINESSES, PICK_A_BRAND, UNKNOWN_BRAND,` to the `./staff` import list, and append:

```ts
describe("brands per person", () => {
  async function storeWithBrands() {
    const store = await createTestStore();
    const { slug: toiletries } = await createBusiness(store, "Toiletries");
    const { slug: hygiene } = await createBusiness(store, "Hygiene");
    const savlon = (await createBrand(store, toiletries, "Savlon")).id;
    const lux = (await createBrand(store, toiletries, "Lux")).id;
    const angel = (await createBrand(store, hygiene, "Angel")).id;
    return { store, toiletries, hygiene, savlon, lux, angel };
  }
  const input = (businesses: string[] | null, brands: unknown) =>
    ({ ...base, id: "ACI-1", password: PW, businesses, brands: brands as Record<string, number[]> | null });

  it("saves a brand list per business, sorted and without repeats, and reads it back", async () => {
    const s = await storeWithBrands();
    const p = await createStaff(s.store, input([s.toiletries, s.hygiene], { [s.toiletries]: [s.lux, s.savlon, s.lux] }), ADMIN);
    expect(p.brands).toEqual({ [s.toiletries]: [s.savlon, s.lux].sort((a, b) => a - b) });
    expect((await getStaff(s.store, "ACI-1"))!.brands).toEqual(p.brands);
    expect((await listStaff(s.store))[0].brands).toEqual(p.brands);
  });

  it("all brands is null: no list, an empty object, or a person made before brands", async () => {
    const s = await storeWithBrands();
    expect((await createStaff(s.store, input([s.toiletries], null), ADMIN)).brands).toBeNull();
    expect((await createStaff(s.store, { ...input([s.toiletries], {}), id: "ACI-2" }, ADMIN)).brands).toBeNull();
    expect((await createStaff(s.store, { ...base, id: "ACI-3", password: PW }, ADMIN)).brands).toBeNull();
  });

  it("refuses a bad brand list and saves nobody", async () => {
    const s = await storeWithBrands();
    const bad: Array<[string[] | null, unknown, string]> = [
      [[s.toiletries], { [s.toiletries]: [s.angel] }, UNKNOWN_BRAND], // a brand of another business
      [[s.toiletries], { [s.toiletries]: [99999] }, UNKNOWN_BRAND], // no such brand
      [[s.toiletries], { [s.toiletries]: [1.5] }, UNKNOWN_BRAND],
      [[s.toiletries], { [s.toiletries]: [0] }, UNKNOWN_BRAND],
      [[s.toiletries], { [s.toiletries]: ["1"] }, UNKNOWN_BRAND],
      [[s.toiletries], [s.savlon], UNKNOWN_BRAND], // an array, not an object
      [[s.toiletries], { [s.toiletries]: [] }, PICK_A_BRAND],
      [[s.toiletries], { [s.hygiene]: [s.angel] }, BRANDS_NEED_BUSINESSES], // a business not on their list
      [null, { [s.toiletries]: [s.savlon] }, BRANDS_NEED_BUSINESSES], // all businesses
    ];
    for (const [businesses, brands, msg] of bad) {
      await expectValidation(createStaff(s.store, input(businesses, brands), ADMIN), new RegExp(msg.replace(".", "\\.")));
    }
    expect(await listStaff(s.store)).toEqual([]);
  });

  it("updateStaff changes, clears and checks the list in both directions", async () => {
    const s = await storeWithBrands();
    await createStaff(s.store, input([s.toiletries, s.hygiene], { [s.toiletries]: [s.savlon] }), ADMIN);
    const a = await updateStaff(s.store, "ACI-1", { ...base, businesses: [s.toiletries, s.hygiene], brands: { [s.hygiene]: [s.angel] } });
    expect(a.brands).toEqual({ [s.hygiene]: [s.angel] });
    await expectValidation(updateStaff(s.store, "ACI-1", { ...base, businesses: [s.hygiene], brands: { [s.hygiene]: [s.savlon] } }), /Unknown brand\./);
    expect((await getStaff(s.store, "ACI-1"))!.brands).toEqual({ [s.hygiene]: [s.angel] });
    expect((await updateStaff(s.store, "ACI-1", { ...base, businesses: [s.hygiene], brands: null })).brands).toBeNull();
  });

  it("refuses a hidden brand as a new choice, and keeps one the person already had", async () => {
    const s = await storeWithBrands();
    await createStaff(s.store, input([s.toiletries], { [s.toiletries]: [s.savlon] }), ADMIN);
    await setBrandHidden(s.store, s.savlon, true);
    await setBrandHidden(s.store, s.lux, true);
    // Already theirs: saving the form again keeps it.
    expect((await updateStaff(s.store, "ACI-1", { ...base, businesses: [s.toiletries], brands: { [s.toiletries]: [s.savlon] } })).brands)
      .toEqual({ [s.toiletries]: [s.savlon] });
    // New for them: refused, on update and on create.
    await expectValidation(updateStaff(s.store, "ACI-1", { ...base, businesses: [s.toiletries], brands: { [s.toiletries]: [s.savlon, s.lux] } }), /Unknown brand\./);
    await expectValidation(createStaff(s.store, { ...input([s.toiletries], { [s.toiletries]: [s.savlon] }), id: "ACI-2" }, ADMIN), /Unknown brand\./);
  });

  it("the database refuses brands without businesses, or brands that are not an object", async () => {
    const store = await createTestStore();
    const row = { name: "X", passwordHash: "h", role: "viewer" as const, sections: [] };
    await expect(store.insert(staffTable).values({ ...row, id: "B1", businesses: null, brands: { x: [1] } })).rejects.toThrow();
    await expect(store.insert(staffTable).values({ ...row, id: "B2", businesses: ["x"], brands: [1] as never })).rejects.toThrow();
    // Positive control: a list under a business limit goes in.
    await store.insert(staffTable).values({ ...row, id: "B3", businesses: ["x"], brands: { x: [1] } });
    await expect(store.update(staffTable).set({ businesses: null }).where(eq(staffTable.id, "B3"))).rejects.toThrow();
    await store.insert(staffTable).values({ ...row, id: "B4", businesses: null, brands: null });
  });
});
```

In `src/store/backup.test.ts`, add `import { createBrand, createBusiness } from "./catalog";` and `import { createStaff, getStaff } from "./staff";` at the top, then add inside `describe("restoreBackupFile", ...)`, after the test "clears every session and sign-in lock, so everyone signs in again":

```ts
  it("carries each person's brand list across a backup and restore", async () => {
    const dataDir = await liveDirWithFile();
    const source = await createTestStore();
    const { slug } = await createBusiness(source, "Salt");
    const { id } = await createBrand(source, slug, "Pure Salt");
    await createStaff(source, { id: "ACI-7", name: "Rahim", password: "first-password-123", role: "viewer", sections: ["spend"], businesses: [slug], brands: { [slug]: [id] } }, "admin");
    await restoreBackupFile(dataDir, await backupCopy(source));
    const restored = await openStore(toFileUrl(path.join(dataDir, STORE_FILE)));
    try {
      expect((await getStaff(restored, "ACI-7"))?.brands).toEqual({ [slug]: [id] });
      expect((await restored.$client.execute("SELECT count(*) AS n FROM admin_session")).rows[0].n).toBe(0);
    } finally {
      restored.$client.close();
    }
  });

  it("a backup made before brand lists restores, and opening it adds the column (all brands for everyone)", async () => {
    const dataDir = await liveDirWithFile();
    const source = await createTestStore();
    await createStaff(source, { id: "ACI-8", name: "Karim", password: "first-password-123", role: "viewer", sections: ["spend"], businesses: null }, "admin");
    const file = await backupCopy(source);
    // Undo migration 0005 in the copy, as a part 1 backup is.
    const c = createClient({ url: toFileUrl(file) });
    await c.execute("DROP TRIGGER staff_brands_valid_insert");
    await c.execute("DROP TRIGGER staff_brands_valid_update");
    await c.execute("ALTER TABLE staff DROP COLUMN brands");
    await c.execute("DELETE FROM __drizzle_migrations WHERE created_at = (SELECT max(created_at) FROM __drizzle_migrations)");
    c.close();
    await restoreBackupFile(dataDir, file);
    const restored = await openStore(toFileUrl(path.join(dataDir, STORE_FILE)));
    try {
      expect((await getStaff(restored, "ACI-8"))?.brands).toBeNull();
    } finally {
      restored.$client.close();
    }
  });
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/store/staff.test.ts src/store/backup.test.ts`
Expected: FAIL (TypeScript/compile errors on `brands`, missing exports `UNKNOWN_BRAND`, and the trigger names).

- [ ] **Step 3: Add the column and generate the migration**

In `src/store/schema.ts`, inside the `staff` table, after the `businesses` column:

```ts
    /** null = all brands. Else, per business slug, the brand ids the person sees; a business missing here has all its
     *  brands. Needs `businesses` (the triggers in 0005 refuse it otherwise). */
    brands: text("brands", { mode: "json" }).$type<Record<string, number[]> | null>(),
```

Run: `npm run db:store:generate`
Expected: one new file `drizzle-store/0005_<two words>.sql` holding exactly `ALTER TABLE \`staff\` ADD \`brands\` text;`, plus `drizzle-store/meta/0005_snapshot.json` and one new entry in `drizzle-store/meta/_journal.json`. If it holds anything else (a table rebuild, a drop), stop and report.

Append to that `0005_*.sql` file (keep the generated line first; do not run generate again afterwards):

```sql
--> statement-breakpoint
CREATE TRIGGER `staff_brands_valid_insert` BEFORE INSERT ON `staff`
WHEN NEW.`brands` IS NOT NULL AND NEW.`brands` <> 'null'
  AND (NEW.`businesses` IS NULL OR NEW.`businesses` = 'null'
       OR CASE WHEN json_valid(NEW.`brands`) THEN json_type(NEW.`brands`) <> 'object' ELSE 1 END)
BEGIN SELECT RAISE(ABORT, 'A brand limit needs a business limit and a brand list per business.'); END;
--> statement-breakpoint
CREATE TRIGGER `staff_brands_valid_update` BEFORE UPDATE OF `brands`, `businesses` ON `staff`
WHEN NEW.`brands` IS NOT NULL AND NEW.`brands` <> 'null'
  AND (NEW.`businesses` IS NULL OR NEW.`businesses` = 'null'
       OR CASE WHEN json_valid(NEW.`brands`) THEN json_type(NEW.`brands`) <> 'object' ELSE 1 END)
BEGIN SELECT RAISE(ABORT, 'A brand limit needs a business limit and a brand list per business.'); END;
```

- [ ] **Step 4: Check the brand list in the staff store**

In `src/store/staff.ts`:

Change the imports: `import { adminSession, brand, business, setting, staff } from "./schema";`

Replace the `Staff` and `StaffInput` types with:

```ts
/** null = all brands; else per business slug the brand ids the person sees (a business missing here: all its brands). */
export type BrandAccess = Record<string, number[]> | null;
/** A person, never with the password hash. */
export type Staff = {
  id: string;
  name: string;
  role: StaffRole;
  active: boolean;
  mustChange: boolean;
  sections: SectionKey[];
  businesses: string[] | null;
  brands: BrandAccess;
  createdAt: Date;
  updatedAt: Date;
};
/** `brands` left out = all brands. */
export type StaffInput = { name: string; role: StaffRole; sections: SectionKey[]; businesses: string[] | null; brands?: BrandAccess };

export const UNKNOWN_BRAND = "Unknown brand.";
export const PICK_A_BRAND = "Pick at least one brand, or all brands.";
export const BRANDS_NEED_BUSINESSES = "Pick some businesses before you limit brands.";
/** Most brand ids one person can be given, over all their businesses. */
const MAX_BRAND_IDS = 2000;
```

Add `brands: true,` to `PUBLIC_COLUMNS` (after `businesses: true,`) and `brands: staff.brands,` to `PUBLIC_ROW` (after `businesses: staff.businesses,`).

Add this function above `cleanInput`:

```ts
/**
 * Checks a brand list against the person's businesses and the catalog: each key is one of their businesses, each list
 * has at least one id, every id is a brand of that business. A hidden brand is kept only when the person already had it
 * under that business (`before`); as a new choice it is refused. An empty object is all brands (null).
 */
async function cleanBrands(store: Store, businesses: string[] | null, raw: unknown, before: BrandAccess): Promise<BrandAccess> {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) throw new ValidationError(UNKNOWN_BRAND);
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length === 0) return null;
  if (businesses === null) throw new ValidationError(BRANDS_NEED_BUSINESSES);
  const wanted: [string, number[]][] = [];
  for (const [slug, ids] of entries) {
    if (!businesses.includes(slug)) throw new ValidationError(BRANDS_NEED_BUSINESSES);
    if (!Array.isArray(ids) || ids.length === 0) throw new ValidationError(PICK_A_BRAND);
    if (ids.some((id) => typeof id !== "number" || !Number.isSafeInteger(id) || id < 1)) throw new ValidationError(UNKNOWN_BRAND);
    wanted.push([slug, [...new Set(ids as number[])].sort((a, b) => a - b)]);
  }
  const all = [...new Set(wanted.flatMap(([, ids]) => ids))];
  if (all.length > MAX_BRAND_IDS) throw new ValidationError(UNKNOWN_BRAND);
  const rows = await store.select({ id: brand.id, businessSlug: brand.businessSlug, hidden: brand.hidden }).from(brand).where(inArray(brand.id, all));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const had = (slug: string, id: number) => !!before && Object.hasOwn(before, slug) && before[slug].includes(id);
  for (const [slug, ids] of wanted) {
    for (const id of ids) {
      const b = byId.get(id);
      if (!b || b.businessSlug !== slug) throw new ValidationError(UNKNOWN_BRAND);
      if (b.hidden && !had(slug, id)) throw new ValidationError(UNKNOWN_BRAND);
    }
  }
  return Object.fromEntries(wanted);
}
```

Change `cleanInput` to take the person's saved list and return the brands:

```ts
/** Checks name, role, sections, businesses and brands; returns the cleaned values. `before`: the person's saved brand list. */
async function cleanInput(store: Store, input: StaffInput, before: BrandAccess): Promise<Required<StaffInput>> {
```
and replace its last line `return { name, role: input.role, sections, businesses };` with:

```ts
  const brands = await cleanBrands(store, businesses, input.brands, before);
  return { name, role: input.role, sections, businesses, brands };
```

In `createStaff`, change `const clean = await cleanInput(store, input);` to `const clean = await cleanInput(store, input, null);`.

In `updateStaff`, replace `const clean = await cleanInput(store, input);` with:

```ts
  const before = await getStaff(store, norm);
  const clean = await cleanInput(store, input, before?.brands ?? null);
```

- [ ] **Step 5: Run the tests to see them pass**

Run: `npx vitest run src/store/staff.test.ts src/store/backup.test.ts`
Expected: PASS (all old and new tests).

- [ ] **Step 6: Mutation proof (server check and database check)**

1. Back up `src/store/staff.ts`; in `cleanBrands` delete the line `if (!b || b.businessSlug !== slug) throw new ValidationError(UNKNOWN_BRAND);`; run `npx vitest run src/store/staff.test.ts` (must FAIL: "refuses a bad brand list"); restore from the backup; run again (PASS).
2. Back up the `0005_*.sql` file; delete both `CREATE TRIGGER` statements and their breakpoints; run `npx vitest run src/store/staff.test.ts` (must FAIL: "the database refuses brands without businesses"); restore; run again (PASS).
Say both in the task report.

- [ ] **Step 7: Types, lint, wider store tests**

Run: `npx tsc --noEmit`
Expected: no errors in `src/store`. Errors elsewhere about `brands` are not expected in this task (the field is optional on input and new on output).
Run: `npx eslint src/store/staff.ts src/store/schema.ts src/store/staff.test.ts src/store/backup.test.ts`
Run: `npx vitest run src/store "src/app/(modules)/settings/users"`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/store/schema.ts src/store/staff.ts src/store/staff.test.ts src/store/backup.test.ts drizzle-store/0005_*.sql drizzle-store/meta/0005_snapshot.json drizzle-store/meta/_journal.json
git commit -m "feat(access): staff brand lists per business, checked in the store and by triggers" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The scope carries the brand limit

**Files:**
- Modify: `src/lib/business-scope.ts`
- Modify: `src/auth/access.ts`
- Test: `src/lib/business-scope.test.ts`, `src/auth/access.test.ts`
- Modify (fixtures gain `brands: null`): `src/app/(modules)/data-entry/rights.test.ts:6`, `src/app/(modules)/settings/access/my-access.test.tsx:30`, `src/components/shell/admin-status.test.ts:37`, `src/components/shell/menu-sources.test.ts:14`, `src/lib/pages/settings.test.ts:174` and `:193`, `src/proxy.test.ts:22`

**Interfaces:**
- Consumes: `Staff.brands: BrandAccess` (Task 1).
- Produces:
```ts
// src/lib/business-scope.ts
export type BrandLimit = Readonly<Record<string, readonly number[]>>;
export type BusinessScope =
  | { slug: string; name: string; brands?: BrandLimit }
  | { slugs: readonly string[]; name: string; brands?: BrandLimit }
  | null;
export function inScope(scope: BusinessScope, slug: string | null | undefined): boolean;            // unchanged, business only
export function hasBrandLimit(scope: BusinessScope, businessSlug: string | null | undefined): boolean;
export function brandInScope(scope: BusinessScope, businessSlug: string | null | undefined, brandId: number | null | undefined): boolean;
export function rowInScope(scope: BusinessScope, businessSlug: string | null | undefined, brandId: number | null | undefined): boolean;
export function isOneBusiness(scope: BusinessScope): scope is Extract<NonNullable<BusinessScope>, { slug: string }>;
// src/auth/access.ts
export type Person = ... | { kind: "staff"; id: string; name: string; role: StaffRole; sections: SectionKey[];
  businesses: string[] | null; brands: BrandLimit | null; mustChange: boolean };
export function businessScopeFor(p: Person, choice: { slug: string; name: string } | null): BusinessScope; // carries brands
```

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/business-scope.test.ts` (change its import to `import { brandInScope, hasBrandLimit, inScope, isOneBusiness, rowInScope, scopeText, YOUR_BUSINESSES, type BusinessScope } from "./business-scope";`):

```ts
describe("brand limits", () => {
  // Toiletries limited to brands 1 and 2; Hygiene with all its brands.
  const SET: BusinessScope = { slugs: ["toiletries", "hygiene"], name: YOUR_BUSINESSES, brands: { toiletries: [1, 2] } };

  it("a business with a list shows only its brands; an unknown brand (no id) is hidden", () => {
    expect(brandInScope(SET, "toiletries", 1)).toBe(true);
    expect(brandInScope(SET, "toiletries", 3)).toBe(false);
    expect(brandInScope(SET, "toiletries", null)).toBe(false);
    expect(brandInScope(SET, "toiletries", undefined)).toBe(false);
  });
  it("a business without a list, and a scope without limits, show every brand", () => {
    expect(brandInScope(SET, "hygiene", 9)).toBe(true);
    expect(brandInScope(SET, "hygiene", null)).toBe(true);
    expect(brandInScope(null, "toiletries", null)).toBe(true);
    expect(brandInScope({ slug: "toiletries", name: "Toiletries" }, "toiletries", 3)).toBe(true);
  });
  it("only a business's own key is a limit, never an inherited one", () => {
    expect(hasBrandLimit(SET, "toiletries")).toBe(true);
    expect(hasBrandLimit(SET, "hygiene")).toBe(false);
    expect(hasBrandLimit(SET, "__proto__")).toBe(false);
    expect(hasBrandLimit(SET, "constructor")).toBe(false);
    expect(hasBrandLimit(SET, null)).toBe(false);
    expect(brandInScope({ ...SET, brands: {} }, "constructor", 1)).toBe(true);
  });
  it("rowInScope needs both: the business in the scope and the brand in its list", () => {
    expect(rowInScope(SET, "toiletries", 2)).toBe(true);
    expect(rowInScope(SET, "toiletries", 3)).toBe(false);
    expect(rowInScope(SET, "foods", 1)).toBe(false);
    expect(rowInScope(SET, null, 1)).toBe(false);
    expect(rowInScope(SET, "hygiene", null)).toBe(true);
    expect(rowInScope(null, null, null)).toBe(true);
  });
  it("the one-business scope keeps the limit", () => {
    const one: BusinessScope = { slug: "toiletries", name: "Toiletries", brands: { toiletries: [1] } };
    expect(isOneBusiness(one)).toBe(true);
    expect(rowInScope(one, "toiletries", 1)).toBe(true);
    expect(rowInScope(one, "toiletries", 2)).toBe(false);
    expect(scopeText(one)).toBe("Toiletries");
  });
});
```

In `src/auth/access.test.ts`: add `brands: null,` to the `person` factory (after `businesses: null,`), add `brands: null,` to the `personFromToken` expectation at line ~297 (after `businesses: ["acme"],`), then append:

```ts
describe("brand limits", () => {
  const acme = { slug: "acme", name: "Acme" };

  it("the scope carries a person's brand limit, for their set and for one business they pick", () => {
    const p = person({ businesses: ["acme", "beta"], brands: { acme: [1, 2] } });
    expect(businessScopeFor(p, null)).toEqual({ slugs: ["acme", "beta"], name: YOUR_BUSINESSES, brands: { acme: [1, 2] } });
    expect(businessScopeFor(p, acme)).toEqual({ ...acme, brands: { acme: [1, 2] } });
    expect(businessScopeFor(p, { slug: "other", name: "Other" })).toEqual({ slugs: ["acme", "beta"], name: YOUR_BUSINESSES, brands: { acme: [1, 2] } });
  });

  it("no limit, or an empty one, adds nothing (positive control)", () => {
    expect(businessScopeFor(person({ businesses: ["acme"], brands: null }), acme)).toEqual(acme);
    expect(businessScopeFor(person({ businesses: ["acme"], brands: {} }), acme)).toEqual(acme);
  });

  it("source files stay refused to a brand-limited person", () => {
    expect(canGetSourceFiles(person({ businesses: ["acme"], brands: { acme: [1] } }))).toBe(false);
  });

  it("a staff session carries the saved brand list", async () => {
    const store = await createTestStore();
    await store.insert(staff).values({ ...row, brands: { acme: [7] } });
    const { token } = await createSession(store, t0, "ACI-1");
    expect(await personFromToken(store, token, t0)).toMatchObject({ kind: "staff", businesses: ["acme"], brands: { acme: [7] } });
  });
});
```
(`row`, `t0`, `staff`, `createTestStore`, `createSession` are already defined or imported in `access.test.ts` for the `personFromToken` tests; if `row` and `t0` are declared inside that `describe`, move them to file level unchanged.)

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/lib/business-scope.test.ts src/auth/access.test.ts`
Expected: FAIL (`brandInScope` is not exported; `brands` is not on `Person`).

- [ ] **Step 3: Implement the scope checks**

Replace the top of `src/lib/business-scope.ts` (the comment, the `BusinessScope` type and `inScope`) with:

```ts
/** Per business slug, the brand ids a person may see. A business missing here has all its brands. */
export type BrandLimit = Readonly<Record<string, readonly number[]>>;

// Which businesses' rows a page or a download shows: one business, a set of businesses (a person limited to some),
// or all (null). A row whose business is unknown shows only under "all". `brands`: a person's brand limit, carried by
// the one-business scope and the set scope alike (never by null: a brand limit needs a business limit).
export type BusinessScope =
  | { slug: string; name: string; brands?: BrandLimit }
  | { slugs: readonly string[]; name: string; brands?: BrandLimit }
  | null;

/** Business only: for whole datasets and lists (an ATL category, a Digital file, a list of businesses). A row that
 *  carries a brand uses rowInScope. brand-scope-guard.test.ts lists every file allowed to import this. */
export function inScope(scope: BusinessScope, slug: string | null | undefined): boolean {
  if (scope === null) return true;
  if ("slug" in scope) return slug === scope.slug;
  return !!slug && scope.slugs.includes(slug);
}

/** The brand ids a business is limited to under this scope; null when it has all its brands. */
function brandLimitOf(scope: BusinessScope, businessSlug: string | null | undefined): readonly number[] | null {
  if (scope === null || !scope.brands || !businessSlug || !Object.hasOwn(scope.brands, businessSlug)) return null;
  return scope.brands[businessSlug];
}

/** True when this business has a brand list under the scope. */
export function hasBrandLimit(scope: BusinessScope, businessSlug: string | null | undefined): boolean {
  return brandLimitOf(scope, businessSlug) !== null;
}

/** True when the business has no brand list under the scope, or the brand is on it. An unknown brand (no id) under a
 *  list is hidden. */
export function brandInScope(scope: BusinessScope, businessSlug: string | null | undefined, brandId: number | null | undefined): boolean {
  const ids = brandLimitOf(scope, businessSlug);
  return ids === null || (typeof brandId === "number" && ids.includes(brandId));
}

/** A row with a business and a brand: its business is in the scope and, where that business has a brand list, its
 *  brand is on it. Every builder filters its brand rows with this. */
export function rowInScope(scope: BusinessScope, businessSlug: string | null | undefined, brandId: number | null | undefined): boolean {
  return inScope(scope, businessSlug) && brandInScope(scope, businessSlug, brandId);
}
```

Change `isOneBusiness` to:

```ts
export function isOneBusiness(scope: BusinessScope): scope is Extract<NonNullable<BusinessScope>, { slug: string }> {
  return scope !== null && "slug" in scope;
}
```

- [ ] **Step 4: Put the limit on the person and in the scope**

In `src/auth/access.ts`:

Change the import to `import { YOUR_BUSINESSES, type BrandLimit, type BusinessScope } from "@/lib/business-scope";`

In the `Person` type, change the staff variant to:
```ts
  | { kind: "staff"; id: string; name: string; role: StaffRole; sections: SectionKey[]; businesses: string[] | null; brands: BrandLimit | null; mustChange: boolean };
```

In `personFromToken`, change the return line to:
```ts
  // A brand limit needs a business limit; the store refuses anything else, and this never reads one without the other.
  return { kind: "staff", id: s.id, name: s.name, role: s.role, sections: s.sections, businesses: s.businesses, brands: s.businesses === null ? null : s.brands, mustChange: s.mustChange };
```

Replace `canGetSourceFiles` and `businessScopeFor` with:

```ts
/** The original Excel files. Never for a person limited to some businesses (a brand limit always comes with one).
 *  Visitors only reach this when sign-in is not required. */
export function canGetSourceFiles(p: Person): boolean {
  if (p.kind !== "staff") return true;
  return p.businesses === null && p.brands === null && !p.mustChange;
}

/** The businesses a page shows: the chosen one if it is allowed, else all of the person's own. A brand limit goes with
 *  both, so a person who picks one of their businesses still sees only their brands in it. */
export function businessScopeFor(p: Person, choice: { slug: string; name: string } | null): BusinessScope {
  if (p.kind !== "staff" || p.businesses === null) return choice;
  const limit = p.brands && Object.keys(p.brands).length > 0 ? { brands: p.brands } : {};
  if (choice && p.businesses.includes(choice.slug)) return { slug: choice.slug, name: choice.name, ...limit };
  return { slugs: p.businesses, name: YOUR_BUSINESSES, ...limit };
}
```

- [ ] **Step 5: Add `brands: null` to the staff fixtures**

Each of these object literals gains `brands: null,` right after its `businesses` property:
- `src/app/(modules)/data-entry/rights.test.ts:6`
- `src/app/(modules)/settings/access/my-access.test.tsx:30`
- `src/components/shell/admin-status.test.ts:37`
- `src/components/shell/menu-sources.test.ts:14`
- `src/lib/pages/settings.test.ts:174` and `:193`
- `src/proxy.test.ts:22`

Run: `npx tsc --noEmit`
Expected: no errors. If tsc names another staff `Person` literal, give it `brands: null` too.

- [ ] **Step 6: Run the tests to see them pass**

Run: `npx vitest run src/lib/business-scope.test.ts src/auth src/proxy.test.ts src/components/shell src/lib/pages/settings.test.ts "src/app/(modules)/data-entry/rights.test.ts" "src/app/(modules)/settings/access"`
Expected: PASS.

- [ ] **Step 7: Mutation proof**

1. Back up `src/auth/access.ts`; in `businessScopeFor` change `const limit = ...` to `const limit = {};`; run `npx vitest run src/auth/access.test.ts` (must FAIL: "the scope carries a person's brand limit"); restore; PASS.
2. Back up `src/lib/business-scope.ts`; make `rowInScope` return `inScope(scope, businessSlug)`; run `npx vitest run src/lib/business-scope.test.ts` (must FAIL); restore; PASS.

- [ ] **Step 8: Lint and commit**

Run: `npx eslint src/lib/business-scope.ts src/auth/access.ts src/lib/business-scope.test.ts src/auth/access.test.ts`

```bash
git add src/lib/business-scope.ts src/lib/business-scope.test.ts src/auth/access.ts src/auth/access.test.ts "src/app/(modules)/data-entry/rights.test.ts" "src/app/(modules)/settings/access/my-access.test.tsx" src/components/shell/admin-status.test.ts src/components/shell/menu-sources.test.ts src/lib/pages/settings.test.ts src/proxy.test.ts
git commit -m "feat(access): the business scope carries a person's brand limit" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: FY Media Spend, Calendar, Home spend, Billing and OOH bills show only their brands

**Files:**
- Modify: `src/lib/pages/fy-spend.ts`, `src/lib/pages/calendar.ts`, `src/lib/pages/billing.ts`, `src/lib/pages/ooh-bills.ts`
- Test (create): `src/lib/pages/brand-limit-spend.test.ts`

**Interfaces:**
- Consumes: `rowInScope`, `BusinessScope` with `brands` (Task 2).
- Produces:
```ts
// fy-spend.ts
export type FySpendInput = { ...; brandOf: (name: string) => { id?: number; name: string } | null; ... };
// calendar.ts
export type CalendarInput = { ...; brandOf: (name: string) => { id?: number; name: string; businessSlug?: string } | null; ... };
// billing.ts (also used by ooh-bills.ts)
export type BrandOf = (name: string) => { id?: number; name: string } | null;
```
The pages and download builders already pass `catalog.brandOf` (a `CatalogBrand` with `id`), so no caller changes.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/pages/brand-limit-spend.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { YOUR_BUSINESSES, type BusinessScope } from "@/lib/business-scope";
import type { BillboardRow } from "@/lib/ingest/readers/billboard";
import type { BillingData } from "@/lib/ingest/readers/billing";
import type { CalendarData, CalendarRow } from "@/lib/ingest/readers/calendar";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { FY_MEDIA } from "@/lib/manual/rules";
import { BL, RAW, billingOverview, billingSheet, vendorStatement } from "./billing";
import { calendarView } from "./calendar";
import { fySpendView } from "./fy-spend";
import { homeView } from "./home";
import { oohBills } from "./ooh-bills";

// One person: Toiletries limited to Savlon (id 1); Hygiene with all its brands. Lux (2) is the other Toiletries brand;
// Angel (3) is Hygiene's; "Ghost" is on no list.
const BIZ = [{ slug: "toiletries", name: "Toiletries" }, { slug: "hygiene", name: "Hygiene" }];
const BRANDS = [{ id: 1, name: "Savlon", businessSlug: "toiletries" }, { id: 2, name: "Lux", businessSlug: "toiletries" }, { id: 3, name: "Angel", businessSlug: "hygiene" }];
const businessOf = (n: string) => BIZ.find((b) => b.name.toLowerCase() === n.trim().toLowerCase()) ?? null;
const brandOf = (n: string) => BRANDS.find((b) => b.name.toLowerCase() === n.trim().toLowerCase()) ?? null;
const SAVLON_ONLY: BusinessScope = { slugs: ["toiletries", "hygiene"], name: YOUR_BUSINESSES, brands: { toiletries: [1] } };
/** The same person with Toiletries picked in the Business filter. */
const SAVLON_ONE: BusinessScope = { slug: "toiletries", name: "Toiletries", brands: { toiletries: [1] } };
/** The positive control: the same businesses, no brand limit. */
const BOTH: BusinessScope = { slugs: ["toiletries", "hygiene"], name: YOUR_BUSINESSES };

const z = (...v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
const FY: FyRow[] = [
  { biz: "Toiletries", b: "Savlon", med: "TV", m: z(1, 2), py: 10 },
  { biz: "Toiletries", b: "Lux", med: "TV", m: z(4), py: 5 },
  { biz: "Toiletries", b: "Ghost", med: "Print", m: z(8), py: 0 },
  { biz: "Hygiene", b: "Angel", med: "OOH", m: z(0, 1), py: 2 },
];
const fy = (business: BusinessScope) => fySpendView({ rows: FY, fyStart: 2026, businessOf, brandOf, business, media: "All" });

describe("3.2 FY Media Spend with a brand limit", () => {
  it("shows only their brands in a limited business and every brand in the other; totals add only those", () => {
    const v = fy(SAVLON_ONLY);
    expect(v.groups.map((g) => [g.name, g.lines.map((l) => l.name)])).toEqual([["Toiletries", ["Savlon"]], ["Hygiene", ["Angel"]]]);
    expect(v.groups[0].total.fytd).toBe(3);
    expect(v.grandTotal.fytd).toBe(4);
    expect(v.cards.find((c) => c.medium === "TV")!.fytd).toBe(3);
    expect(v.cards.find((c) => c.medium === "Print")!.fytd).toBe(0);
  });
  it("keeps the limit when they pick their one business", () => {
    const v = fy(SAVLON_ONE);
    expect(v.groups.map((g) => g.lines.map((l) => l.name))).toEqual([["Savlon"]]);
    expect(v.grandTotal.fytd).toBe(3);
  });
  it("positive control: without a limit Lux and the unknown brand show", () => {
    expect(fy(BOTH).groups[0].lines.map((l) => l.name)).toEqual(["Ghost", "Lux", "Savlon"]);
  });
});

describe("1 Home spend with a brand limit", () => {
  it("adds only their brands and lists only their brand rows", () => {
    const h = homeView({ fy: { rows: FY, fyStart: 2026 }, atl: [], digital: [], catalog: { businesses: BIZ, atl: [], businessOf, brandOf }, business: SAVLON_ONLY, rate: 120 });
    expect(h.fy!.spendToDate).toBe(4);
    expect(h.fy!.brands.map((b) => b.brand)).toEqual(["Savlon", "Angel"]);
  });
});

const crow = (biz: string, b: string, ...v: number[]): CalendarRow => ({ biz, b, v, t: v.reduce((a, x) => a + x, 0) });
const CAL: CalendarData = {
  months: [{
    m: "2026-07", label: "Jul'26",
    rows: [crow("Toiletries", "Savlon", 1, 0, 0, 0), crow("Toiletries", "Lux", 5, 0, 0, 0), crow("Hygiene", "Angel", 0, 0, 0, 2)],
    notes: { tvCount: "Savlon: 3 ; Lux: 7 ; Angel: 2" },
  }],
};
const cal = (business: BusinessScope) => calendarView({
  data: CAL, fyStart: 2026, today: "2026-07", businessOf, brandOf, business,
  params: { view: "gantt", media: [...FY_MEDIA], inactive: false, sheet: null },
});

describe("3.1 Activity Calendar with a brand limit", () => {
  it("shows only their brands, adds only those, and keeps only their TV count notes", () => {
    const v = cal(SAVLON_ONLY);
    expect(v.gantt.groups.map((g) => [g.name, g.brands.map((b) => b.name)])).toEqual([["Toiletries", ["Savlon"]], ["Hygiene", ["Angel"]]]);
    expect(v.cards!.fytd).toBe(3);
    expect(v.sheet.notes!.tvByBrand).toEqual([{ brand: "Savlon", count: 3 }, { brand: "Angel", count: 2 }]);
  });
  it("positive control: without a limit Lux shows", () => {
    const v = cal(BOTH);
    expect(v.gantt.groups[0].brands.map((b) => b.name)).toEqual(["Savlon", "Lux"]);
    expect(v.sheet.notes!.tvByBrand.map((x) => x.brand)).toContain("Lux");
  });
});

type Cell = BillingData["bl"][number][number];
function bl(vendor: string, biz: string, brand: string, billed: number): Cell[] {
  const r: Cell[] = Array(19).fill(null);
  r[BL.VENDOR] = vendor; r[BL.BIZ_GROUP] = "Others"; r[BL.BIZ] = biz; r[BL.BRAND] = brand; r[BL.MONTH] = "2026-08"; r[BL.MONTH_TEXT] = "Aug'26";
  r[BL.MEDIA] = "TV"; r[BL.MEDIA_RAW] = "TVC"; r[BL.PO] = `PO-${vendor}-${brand}`; r[BL.INVOICE] = `I-${brand}`;
  r[BL.PO_AMOUNT] = billed; r[BL.BILLED] = billed; r[BL.UNBILLED] = 0; r[BL.ASF] = 0; r[BL.VAT] = 0;
  r[BL.REMIT_TAX] = 0; r[BL.NET_BILL] = 0; r[BL.SPLIT] = 0; r[BL.NOTE] = "";
  return r;
}
// A line with no brand (Beta, Toiletries) is hidden under the limit.
const LINES = [bl("Alpha", "Toiletries", "Savlon", 1e6), bl("Alpha", "Toiletries", "Lux", 2e6), bl("Beta", "Toiletries", "", 4e6), bl("Beta", "Hygiene", "Angel", 8e6)];
const P = { fy: null, vendor: null };

type RawCell = BillingData["br"]["r"][number][number];
function raw(biz: string, brand: string, billed: number): RawCell[] {
  const r: RawCell[] = Array(24).fill(null);
  r[RAW.VENDOR] = "Alpha"; r[RAW.BIZ] = biz; r[RAW.BRAND] = brand; r[RAW.MONTH] = "2026-08"; r[RAW.MONTH_TEXT] = "Aug'26"; r[RAW.BILLED] = billed;
  return r;
}
const SHEET = { h: [], r: [raw("Toiletries", "Savlon", 1), raw("Toiletries", "Lux", 2), raw("Toiletries", "", 4), raw("Hygiene", "Angel", 8)] };

const bill = (sl: number, biz: string, b: string, ba: number): BillboardRow => ({
  sl0: null, v: `V${sl}`, po: "", bill: `B${sl}`, poa: ba, ba, diff: 0, st: null, en: null, sb: "2026-09-05", pr: null, stR: null, enR: null,
  biz, bz: biz, b, billc: null, chq: null, loc: "", cm: "", show: "", status: "Payment Done", sl,
});
const BILLS = { legend: ["Payment Done"], rows: [bill(1, "Toiletries", "Savlon", 1e6), bill(2, "Toiletries", "Lux", 2e6), bill(3, "Toiletries", "", 4e6), bill(4, "Hygiene", "Angel", 8e6)] };

describe("5.x Billing with a brand limit", () => {
  it("5.1 overview adds only their lines; a line with no brand is hidden", () => {
    expect(billingOverview({ bl: LINES, businessOf, brandOf, business: SAVLON_ONLY, params: P }).cards.billed).toBe(9);
    expect(billingOverview({ bl: LINES, businessOf, brandOf, business: BOTH, params: P }).cards.billed).toBe(15);
  });
  it("5.2 vendors add only their lines", () => {
    expect(vendorStatement({ bl: LINES, businessOf, brandOf, business: SAVLON_ONLY, params: P }).vendors.map((v) => [v.name, v.billed])).toEqual([["Beta", 8], ["Alpha", 1]]);
    expect(vendorStatement({ bl: LINES, businessOf, brandOf, business: SAVLON_ONE, params: P }).vendors.map((v) => [v.name, v.billed])).toEqual([["Alpha", 1]]);
  });
  it("5.3 sheet lists only their rows", () => {
    const v = billingSheet({ br: SHEET, businessOf, brandOf, business: SAVLON_ONLY, params: { fy: null, q: null, unbilled: false, all: false } });
    expect(v.raw.map((r) => r[RAW.BRAND])).toEqual(["Savlon", "Angel"]);
    const all = billingSheet({ br: SHEET, businessOf, brandOf, business: BOTH, params: { fy: null, q: null, unbilled: false, all: false } });
    expect(all.raw.map((r) => r[RAW.BRAND])).toEqual(["Savlon", "Lux", "", "Angel"]);
  });
  it("5.4 OOH bills count and add only their bills", () => {
    const v = oohBills({ data: BILLS, businessOf, brandOf, business: SAVLON_ONLY, params: { fy: null, q: null, status: null, all: false } });
    expect(v.rows.map((r) => r.sl).sort()).toEqual([1, 4]);
    expect(v.cards.bills).toBe(2);
    expect(v.cards.billed).toBe(9);
    expect(oohBills({ data: BILLS, businessOf, brandOf, business: BOTH, params: { fy: null, q: null, status: null, all: false } }).cards.bills).toBe(4);
  });
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/lib/pages/brand-limit-spend.test.ts`
Expected: FAIL (Lux and the brandless line still show under the limit).

- [ ] **Step 3: FY Media Spend**

In `src/lib/pages/fy-spend.ts`:
- Import: `import { rowInScope, type BusinessScope } from "@/lib/business-scope";`
- In `FySpendInput`: `brandOf: (name: string) => { id?: number; name: string } | null;`
- Replace the `placed` and `inBusiness` lines with:

```ts
  // Each row with its business group (list business, or its own name), shown brand name and brand id.
  const placed = rows.map((r) => {
    const biz = businessOf(r.biz);
    const own = brandOf(r.b);
    return {
      r, groupKey: biz ? `list:${biz.slug}` : `own:${normName(r.biz)}`, slug: biz?.slug ?? null, bizName: biz?.name ?? tidy(r.biz),
      brand: own?.name ?? tidy(r.b), brandId: own?.id ?? null,
    };
  });
  const inBusiness = placed.filter((p) => rowInScope(business, p.slug, p.brandId));
```

- [ ] **Step 4: Activity Calendar**

In `src/lib/pages/calendar.ts`:
- Import: `import { rowInScope, type BusinessScope } from "@/lib/business-scope";`
- In `CalendarInput`: `brandOf: (name: string) => { id?: number; name: string; businessSlug?: string } | null;`
- In the groups loop, replace from `if (!inScope(business, biz?.slug)) continue;` through `const name = brandOf(r.b)?.name ?? tidy(r.b);` with:

```ts
      const own = brandOf(r.b);
      if (!rowInScope(business, biz?.slug, own?.id)) continue;
      rowsInBusiness++;
      const name = own?.name ?? tidy(r.b);
```
- In `notesOf`, change the comment's last sentence to "Under a scope, only chips whose brand is in it: an unknown brand shows only under All." and the filter line to:

```ts
      return rowInScope(business, b?.businessSlug, b?.id) ? [{ brand: b?.name ?? x.brand, count: x.count }] : [];
```

- [ ] **Step 5: Billing overview, vendors, sheet**

In `src/lib/pages/billing.ts`:
- Import: `import { rowInScope, type BusinessScope } from "@/lib/business-scope";`
- `export type BrandOf = (name: string) => { id?: number; name: string } | null;`
- In `inView`, replace the loop body down to `lines.push(` with:

```ts
    const rawBiz = text(l[BL.BIZ]);
    const biz = input.businessOf(rawBiz);
    const rawBrand = text(l[BL.BRAND]);
    const brand = rawBrand ? input.brandOf(rawBrand) : null;
    // A line with no brand, or a brand off the list, is hidden from a person limited to some brands of its business.
    if (!rowInScope(input.business, biz?.slug, brand?.id)) continue;
    const month = monthOf(l);
    if (fy !== "all" && (!month || fyOfMonth(month) !== fy)) continue;
```
  and in the pushed object use `brand: rawBrand ? brand?.name ?? rawBrand : "",` (the old `const rawBrand = ...` line after the FY check is removed).
- In `billingSheet`, replace the loop's first lines down to `const brand = rawBrand ? input.brandOf(rawBrand)?.name ?? rawBrand : "";` with:

```ts
    const rawBiz = text(r[RAW.BIZ]);
    const biz = input.businessOf(rawBiz);
    const rawBrand = text(r[RAW.BRAND]);
    const own = rawBrand ? input.brandOf(rawBrand) : null;
    if (!rowInScope(input.business, biz?.slug, own?.id)) continue;
    const month = monthOfRaw(r);
    if (fy !== "all" && (!month || fyOfMonth(month) !== fy)) continue;
    const u = r[RAW.UNBILLED];
    if (params.unbilled && !(typeof u === "number" && u > 0)) continue;
    const brand = rawBrand ? own?.name ?? rawBrand : "";
```

- [ ] **Step 6: OOH bills**

In `src/lib/pages/ooh-bills.ts`:
- Import: `import { rowInScope } from "@/lib/business-scope";`
- Replace the first line inside the `inView` filter with:

```ts
    const rawBrand = cellText(b.b);
    if (!rowInScope(input.business, input.businessOf(cellText(b.biz))?.slug, rawBrand ? input.brandOf(rawBrand)?.id : null)) return false;
```

- [ ] **Step 7: Run the tests to see them pass**

Run: `npx vitest run src/lib/pages/brand-limit-spend.test.ts src/lib/pages/fy-spend.test.ts src/lib/pages/calendar.test.ts src/lib/pages/billing.test.ts src/lib/pages/billing-sheet.test.ts src/lib/pages/ooh-bills.test.ts src/lib/pages/home.test.ts "src/app/(modules)/billing" "src/app/(modules)/calendar" "src/app/(modules)/fy-spend" src/server/download/builders`
Expected: PASS.

- [ ] **Step 8: Mutation proof**

The break simulates a builder that forgot the brand check. For each of `fy-spend.ts`, `calendar.ts`, `billing.ts`, `ooh-bills.ts`, one at a time:
1. Back the file up.
2. Add `inScope` to its `@/lib/business-scope` import, and turn every `rowInScope(scope, slug, id)` call in it into `inScope(scope, slug)` (drop the third argument).
3. Run `npx vitest run src/lib/pages/brand-limit-spend.test.ts`: that builder's describe must FAIL (Lux or the brandless line shows), and its positive control still passes.
4. Restore from the backup; run again: PASS.
Report the four results.

- [ ] **Step 9: Types, lint, commit**

Run: `npx tsc --noEmit` (no errors) and `npx eslint src/lib/pages/fy-spend.ts src/lib/pages/calendar.ts src/lib/pages/billing.ts src/lib/pages/ooh-bills.ts src/lib/pages/brand-limit-spend.test.ts`

```bash
git add src/lib/pages/fy-spend.ts src/lib/pages/calendar.ts src/lib/pages/billing.ts src/lib/pages/ooh-bills.ts src/lib/pages/brand-limit-spend.test.ts
git commit -m "feat(access): FY spend, calendar, home spend and billing show only a person's brands" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Digital, Influencer, OOH sites and the Home snapshots show only their brands

**Files:**
- Modify: `src/lib/pages/digital.ts`, `src/lib/pages/influencer.ts`, `src/lib/pages/home.ts`, `src/lib/ooh/business.ts`, `src/lib/pages/ooh.ts`
- Modify: `src/app/(modules)/digital-performance/page.tsx:82`, `src/app/(modules)/influencer/page.tsx:89`
- Test (create): `src/lib/pages/brand-limit-campaign.test.ts`

**Interfaces:**
- Consumes: `rowInScope`, `hasBrandLimit` (Task 2).
- Produces:
```ts
// digital.ts
export type BrandOf = (name: string) => { id?: number; name: string } | null;
export function sourcesInView(sources: DigitalSource[], business: Business, brandOf: BrandOf, files?: number): { empty: Empty; sources: DigitalSource[] };
// Each kept source holds only the rows (dig and raw) the scope shows.
// ooh/business.ts
export function siteBrand(brandText: string, catalog: Pick<Catalog, "brandOf" | "businesses">): { id: number; business: { slug: string; name: string } } | null;
export function siteBusiness(brandText: string, catalog: Pick<Catalog, "brandOf" | "businesses">): { slug: string; name: string } | null; // unchanged result
```

- [ ] **Step 1: Write the failing tests**

Create `src/lib/pages/brand-limit-campaign.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { YOUR_BUSINESSES, type BusinessScope } from "@/lib/business-scope";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { siteBrand } from "@/lib/ooh/business";
import type { OohSite } from "@/lib/ooh/site";
import { digitalView, type DigitalParams } from "./digital";
import { SOURCES } from "./digital-test-data";
import { homeView } from "./home";
import { oohSnapshot } from "./home-ooh";
import { influencerView } from "./influencer";
import { oohView, type OohInput } from "./ooh";

// ---- 2.2 Digital and 2.4 Influencer: SOURCES has Toiletries (slug "toiletries-biz": SkinZen, Savlon Soap) and Hygiene (Freedom).
const IDS: Record<string, { id: number; name: string }> = {
  skinzen: { id: 11, name: "SkinZen Shower Gel" }, "savlon soap": { id: 12, name: "Savlon Soap" }, freedom: { id: 21, name: "Freedom Sanitary Napkin" },
};
const brandOf = (b: string) => IDS[b.trim().toLowerCase()] ?? null;
const SKINZEN: BusinessScope = { slugs: ["toiletries-biz", "hygiene"], name: YOUR_BUSINESSES, brands: { "toiletries-biz": [11] } };
const BOTH: BusinessScope = { slugs: ["toiletries-biz", "hygiene"], name: YOUR_BUSINESSES };
const PARAMS: DigitalParams = { platform: "all", brand: null, month: null, tab: null, all: false };

describe("2.2 Digital with a brand limit", () => {
  it("lists, adds and tabulates only their brands; the Brand filter offers only theirs", () => {
    const v = digitalView({ sources: SOURCES, brandOf, business: SKINZEN, params: PARAMS });
    expect(v.brands).toEqual(["Freedom Sanitary Napkin", "SkinZen Shower Gel"]);
    expect(v.cards.spend).toBe(41000);
    expect(v.tables.find((t) => t.platform === "TikTok")!.count).toBe(0);
    expect(v.tables.flatMap((t) => t.rows.map((r) => r.cells[0].text))).not.toContain("Savlon Soap");
    // Asking for another brand through the address is dropped.
    expect(digitalView({ sources: SOURCES, brandOf, business: SKINZEN, params: { ...PARAMS, brand: "Savlon Soap" } }).params.brand).toBeNull();
  });
  it("positive control: without a limit Savlon Soap shows", () => {
    const v = digitalView({ sources: SOURCES, brandOf, business: BOTH, params: PARAMS });
    expect(v.brands).toContain("Savlon Soap");
    expect(v.cards.spend).toBe(52000);
  });
});

describe("2.4 Influencer with a brand limit", () => {
  it("shows only their brands' posts", () => {
    const v = influencerView({ sources: SOURCES, brandOf, business: SKINZEN, platform: "all", rate: 120 });
    expect(v.posts.map((p) => p.brand)).toEqual(["SkinZen Shower Gel", "SkinZen Shower Gel"]);
    expect(v.brands.map((b) => b.name)).toEqual(["SkinZen Shower Gel"]);
    expect(influencerView({ sources: SOURCES, brandOf, business: BOTH, platform: "all", rate: 120 }).posts).toHaveLength(4);
  });
});

describe("1 Home digital snapshot with a brand limit", () => {
  it("counts only their ads in their latest month", () => {
    const h = homeView({ fy: null, atl: [], digital: SOURCES, catalog: { businesses: [], atl: [], businessOf: () => null, brandOf }, business: SKINZEN, rate: 120 });
    const fig = (label: string) => h.digital.figures!.find((f) => f.label === label)!.raw;
    expect(h.digital.title).toContain("Aug'26");
    expect(fig("Ads live")).toBe(1);
    expect(fig("Spend")).toBeCloseTo((4000 * 120) / 1e6);
  });
});

// ---- 2.3 OOH: Savlon (1) and Lux (2) are Toiletries brands, Angel (3) is Hygiene's.
const BUSINESSES = [{ slug: "toiletries", name: "Toiletries", hidden: false, names: [] }, { slug: "hygiene", name: "Hygiene", hidden: false, names: [] }];
const CAT_BRANDS = [
  { id: 1, name: "Savlon", businessSlug: "toiletries", hidden: false, names: ["Savlon"] },
  { id: 2, name: "Lux", businessSlug: "toiletries", hidden: false, names: ["Lux"] },
  { id: 3, name: "Angel", businessSlug: "hygiene", hidden: false, names: ["Angel"] },
];
const catalog: OohInput["catalog"] = {
  businesses: BUSINESSES,
  brandOf: (n) => CAT_BRANDS.find((b) => b.name.toLowerCase() === n.trim().toLowerCase()) ?? null,
  businessOf: (n) => BUSINESSES.find((b) => b.name.toLowerCase() === n.trim().toLowerCase()) ?? null,
};
const site = (id: string, brand: string, cost: number): OohSite => ({
  id, sl: null, location: id, city: "", brand, size: "", start: "2026-07-01", end: "2027-06-30", cost, vendor: "", lat: null, lng: null, photos: [],
});
// "b": its first known brand is Lux, so it is Lux's site. "c": Mystery is on no list, so Savlon decides.
const SITES = [site("a", "Savlon", 1000), site("b", "Lux / Savlon", 2000), site("c", "Mystery / Savlon", 4000), site("d", "Angel", 8000)];
const SAVLON_ONLY: BusinessScope = { slugs: ["toiletries", "hygiene"], name: YOUR_BUSINESSES, brands: { toiletries: [1] } };
const z = (...v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
const FY_OOH: FyRow[] = [
  { biz: "Toiletries", b: "Savlon", med: "OOH", m: z(1), py: 0 },
  { biz: "Toiletries", b: "Lux", med: "OOH", m: z(5), py: 0 },
  { biz: "Hygiene", b: "Angel", med: "OOH", m: z(2), py: 0 },
];
const ooh = (business: BusinessScope) =>
  oohView({ sites: SITES, catalog, business, fy: { rows: FY_OOH, fyStart: 2026 }, params: { fy: null, metric: "sites" }, today: "2026-12-02" });

describe("2.3 OOH with a brand limit", () => {
  it("a site's brand is the first known brand in its text", () => {
    expect(siteBrand("Mystery / Savlon", catalog)).toEqual({ id: 1, business: { slug: "toiletries", name: "Toiletries" } });
    expect(siteBrand("Mystery", catalog)).toBeNull();
  });
  it("shows only their brands' sites and their OOH spend; Home's OOH snapshot agrees", () => {
    const v = ooh(SAVLON_ONLY);
    expect(v.sites.map((s) => s.id).sort()).toEqual(["a", "c", "d"]);
    expect(v.spend!.bars.map((b) => b.name)).toEqual(["Angel", "Savlon"]);
    expect(oohSnapshot({ sites: SITES, catalog, business: SAVLON_ONLY, today: "2026-12-02" }).figures![0].raw).toBe(3);
  });
  it("positive control: without a limit every site and Lux show", () => {
    const v = ooh({ slugs: ["toiletries", "hygiene"], name: YOUR_BUSINESSES });
    expect(v.sites).toHaveLength(4);
    expect(v.spend!.bars[0].name).toBe("Lux");
  });
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/lib/pages/brand-limit-campaign.test.ts`
Expected: FAIL (`siteBrand` is not exported; other brands still show).

- [ ] **Step 3: Digital keeps only their rows in each source**

In `src/lib/pages/digital.ts`:
- Import: `import { hasBrandLimit, inScope, isOneBusiness, rowInScope, scopeText, type BusinessScope } from "@/lib/business-scope";`
- `export type BrandOf = (name: string) => { id?: number; name: string } | null;`
- Replace `sourcesInView` with:

```ts
/** One source with only the rows a person limited to some of its business's brands may see (dig and the raw tables). */
function onlyTheirBrands(s: DigitalSource, business: Business, brandOf: BrandOf): DigitalSource {
  const mine = (b: unknown) => rowInScope(business, s.slug, brandOf(String(b ?? ""))?.id);
  const raw = Object.fromEntries(PLATFORMS.map((p) => [p, s.data.raw[p].filter((r) => mine(r.r[0]))])) as DigitalData["raw"];
  return { ...s, data: { dig: s.data.dig.filter((o) => mine(o.b)), raw } };
}

/** The datasets the Business filter keeps, each with only the rows of the person's brands, and why the page is empty
 *  when none. `files` counts the active Digital files before digitalSources left any out. */
export function sourcesInView(sources: DigitalSource[], business: Business, brandOf: BrandOf, files = sources.length): { empty: Empty; sources: DigitalSource[] } {
  if (!sources.length) return { empty: files > 0 ? "none-shown" : "no-data", sources: [] };
  const kept = sources.filter((s) => inScope(business, s.slug)).map((s) => (hasBrandLimit(business, s.slug) ? onlyTheirBrands(s, business, brandOf) : s));
  return { empty: kept.length ? null : "no-business", sources: kept };
}
```
- In `digitalView`: `const { empty, sources } = sourcesInView(input.sources, input.business, input.brandOf, input.files);`

- [ ] **Step 4: Influencer, Home and the two pages call it with brandOf**

- `src/lib/pages/influencer.ts`, in `influencerView`: `const { empty, sources } = sourcesInView(input.sources, input.business, input.brandOf, input.files);`
- `src/lib/pages/home.ts`, in `digitalSnapshot`: `const live = sourcesInView(input.digital, input.business, input.catalog.brandOf, input.digitalFiles).sources`
- `src/app/(modules)/digital-performance/page.tsx:82`: `sourcesInView(sources, choice, catalog.brandOf, files.length)`
- `src/app/(modules)/influencer/page.tsx:89`: `sourcesInView(sources, choice, catalog.brandOf, files.length)`

- [ ] **Step 5: OOH sites by their brand**

In `src/lib/ooh/business.ts`, replace `siteBusiness` with:

```ts
/** The brand that gives a site its business: the first brand in its text the Brands list knows (same-as names too) whose
 *  business exists. A person limited to some brands sees the site when this brand is theirs. */
export function siteBrand(brandText: string, catalog: Pick<Catalog, "brandOf" | "businesses">): { id: number; business: { slug: string; name: string } } | null {
  for (const part of brandParts(brandText)) {
    const brand = catalog.brandOf(part);
    if (!brand) continue;
    const biz = catalog.businesses.find((b) => b.slug === brand.businessSlug);
    if (biz) return { id: brand.id, business: { slug: biz.slug, name: biz.name } };
  }
  return null;
}

export function siteBusiness(brandText: string, catalog: Pick<Catalog, "brandOf" | "businesses">): { slug: string; name: string } | null {
  return siteBrand(brandText, catalog)?.business ?? null;
}
```

In `src/lib/pages/ooh.ts`:
- Imports: `import { rowInScope, type BusinessScope } from "@/lib/business-scope";` and `import { brandParts, siteBrand } from "@/lib/ooh/business";`
- `type Placed = { s: OohSite; biz: { slug: string; name: string } | null; brandId: number | null; division: DivisionName | null };`
- Replace the `placed` statement in `oohView` with:

```ts
  const placed: Placed[] = input.sites
    .map((s) => {
      const own = siteBrand(s.brand, catalog);
      return { s, biz: own?.business ?? null, brandId: own?.id ?? null, division: divisionOf(s.lat, s.lng) };
    })
    .filter((p) => rowInScope(input.business, p.biz?.slug, p.brandId));
```

- [ ] **Step 6: Run the tests to see them pass**

Run: `npx vitest run src/lib/pages/brand-limit-campaign.test.ts src/lib/pages/digital.test.ts src/lib/pages/influencer.test.ts src/lib/pages/ooh.test.ts src/lib/pages/home.test.ts src/lib/pages/home-ooh.test.ts src/lib/ooh "src/app/(modules)/digital-performance" "src/app/(modules)/influencer" "src/app/(modules)/ooh" src/server/download/builders`
Expected: PASS.

- [ ] **Step 7: Mutation proof**

1. Back up `src/lib/pages/digital.ts`; in `sourcesInView` replace `(hasBrandLimit(business, s.slug) ? onlyTheirBrands(s, business, brandOf) : s)` with `s`; run `npx vitest run src/lib/pages/brand-limit-campaign.test.ts` (the Digital, Influencer and Home describes must FAIL); restore; PASS.
2. Back up `src/lib/pages/ooh.ts`; add `inScope` to its `@/lib/business-scope` import and change the filter to `.filter((p) => inScope(input.business, p.biz?.slug))`; run the same test (the OOH describe must FAIL: site b shows, Lux leads the spend bars); restore; PASS.

- [ ] **Step 8: Types, lint, commit**

Run: `npx tsc --noEmit` and `npx eslint src/lib/pages/digital.ts src/lib/pages/influencer.ts src/lib/pages/home.ts src/lib/pages/ooh.ts src/lib/ooh/business.ts src/lib/pages/brand-limit-campaign.test.ts "src/app/(modules)/digital-performance/page.tsx" "src/app/(modules)/influencer/page.tsx"`

```bash
git add src/lib/pages/digital.ts src/lib/pages/influencer.ts src/lib/pages/home.ts src/lib/pages/ooh.ts src/lib/ooh/business.ts src/lib/pages/brand-limit-campaign.test.ts "src/app/(modules)/digital-performance/page.tsx" "src/app/(modules)/influencer/page.tsx"
git commit -m "feat(access): digital, influencer, OOH and home snapshots show only a person's brands" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: ATL, ours means only their brands (owner decision 2)

**Files:**
- Modify: `src/lib/pages/atl.ts`
- Test (create): `src/lib/pages/brand-limit-atl.test.ts`

**Interfaces:**
- Consumes: `inScope`, `hasBrandLimit`, `brandInScope` (Task 2).
- Produces: `AtlInput["catalog"]["brandOf"]: (name: string) => { id?: number; name: string } | null`. `atlView` keeps its signature. Under a brand limit for a category's business: the category shows only when one of its own brands is the person's; "ours" (own line, rank, on-air count, focus default, tag "ours") uses only those brands; every other line stays.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/pages/brand-limit-atl.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { YOUR_BUSINESSES, type BusinessScope } from "@/lib/business-scope";
import type { AtlCategory, AtlRow } from "@/lib/ingest/readers/atl";
import { atlView, type AtlInput, type AtlParams, type AtlSource } from "./atl";
import { homeView } from "./home";

const row = (b: string, o: Partial<AtlRow> = {}): AtlRow => ({ b, grp: 0, acd: 0, ngrp: 0, sp: 0, sov: 0, soe: 0, reach: 0, spots: 0, cprp: 0, ...o });
const cat = (name: string, own: string[], brands: string[], months: Record<string, AtlRow[]>): AtlCategory =>
  ({ name, biz: "", title: name, category: "", tg: "", pop: 0, own, brands, months });
const on = (sov: number) => ({ grp: sov * 100, ngrp: sov * 100, sp: sov * 1e7, sov, soe: sov });

// Handwash: ours are Savlon Handwash (1) and Hexisol (2); Lifebuoy is the market. Savlon Soap category: ours is Savlon Soap (3).
const WASH = cat("Handwash", ["Savlon Handwash", "Hexisol"], ["Lifebuoy", "Savlon Handwash", "Hexisol"], {
  "2026-10": [row("Lifebuoy", on(0.4)), row("Savlon Handwash", on(0.35)), row("Hexisol", on(0.25))],
});
const SOAP = cat("Savlon Soap", ["Savlon Soap"], ["Lux", "Savlon Soap"], { "2026-10": [row("Lux", on(0.6)), row("Savlon Soap", on(0.4))] });
const FREEDOM = cat("Freedom", ["Freedom"], ["Freedom"], { "2026-10": [row("Freedom", on(1))] });
const SOURCES: AtlSource[] = [
  { slug: "wash", data: WASH, fileName: "1._Wash.xlsx" },
  { slug: "soap", data: SOAP, fileName: "2._Soap.xlsx" },
  { slug: "freedom", data: FREEDOM, fileName: "3._Freedom.xlsx" },
];
const IDS: Record<string, number> = { "savlon handwash": 1, hexisol: 2, "savlon soap": 3, freedom: 4 };
const entry = (slug: string, name: string, businessSlug: string, ownBrands: string[]) => ({ slug, name, businessSlug, ownBrands, hidden: false });
const CATALOG: AtlInput["catalog"] = {
  atl: [entry("wash", "Handwash", "toiletries", ["Savlon Handwash", "Hexisol"]), entry("soap", "Savlon Soap", "toiletries", ["Savlon Soap"]), entry("freedom", "Freedom", "hygiene", ["Freedom"])],
  businesses: [{ slug: "toiletries", name: "Toiletries" }, { slug: "hygiene", name: "Hygiene" }],
  brandOf: (n) => { const id = IDS[n.trim().toLowerCase()]; return id ? { id, name: n.trim() } : null; },
};
const P: AtlParams = { month: null, cat: null, cmonth: null, focus: null, from: null };
/** Toiletries limited to Savlon Handwash; Hygiene with all its brands. */
const SAVLON_HW: BusinessScope = { slugs: ["toiletries", "hygiene"], name: YOUR_BUSINESSES, brands: { toiletries: [1] } };
const view = (business: BusinessScope) => atlView({ sources: SOURCES, catalog: CATALOG, business, params: P });

describe("2.1 ATL with a brand limit", () => {
  it("shows only the categories that hold one of their brands", () => {
    expect(view(SAVLON_HW).overview.rows.map((r) => r.slug)).toEqual(["wash", "freedom"]);
    expect(view(SAVLON_HW).detail!.categories).toEqual([
      { business: "Toiletries", items: [{ slug: "wash", name: "Handwash" }] },
      { business: "Hygiene", items: [{ slug: "freedom", name: "Freedom" }] },
    ]);
    expect(view({ slug: "toiletries", name: "Toiletries", brands: { toiletries: [1] } }).overview.rows.map((r) => r.slug)).toEqual(["wash"]);
  });

  it("ours, rank and on-air count use only their brands; every other line stays, the other own brand as ACI", () => {
    const v = view(SAVLON_HW);
    const wash = v.overview.rows[0];
    expect(wash.own!.sov).toBe(0.35);
    expect(wash.rank).toBe(2);
    expect(wash.onAir).toBe(3);
    expect(wash.leader).toEqual({ name: "Lifebuoy", sov: 0.4, ours: false });
    expect(v.detail!.set.map((s) => [s.name, s.tag])).toEqual([["Lifebuoy", null], ["Savlon Handwash", "ours"], ["Hexisol", "aci"]]);
    expect(v.detail!.cards!.sov).toBe(0.35);
    expect(v.detail!.focusOptions.map((o) => o.key)).toEqual(["", "Lifebuoy", "Savlon Handwash", "Hexisol"]);
  });

  it("positive control: without a limit both own brands are ours and every category shows", () => {
    const v = view(null);
    expect(v.overview.rows.map((r) => r.slug)).toEqual(["wash", "soap", "freedom"]);
    expect(v.overview.rows[0].own!.sov).toBe(0.6);
    expect(v.overview.rows[0].rank).toBe(1);
    expect(v.overview.rows[0].onAir).toBe(2);
  });

  it("Home's ATL snapshot agrees", () => {
    const h = homeView({ fy: null, atl: SOURCES, digital: [], catalog: { ...CATALOG, businessOf: () => null }, business: SAVLON_HW, rate: 120 });
    expect(h.atl.figures!.find((f) => f.label === "SOV")!.sub).toBe("rank 2 of 3");
  });
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/lib/pages/brand-limit-atl.test.ts`
Expected: FAIL (the soap category shows; ours still holds Hexisol).

- [ ] **Step 3: Implement**

In `src/lib/pages/atl.ts`:
- Import: `import { brandInScope, hasBrandLimit, inScope, type BusinessScope } from "@/lib/business-scope";`
- In `AtlInput["catalog"]`: `brandOf: (name: string) => { id?: number; name: string } | null };`
- `Cat` type gains `hasMine: boolean`:

```ts
/** A category as shown: catalog identity, our brands as a normName set, months ascending. `hasMine`: false only when
 *  the person has a brand list for its business and none of its own brands is on it (the category is then hidden). */
type Cat = { slug: string; name: string; businessSlug: string; business: string; own: Set<string>; hasMine: boolean; data: AtlCategory; fileNo: number | null; months: string[] };
```
- In the `listed` builder, replace `const own = e.ownBrands.length ? e.ownBrands : s.data.own;` and the `own:` property with:

```ts
    const own = e.ownBrands.length ? e.ownBrands : s.data.own;
    // Decision 2: for a person limited to some brands of this business, only their brands are "ours".
    const limited = hasBrandLimit(business, e.businessSlug);
    const mine = limited ? own.filter((b) => brandInScope(business, e.businessSlug, catalog.brandOf(b)?.id)) : own;
```
  and in the returned object `own: new Set(mine.map(normName)), hasMine: !limited || mine.length > 0,`.
- Replace `const cats = listed.filter((c) => inScope(business, c.businessSlug));` with:

```ts
  const cats = listed.filter((c) => inScope(business, c.businessSlug) && c.hasMine);
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `npx vitest run src/lib/pages/brand-limit-atl.test.ts src/lib/pages/atl.test.ts src/lib/pages/home.test.ts "src/app/(modules)/atl" src/server/download/builders/atl.test.ts`
Expected: PASS.

- [ ] **Step 5: Mutation proof**

Back up `src/lib/pages/atl.ts`; replace `const mine = limited ? ... : own;` with `const mine = own;`; run `npx vitest run src/lib/pages/brand-limit-atl.test.ts` (must FAIL on categories and on ours); restore; PASS.

- [ ] **Step 6: Types, lint, commit**

Run: `npx tsc --noEmit` and `npx eslint src/lib/pages/atl.ts src/lib/pages/brand-limit-atl.test.ts`

```bash
git add src/lib/pages/atl.ts src/lib/pages/brand-limit-atl.test.ts
git commit -m "feat(access): ATL shows a person's categories with only their brands as ours" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Manual entry refuses other brands; downloads proved; the inScope guard

**Files:**
- Modify: `src/server/manual-entry.ts`, `src/app/(modules)/data-entry/manual-data.ts`
- Test: `src/server/manual-entry.test.ts`, `src/app/(modules)/data-entry/manual-data.test.ts`
- Test (create): `src/server/download/brand-limit.test.ts`, `src/lib/brand-scope-guard.test.ts`

**Interfaces:**
- Consumes: `rowInScope`, `brandInScope`, `hasBrandLimit`, `inScope` (Task 2); the builders of Tasks 3 to 5 (through `buildReport`).
- Produces:
```ts
// src/server/manual-entry.ts
export const NOT_YOUR_BRAND = "You can only change rows for your own brands.";
export function ownRow(catalog: Pick<Catalog, "businessOf" | "brandOf">, scope: BusinessScope, biz: unknown, b: unknown): boolean;
// saveFy / changeBillboard keep their signatures; a brand-limited editor's save opens, keeps and changes only ownRow rows.
```
Decision kept here: the Add brand dialog in 6.2 is unchanged; a brand-limited editor who types a new brand under a limited business is refused on save with `NOT_YOUR_BRAND`.

- [ ] **Step 1: Write the failing tests**

In `src/server/manual-entry.test.ts`, change the import to `import { NOT_YOUR_BRAND, NOT_YOUR_ROW, changeBillboard, saveChannel, saveFy } from "./manual-entry";`, add `import type { BusinessScope } from "@/lib/business-scope";`, and append at the end of the file:

```ts
describe("a person limited to some brands", () => {
  let savlon = 0;
  const scope = (): BusinessScope => ({ slugs: ["toiletries"], name: "Your businesses", brands: { toiletries: [savlon] } });
  const uploadFy = (rows: FyRow[]) => publishVersion(store, {
    datasetKey: "fy", kind: "fy", label: "FY spend, FY 2026-27", source: "upload", summary: { months: ["2026-07"] }, data: rows,
  });
  const uploadBills = (rows: BillboardRow[]) => publishVersion(store, {
    datasetKey: "billboard", kind: "billboard", label: "Billboard billing", source: "upload", summary: {}, data: { legend: ["Payment Done", "Finance/Audit"], rows },
  });
  const stored = async () => (await getActiveData<FyRow[]>(store, "fy"))?.data.map((r) => `${r.b}/${r.med}/${r.m[0]}`);

  beforeEach(async () => {
    await createBrand(store, "toiletries", "Lux");
    savlon = (await getCatalog(store)).brandOf("Savlon")!.id;
  });

  it("saves their brand's FY rows and keeps every other brand's row as stored", async () => {
    const up = await uploadFy([fyRow("Savlon", "TV", 1), fyRow("Lux", "TV", 2)]);
    await saveFy(store, { baseVersionId: up.versionId, newBrands: [], opened: [fyRowKey(fyRow("Savlon", "TV", 1))], rows: [fyRow("Savlon", "TV", 5)] }, NOW, scope());
    expect(await stored()).toEqual(["Savlon/TV/5", "Lux/TV/2"]);
  });

  it("refuses another brand's row, a new row for it, a new brand, and a crafted opened list; stores nothing", async () => {
    const up = await uploadFy([fyRow("Savlon", "TV", 1), fyRow("Lux", "TV", 2)]);
    const opened = [fyRowKey(fyRow("Savlon", "TV", 1))];
    const base = { baseVersionId: up.versionId, newBrands: [], opened };
    await expect(saveFy(store, { ...base, rows: [fyRow("Savlon", "TV", 1), fyRow("Lux", "TV", 9)] }, NOW, scope())).rejects.toThrow(NOT_YOUR_BRAND);
    await expect(saveFy(store, { ...base, rows: [fyRow("Savlon", "TV", 1), fyRow("Lux", "Print", 9)] }, NOW, scope())).rejects.toThrow(NOT_YOUR_BRAND);
    await expect(saveFy(store, { ...base, newBrands: [{ name: "Neem", businessSlug: "toiletries" }], rows: [fyRow("Savlon", "TV", 1), fyRow("Neem", "TV", 1)] }, NOW, scope()))
      .rejects.toThrow(NOT_YOUR_BRAND);
    await expect(saveFy(store, { ...base, opened: [...opened, fyRowKey(fyRow("Lux", "TV", 2))], rows: [] }, NOW, scope())).rejects.toThrow(STALE_MESSAGE);
    expect(await versions()).toBe(1);
    expect((await getCatalog(store)).brandOf("Neem")).toBeNull();
    // Positive control: the admin's save may change Lux.
    await saveFy(store, { ...base, rows: [fyRow("Savlon", "TV", 1), fyRow("Lux", "TV", 9)] }, NOW);
    expect(await stored()).toEqual(["Savlon/TV/1", "Lux/TV/9"]);
  });

  it("changes only bills of their brands; a bill with no brand is not theirs", async () => {
    const up = await uploadBills([uploaded(1, { biz: "Toiletries", b: "Savlon" }), uploaded(2, { biz: "Toiletries", b: "Lux" }), uploaded(3, { biz: "Toiletries", b: "" })]);
    const a = await changeBillboard(store, { baseVersionId: up.versionId, op: "edit", sl: 1, bill: bill({ v: "Mine" }) }, scope());
    for (const payload of [
      { baseVersionId: a.versionId, op: "edit", sl: 2, bill: bill() }, // another brand's bill
      { baseVersionId: a.versionId, op: "delete", sl: 2 },
      { baseVersionId: a.versionId, op: "delete", sl: 3 }, // no brand
      { baseVersionId: a.versionId, op: "add", bill: bill({ b: "Lux" }) },
      { baseVersionId: a.versionId, op: "edit", sl: 1, bill: bill({ b: "Lux" }) }, // moving their bill to another brand
    ]) {
      await expect(changeBillboard(store, payload, scope())).rejects.toThrow(NOT_YOUR_BRAND);
    }
    expect((await getActiveData<BillboardData>(store, "billboard"))?.data.rows.map((r) => `${r.v}/${r.b}`)).toEqual(["Mine/Savlon", "Vendor 2/Lux", "Vendor 3/"]);
  });
});
```

In `src/app/(modules)/data-entry/manual-data.test.ts`, append inside `describe("loadManualEntry", ...)`:

```ts
  it("opens only a brand-limited person's own brands: rows, bills, brand lists", async () => {
    const store = await createTestStore();
    await createBusiness(store, "Toiletries");
    const savlon = (await createBrand(store, "toiletries", "Savlon")).id;
    await createBrand(store, "toiletries", "Lux");
    const row = (b: string) => ({ biz: "Toiletries", b, med: "TV", m: Array.from({ length: 12 }, () => 0), py: 0 });
    await publishVersion(store, { datasetKey: "fy", kind: "fy", label: "FY spend, FY 2026-27", source: "upload", summary: {}, data: [row("Savlon"), row("Lux")] });
    const billOf = (sl: number, b: string) => ({
      sl0: sl, v: `V${sl}`, po: "", bill: "", poa: 0, ba: 0, diff: 0, st: null, en: null, sb: null, pr: null, stR: null, enR: null,
      biz: "Toiletries", bz: "Toiletries", b, billc: null, chq: null, loc: "", cm: "", show: "", status: "Paid", sl,
    });
    await publishVersion(store, { datasetKey: "billboard", kind: "billboard", label: "Billboard billing", source: "upload", summary: {}, data: { legend: ["Paid"], rows: [billOf(1, "Savlon"), billOf(2, "Lux"), billOf(3, "")] } });
    const d = await loadManualEntry(store, NOW, { slugs: ["toiletries"], name: "Your businesses", brands: { toiletries: [savlon] } });
    expect(d.fy.rows.map((r) => r.b)).toEqual(["Savlon"]);
    expect(d.billboard.data.rows.map((r) => r.b)).toEqual(["Savlon"]);
    expect(d.businesses).toEqual([{ slug: "toiletries", name: "Toiletries", brands: ["Savlon"] }]);
    expect(d.brandNames).toEqual({ savlon: "Savlon" });
  });
```

Create `src/server/download/brand-limit.test.ts`:

```ts
import { beforeAll, describe, expect, it } from "vitest";
import { YOUR_BUSINESSES, type BusinessScope } from "@/lib/business-scope";
import type { BillboardRow } from "@/lib/ingest/readers/billboard";
import type { CalendarData } from "@/lib/ingest/readers/calendar";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { createBrand, createBusiness } from "@/store/catalog";
import type { Store } from "@/store/client";
import { publishVersion } from "@/store/datasets";
import { createTestStore } from "@/store/test-store";
import { buildReport } from "./pages";

// Downloads call the page builders with the same scope, so a brand-limited person's file has only their brands.
const TODAY = "2026-12-07";
const z = (...v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
let store: Store;
let scope: BusinessScope;

beforeAll(async () => {
  store = await createTestStore();
  await createBusiness(store, "Toiletries");
  await createBusiness(store, "Hygiene");
  const savlon = (await createBrand(store, "toiletries", "Savlon")).id;
  await createBrand(store, "toiletries", "Lux");
  await createBrand(store, "hygiene", "Angel");
  scope = { slugs: ["toiletries", "hygiene"], name: YOUR_BUSINESSES, brands: { toiletries: [savlon] } };
  const fy: FyRow[] = [
    { biz: "Toiletries", b: "Savlon", med: "TV", m: z(1), py: 1 },
    { biz: "Toiletries", b: "Lux", med: "TV", m: z(4), py: 1 },
    { biz: "Hygiene", b: "Angel", med: "OOH", m: z(2), py: 1 },
  ];
  await publishVersion(store, { datasetKey: "fy", kind: "fy", label: "FY spend, FY 2026-27", source: "upload", summary: { fyStart: 2026 }, data: fy });
  const cal: CalendarData = {
    months: [{
      m: "2026-07", label: "Jul'26",
      rows: [{ biz: "Toiletries", b: "Savlon", v: [1, 0, 0, 0], t: 1 }, { biz: "Toiletries", b: "Lux", v: [5, 0, 0, 0], t: 5 }],
      notes: { tvCount: "Savlon: 3 ; Lux: 7" },
    }],
  };
  await publishVersion(store, { datasetKey: "calendar", kind: "calendar", label: "Calendar", source: "upload", summary: { fyStart: 2026 }, data: cal });
  const bill = (sl: number, b: string): BillboardRow => ({
    sl0: null, v: `V${sl}`, po: "", bill: `B${sl}`, poa: 1000, ba: 1000, diff: 0, st: null, en: null, sb: "2026-09-05", pr: null, stR: null, enR: null,
    biz: "Toiletries", bz: "Toiletries", b, billc: null, chq: null, loc: "", cm: "", show: "", status: "Payment Done", sl,
  });
  await publishVersion(store, { datasetKey: "billboard", kind: "billboard", label: "Billboard billing", source: "upload", summary: {}, data: { legend: ["Payment Done"], rows: [bill(1, "Savlon"), bill(2, "Lux")] } });
});

const build = (page: "home" | "fy-spend" | "calendar" | "billing-ooh", business: BusinessScope) =>
  buildReport(page, { store, business, query: new URLSearchParams(), today: TODAY });

describe("downloads with a brand limit", () => {
  it.each(["home", "fy-spend", "calendar", "billing-ooh"] as const)("%s has only their brands; the positive control has Lux", async (page) => {
    const mine = JSON.stringify(await build(page, scope));
    expect(mine).toContain("Savlon");
    expect(mine).not.toContain("Lux");
    expect(JSON.stringify(await build(page, null))).toContain("Lux");
  });
});
```

Create `src/lib/brand-scope-guard.test.ts`:

```ts
import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

// A builder that filters rows carrying a brand must use rowInScope; the business-only inScope is for whole datasets and
// lists. Every file that imports inScope is listed here, so a new builder cannot skip the brand limit unseen. Adding a
// file to this list needs a reason: it must never filter brand rows with inScope.
const BUSINESS_ONLY = [
  "src/app/(modules)/data-entry/cards-state.ts", // upload cards per dataset
  "src/app/(modules)/data-entry/history-scope.ts", // upload history per dataset
  "src/app/(modules)/data-entry/manual-data.ts", // the business list; rows use ownRow
  "src/lib/pages/atl.ts", // categories; ours uses brandInScope
  "src/lib/pages/digital.ts", // Digital files; rows use rowInScope
  "src/lib/pages/settings.ts", // 7.2 data sources per dataset
  "src/server/download/sources.ts", // source files (refused to limited people anyway)
  "src/server/manual-entry.ts", // new brands per business; rows use ownRow
].sort();

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === ".spine" ? [] : sourceFiles(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

it("only the listed files import the business-only inScope", () => {
  const importsInScope = /import\s*\{[^}]*\binScope\b[^}]*\}\s*from\s*"@\/lib\/business-scope"/;
  const found = sourceFiles(path.join(process.cwd(), "src"))
    .filter((f) => importsInScope.test(fs.readFileSync(f, "utf8")))
    .map((f) => path.relative(process.cwd(), f).split(path.sep).join("/"))
    .sort();
  expect(found).toEqual(BUSINESS_ONLY);
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/server/manual-entry.test.ts "src/app/(modules)/data-entry/manual-data.test.ts" src/server/download/brand-limit.test.ts src/lib/brand-scope-guard.test.ts`
Expected: FAIL for manual entry and manual data (`NOT_YOUR_BRAND` missing, Lux rows open). The download and guard tests should already PASS after Tasks 3 to 5; if the guard lists an extra file, that file still filters brand rows with `inScope`: fix it with `rowInScope` before going on.

- [ ] **Step 3: Implement the manual save rules**

In `src/server/manual-entry.ts`:
- Import: `import { hasBrandLimit, inScope, rowInScope, type BusinessScope } from "@/lib/business-scope";`
- Below `NOT_YOUR_ROW`:

```ts
/** A person limited to some brands sent a row, bill or new brand of a brand they do not have (or with no known brand). */
export const NOT_YOUR_BRAND = "You can only change rows for your own brands.";

/** True when a stored row (its business and brand text) is the scope's: its business, and its brand where that business
 *  has a brand list. Manual Entry opens exactly these rows, and a save checks every row again with it. */
export function ownRow(catalog: Pick<Catalog, "businessOf" | "brandOf">, scope: BusinessScope, biz: unknown, b: unknown): boolean {
  const slug = typeof biz === "string" ? catalog.businessOf(biz)?.slug : null;
  return rowInScope(scope, slug, typeof b === "string" && b.trim() ? catalog.brandOf(b)?.id : null);
}
```
- In `addedBrands`, after `if (!inScope(scope, biz.slug)) throw new ValidationError(NOT_YOUR_ROW);` add:

```ts
    // A business they have only some brands of never gets a new brand from them.
    if (hasBrandLimit(scope, biz.slug)) throw new ValidationError(NOT_YOUR_BRAND);
```
- In `saveFy`, change `const isOwn = (r: FyRow) => ownBusiness(catalog, scope, r.biz);` to:

```ts
    const isOwn = (r: FyRow) => ownRow(catalog, scope, r.biz, r.b);
```
  and replace `if (scope !== null && !placed.every(isOwn)) throw new ValidationError(NOT_YOUR_ROW);` with:

```ts
    if (scope !== null) {
      for (const r of placed) {
        if (!ownBusiness(catalog, scope, r.biz)) throw new ValidationError(NOT_YOUR_ROW);
        if (!isOwn(r)) throw new ValidationError(NOT_YOUR_BRAND);
      }
    }
```
- In `changeBillboard`, replace the body inside `saveTx` with:

```ts
    const active = await activeIfCurrentTx<BillboardData>(tx, "billboard", change.baseVersionId);
    const catalog = await getCatalog(tx);
    if (change.op !== "add") {
      const prev = active?.data.rows.find((r) => r.sl === change.sl);
      if (prev && !ownBusiness(catalog, scope, prev.biz)) throw new ValidationError(NOT_YOUR_ROW);
      if (prev && !ownRow(catalog, scope, prev.biz, prev.b)) throw new ValidationError(NOT_YOUR_BRAND);
    }
    // The brand the added or edited bill will carry.
    const brandSent = change.op === "delete" ? "" : change.bill.b.trim();
    const { data, summary } = applyBillChange(active?.data ?? null, change, (raw, prev) => {
      const biz = billBusiness(catalog, raw, prev);
      if (!ownBusiness(catalog, scope, biz)) throw new ValidationError(NOT_YOUR_ROW);
      if (!ownRow(catalog, scope, biz, brandSent)) throw new ValidationError(NOT_YOUR_BRAND);
      return biz;
    });
    return publishManual(tx, billboardVersion(data, summary));
```
- Update the `saveFy` doc comment's first sentence to say "a person limited to some businesses or brands sends only their own rows".

- [ ] **Step 4: Manual Entry opens only their brands**

In `src/app/(modules)/data-entry/manual-data.ts`:
- Imports: `import { brandInScope, inScope, rowInScope, type BusinessScope } from "@/lib/business-scope";` and `import { ownRow } from "@/server/manual-entry";`
- Replace `const mine = (biz: unknown) => inScope(...)` with:

```ts
  // A stored row is theirs by its business and, where they have only some brands of it, its brand (as the save checks).
  const mine = (biz: unknown, b: unknown) => ownRow(catalog, scope, biz, b);
```
- FY rows: `.filter((r) => scope === null || mine(r.biz, r.b))`; bills: `.filter((r) => scope === null || mine(r.biz, r.b))`.
- `businesses`: `brands: catalog.brands.filter((x) => x.businessSlug === b.slug && !x.hidden && brandInScope(scope, b.slug, x.id)).map((x) => x.name)`
- `brandNames`: `catalog.brands.filter((b) => rowInScope(scope, b.businessSlug, b.id)).flatMap(...)` (rest unchanged).
- Update the doc comment: "a person limited to some businesses or brands opens only the FY rows and bills of their own businesses and brands".

- [ ] **Step 5: Run the tests to see them pass**

Run: `npx vitest run src/server/manual-entry.test.ts "src/app/(modules)/data-entry" src/server/download src/lib/brand-scope-guard.test.ts`
Expected: PASS.

- [ ] **Step 6: Mutation proof**

1. Back up `src/server/manual-entry.ts`; change `ownRow`'s return to `return inScope(scope, slug);`; run `npx vitest run src/server/manual-entry.test.ts` (the brand describe must FAIL); restore; PASS.
2. Back up `src/server/manual-entry.ts`; delete the `if (hasBrandLimit(scope, biz.slug)) ...` line in `addedBrands`; run the same test (the new-brand case must FAIL, or say in the report that the row check still refuses it and which test proves the row check); restore; PASS.
3. Back up `src/lib/pages/fy-spend.ts`; change its import and call to `inScope(business, p.slug)`; run `npx vitest run src/lib/brand-scope-guard.test.ts src/server/download/brand-limit.test.ts` (both must FAIL); restore; PASS.

- [ ] **Step 7: Types, lint, commit**

Run: `npx tsc --noEmit` and `npx eslint src/server/manual-entry.ts "src/app/(modules)/data-entry/manual-data.ts" src/server/manual-entry.test.ts "src/app/(modules)/data-entry/manual-data.test.ts" src/server/download/brand-limit.test.ts src/lib/brand-scope-guard.test.ts`

```bash
git add src/server/manual-entry.ts src/server/manual-entry.test.ts "src/app/(modules)/data-entry/manual-data.ts" "src/app/(modules)/data-entry/manual-data.test.ts" src/server/download/brand-limit.test.ts src/lib/brand-scope-guard.test.ts
git commit -m "feat(access): manual entry opens and saves only a person's brands; downloads and the inScope guard tested" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: 7.1 brand picker, people list, 7.3 My Access

**Before writing UI:** load the `design-taste-frontend` skill. Match the existing person form (classes `OPTION_ROW`, `TICK`, `HINT_TEXT`, `ERROR_TEXT`), the existing Card and Badge styles, `dark:` variants on every colour, and check the dialog at desktop and at 375px, light and dark.

**Files:**
- Modify: `src/app/(modules)/settings/users/person-input.ts`, `actions.ts`, `person-form.tsx`, `users-body.tsx`, `users-content.tsx`
- Modify: `src/lib/pages/settings.ts`, `src/app/(modules)/settings/access/my-access.tsx`, `src/app/(modules)/settings/access/page.tsx`
- Test: `src/app/(modules)/settings/users/actions.test.ts`, `person-form.test.tsx`, `users-body.test.tsx`, `users-content.test.tsx`; `src/lib/pages/settings.test.ts`; `src/app/(modules)/settings/access/my-access.test.tsx`

**Interfaces:**
- Consumes: `BrandAccess`, `UNKNOWN_BRAND`, `PICK_A_BRAND`, `BRANDS_NEED_BUSINESSES`, `StaffInput.brands` (Task 1); `Person.brands` (Task 2).
- Produces:
```ts
// person-input.ts
export type PersonField = "id" | "name" | "role" | "sections" | "businesses" | "brands" | "password";
export const BRAND_MODE_MESSAGE = "Pick all brands, or some.";
export function parseBrands(fd: FormData, businesses: readonly string[] | null): Parsed<BrandAccess>;
// form fields: radio `brands-${slug}` = "all" | "some"; checkbox `brand` = `${slug}:${id}`
// person-form.tsx
export type BrandOption = { id: number; name: string; businessSlug: string; hidden: boolean };
export function brandOptions(catalog: readonly BrandOption[], slug: string, mine: readonly number[]): BrandOption[];
export function PersonForm(props: { person: PersonRow | null; catalog: readonly CatalogOption[]; brandCatalog: readonly BrandOption[]; onDone: () => void }): JSX.Element;
export function PersonFields(props: { person: PersonRow | null; catalog: readonly CatalogOption[]; brandCatalog: readonly BrandOption[]; state: UsersState }): JSX.Element;
// users-body.tsx
export type PersonRow = { ...; businesses: string[] | null; brands: BrandAccess };
export function brandsText(p: Pick<PersonRow, "businesses" | "brands">): string;
export function UsersBody(props: { people: PersonRow[]; requireSignIn: boolean; catalog: CatalogOption[]; brandCatalog: BrandOption[] }): JSX.Element;
// settings.ts
export type RoleView = { ...; brands?: { business: string; brands: string }[] };
export function roleView(person: Person, catalog: readonly { slug: string; name: string }[], brandCatalog?: readonly { id: number; name: string; businessSlug: string }[]): RoleView;
```

- [ ] **Step 1: Write the failing tests**

`src/app/(modules)/settings/users/actions.test.ts`: change `const { createBusiness } = await import("@/store/catalog");` to `const { createBrand, createBusiness } = await import("@/store/catalog");` and append:

```ts
describe("brands per person (7.1)", () => {
  beforeEach(asAdmin);

  it("saves All brands by default, and a list when Some brands is picked", async () => {
    const pure = (await createBrand(h.store, salt, "Pure Salt")).id;
    expect(await addPersonAction(idle, person({ access: "some", businesses: [salt] }))).toMatchObject({ ok: true });
    expect((await getStaff(h.store, "ACI-101"))!.brands).toBeNull();
    expect(await editPersonAction(idle, person({ access: "some", businesses: [salt], [`brands-${salt}`]: "some", brand: [`${salt}:${pure}`] }))).toMatchObject({ ok: true });
    expect((await getStaff(h.store, "ACI-101"))!.brands).toEqual({ [salt]: [pure] });
  });

  it("ignores brand ticks under All brands and under All businesses", async () => {
    const pure = (await createBrand(h.store, salt, "Pure Salt")).id;
    await addPersonAction(idle, person({ access: "some", businesses: [salt], [`brands-${salt}`]: "all", brand: [`${salt}:${pure}`] }));
    expect((await getStaff(h.store, "ACI-101"))!.brands).toBeNull();
    await editPersonAction(idle, person({ access: "all", [`brands-${salt}`]: "some", brand: [`${salt}:${pure}`] }));
    expect((await getStaff(h.store, "ACI-101"))!).toMatchObject({ businesses: null, brands: null });
  });

  it.each([
    [{ [`brands-SALT`]: "some" }, "Pick at least one brand, or all brands."],
    [{ [`brands-SALT`]: ["all", "some"] }, "Pick all brands, or some."],
    [{ [`brands-SALT`]: "some", brand: ["SALT:abc"] }, "Unknown brand."],
    [{ [`brands-SALT`]: "some", brand: ["SALT:OIL"] }, "Unknown brand."], // a brand of another business (server check)
  ])("refuses %j under the brands field and changes nothing", async (over, error) => {
    const foods = (await createBusiness(h.store, "Foods")).slug;
    const oil = (await createBrand(h.store, foods, "Mustard Oil")).id;
    await addPersonAction(idle, person({ access: "some", businesses: [salt] }));
    // Fill in the real slug and id the test store gave.
    const fixed = Object.fromEntries(Object.entries(over).map(([k, v]) => [
      k.replace("SALT", salt),
      ([v].flat() as string[]).map((x) => x.replace("SALT", salt).replace("OIL", String(oil))),
    ]));
    expect(await editPersonAction(idle, person({ access: "some", businesses: [salt], ...fixed }))).toEqual({ error, field: "brands" });
    expect((await getStaff(h.store, "ACI-101"))!.brands).toBeNull();
  });
});
```

`src/app/(modules)/settings/users/person-form.test.tsx`: add `brands: null` to `KARIM`; pass `brandCatalog={[]}` in the `add` helper and in the `edit` render (with no brands the picker renders nothing, so the existing data-field order tests stay as they are; a refused save focuses the first input under `data-field="brands"`); append:

```tsx
describe("the brand picker (7.1)", () => {
  const BRANDS = [
    { id: 1, name: "Pure Salt", businessSlug: "salt", hidden: false },
    { id: 2, name: "Rock Salt", businessSlug: "salt", hidden: false },
    { id: 3, name: "Old Salt", businessSlug: "salt", hidden: true },
  ];
  const edit = (brands: Record<string, number[]> | null) =>
    renderToStaticMarkup(<PersonFields person={{ ...KARIM, brands }} catalog={CATALOG} brandCatalog={BRANDS} state={{ error: null }} />);
  const input = (html: string, value: string) => html.match(new RegExp(`<input[^>]*value="${value}"[^>]*>`))?.[0] ?? null;

  it("under a ticked business offers All brands or Some brands; All brands by default, no brand boxes", () => {
    const html = edit(null);
    expect(html).toContain('aria-label="Brands for Salt"');
    expect(text(html)).toContain("All brands Some brands");
    expect(input(html, "all")).toContain('checked=""');
    expect(html).not.toContain('name="brand"');
  });

  it("shows a saved list ticked, and a hidden brand only when the person already has it", () => {
    const html = edit({ salt: [2, 3] });
    expect(input(html, "some")).toContain('checked=""');
    expect(input(html, "salt:2")).toContain('checked=""');
    expect(input(html, "salt:1")).not.toContain('checked=""');
    expect(text(html)).toContain("Old Salt (hidden)");
    expect(edit({ salt: [2] })).not.toContain('value="salt:3"');
  });

  it("the add form shows no brand picker until a business is ticked", () => {
    expect(renderToStaticMarkup(<PersonFields person={null} catalog={CATALOG} brandCatalog={BRANDS} state={{ error: null }} />)).not.toContain("Brands for");
  });
});
```

`src/app/(modules)/settings/users/users-body.test.tsx`: give `RAHIM` `brands: null` and `KARIM` `brands: { salt: [1, 2] }`; pass `brandCatalog={[]}` in `render`; change the table assertions to:

```ts
    expect(text(table)).toMatch(/Staff ID Name Role Sections Businesses Brands Status/);
    expect(text(table)).toContain("ACI-101 Rahim Uddin Editor Media Spend, Billing & Statement All All brands On Must set password");
    expect(text(table)).toContain("ACI-102 Karim Viewer Home Salt, Foods 2 brands + 1 whole business Off");
```
and append:

```ts
describe("brandsText", () => {
  it("All brands, a count, or a count with whole businesses", () => {
    expect(brandsText({ businesses: null, brands: null })).toBe("All brands");
    expect(brandsText({ businesses: ["salt"], brands: null })).toBe("All brands");
    expect(brandsText({ businesses: ["salt"], brands: { salt: [1] } })).toBe("1 brand");
    expect(brandsText({ businesses: ["salt"], brands: { salt: [1, 2, 3] } })).toBe("3 brands");
    expect(brandsText({ businesses: ["salt", "foods", "rice"], brands: { salt: [1, 2] } })).toBe("2 brands + 2 whole businesses");
  });
});
```
(import `brandsText` from `./users-body`).

`src/app/(modules)/settings/users/users-content.test.tsx`: add `brands: null` is not needed (createStaff input). Append:

```ts
  it("lists a brand-limited person with their brand count", async () => {
    const { createBusiness, createBrand } = await import("@/store/catalog");
    const { slug } = await createBusiness(h.store, "Salt");
    const { id } = await createBrand(h.store, slug, "Pure Salt");
    await createStaff(h.store, { id: "ACI-102", name: "Karim", password: "first-password-1", role: "viewer", sections: ["home"], businesses: [slug], brands: { [slug]: [id] } }, "admin");
    h.jar.set(SESSION_COOKIE, (await createSession(h.store)).token);
    expect(await render()).toContain("ACI-102 Karim Viewer Home Salt 1 brand");
  });
```

`src/lib/pages/settings.test.ts`, inside `describe("roleView (7.3)", ...)`:

```ts
  it("lists a brand-limited person's brands under each of their businesses", () => {
    const p: Person = { kind: "staff", id: "ACI-1", name: "Rahim", role: "viewer", sections: ["home"], businesses: ["salt", "foods"], brands: { salt: [2, 1] }, mustChange: false };
    const brands = [{ id: 1, name: "Pure Salt", businessSlug: "salt" }, { id: 2, name: "Rock Salt", businessSlug: "salt" }, { id: 3, name: "Oil", businessSlug: "foods" }];
    expect(roleView(p, catalogBiz, brands).brands).toEqual([{ business: "Salt", brands: "Pure Salt, Rock Salt" }, { business: "Foods", brands: "All brands" }]);
    expect(roleView(staff("viewer", ["salt"]), catalogBiz, brands)).not.toHaveProperty("brands");
    expect(roleView({ kind: "admin" }, catalogBiz, brands)).not.toHaveProperty("brands");
  });
```

`src/app/(modules)/settings/access/my-access.test.tsx`, inside `describe("MyAccessBody (7.3)", ...)`:

```tsx
  it("lists a brand-limited person's brands under Brands", () => {
    const p: Person = { kind: "staff", id: "ACI-1", name: "Rahim", role: "viewer", sections: ["spend"], businesses: ["salt", "foods"], brands: { salt: [1] }, mustChange: false };
    const html = renderToStaticMarkup(<MyAccessBody role={roleView(p, CATALOG, [{ id: 1, name: "Pure Salt", businessSlug: "salt" }])} pages={PRD_PAGES} />);
    expect(text(block(html, "ma-brands")!)).toBe("Brands Salt: Pure Salt Foods: All brands");
    expect(render(staff("viewer", ["salt"]))).not.toContain('data-testid="ma-brands"');
  });
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run "src/app/(modules)/settings" src/lib/pages/settings.test.ts`
Expected: FAIL (no brand fields, no Brands column, no `brands` in RoleView).

- [ ] **Step 3: Read the brand fields**

In `src/app/(modules)/settings/users/person-input.ts`:
- Import: `import { PICK_A_BRAND, UNKNOWN_BRAND, normStaffId, type BrandAccess, type StaffInput } from "@/store/staff";`
- `export type PersonField = "id" | "name" | "role" | "sections" | "businesses" | "brands" | "password";`
- Add:

```ts
export const BRAND_MODE_MESSAGE = "Pick all brands, or some.";
const BRAND_ID = /^\d{1,9}$/;
const MAX_BRAND_TICKS = 2000;

/**
 * The brand list from the form, for the businesses already read: each business has a radio `brands-<slug>` ("all",
 * the default, or "some") and, for "some", tick boxes `brand` = "<slug>:<id>". Ticks under All brands, or for a business
 * not ticked, are ignored. The store checks every id against the catalog and the business again.
 */
export function parseBrands(fd: FormData, businesses: readonly string[] | null): Parsed<BrandAccess> {
  if (businesses === null) return { ok: true, value: null };
  const ticks = fd.getAll("brand");
  if (ticks.length > MAX_BRAND_TICKS || ticks.some((v) => typeof v !== "string")) return { ok: false, error: UNKNOWN_BRAND, field: "brands" };
  const lists: [string, number[]][] = [];
  for (const slug of businesses) {
    const modes = fd.getAll(`brands-${slug}`);
    if (modes.length === 0 || (modes.length === 1 && modes[0] === "all")) continue;
    if (modes.length !== 1 || modes[0] !== "some") return { ok: false, error: BRAND_MODE_MESSAGE, field: "brands" };
    const ids: number[] = [];
    for (const v of ticks as string[]) {
      if (!v.startsWith(`${slug}:`)) continue;
      const raw = v.slice(slug.length + 1);
      if (!BRAND_ID.test(raw)) return { ok: false, error: UNKNOWN_BRAND, field: "brands" };
      ids.push(Number(raw));
    }
    if (ids.length === 0) return { ok: false, error: PICK_A_BRAND, field: "brands" };
    lists.push([slug, [...new Set(ids)]]);
  }
  // fromEntries makes own keys only, whatever the slug text.
  return { ok: true, value: lists.length ? Object.fromEntries(lists) : null };
}
```
- In `parsePersonFields`, replace the final `return { ok: true, value: { ... } };` with:

```ts
  const mine = access === "all" ? null : [...new Set(businesses)];
  const brands = parseBrands(fd, mine);
  if (!brands.ok) return brands;
  return { ok: true, value: { name, role, sections: [...new Set(sections)], businesses: mine, brands: brands.value } };
```

In `src/app/(modules)/settings/users/actions.ts`, import `BRANDS_NEED_BUSINESSES, PICK_A_BRAND, UNKNOWN_BRAND` from `@/store/staff` and add to `STORE_FIELD`:

```ts
  [UNKNOWN_BRAND]: "brands",
  [PICK_A_BRAND]: "brands",
  [BRANDS_NEED_BUSINESSES]: "brands",
```
(No other action change: every action still calls `requireAdmin()` first; the store checks every id.)

- [ ] **Step 4: The brand picker**

In `src/app/(modules)/settings/users/person-form.tsx`:
- Add below `CatalogOption`:

```tsx
export type BrandOption = { id: number; name: string; businessSlug: string; hidden: boolean };

/** The brands a person can be given in one business: its visible ones, plus any hidden one they already have (kept on save). */
export function brandOptions(catalog: readonly BrandOption[], slug: string, mine: readonly number[]): BrandOption[] {
  return catalog.filter((b) => b.businessSlug === slug && (!b.hidden || mine.includes(b.id)));
}

/** A person's saved brand list for one business, or null for all its brands. */
const savedBrands = (person: PersonRow | null, slug: string): number[] | null =>
  person?.brands && Object.hasOwn(person.brands, slug) ? person.brands[slug] : null;

/** Under one ticked business: All brands, or tick boxes of its brands. Nothing when the business has no brands yet
 *  (then it has all its brands). */
function BrandPicker({ business, options, saved }: { business: CatalogOption; options: readonly BrandOption[]; saved: readonly number[] | null }) {
  const [some, setSome] = useState(saved !== null);
  if (options.length === 0) return null;
  return (
    <div role="group" aria-label={`Brands for ${business.name}`} data-field="brands" className="mb-1 ml-8 grid gap-0.5 border-l border-border pl-3 dark:border-input">
      <div className="flex flex-wrap gap-x-2">
        {(["all", "some"] as const).map((v) => (
          <label key={v} className={cn(OPTION_ROW, "items-center")}>
            <input type="radio" name={`brands-${business.slug}`} value={v} checked={(v === "some") === some} onChange={() => setSome(v === "some")} className={TICK} />
            <span>{v === "all" ? "All brands" : "Some brands"}</span>
          </label>
        ))}
      </div>
      {some && (
        <div className="grid gap-x-2 sm:grid-cols-2">
          {options.map((o) => (
            <label key={o.id} className={cn(OPTION_ROW, "items-center")}>
              <input type="checkbox" name="brand" value={`${business.slug}:${o.id}`} defaultChecked={saved?.includes(o.id) ?? false} className={TICK} />
              <span className="min-w-0 break-words">{o.name}{o.hidden && <span className="text-muted-foreground"> (hidden)</span>}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
```
- `PersonForm` gains `brandCatalog: readonly BrandOption[]` in its props and passes it to `PersonFields`.
- `PersonFields` gains `brandCatalog` in its props; add, after `const [some, setSome] = ...`:

```tsx
  const [ticked, setTicked] = useState<readonly string[]>(person?.businesses ?? []);
  const tick = (slug: string, on: boolean) => setTicked((t) => (on ? [...t, slug] : t.filter((x) => x !== slug)));
  const brandsErrorId = useId();
```
- Replace the whole Businesses `<Group>` with:

```tsx
        <Group legend="Businesses" hint={some ? "Under each business you tick, keep All brands or pick some." : undefined} state={state} field="businesses">
          <div className="grid gap-1 sm:grid-cols-2">
            {[{ value: "all", label: "All businesses" }, { value: "some", label: "Some businesses" }].map((o) => (
              <label key={o.value} className={cn(OPTION_ROW, "items-center")}>
                <input type="radio" name="access" value={o.value} checked={(o.value === "some") === some} onChange={() => setSome(o.value === "some")} className={TICK} />
                <span>{o.label}</span>
              </label>
            ))}
          </div>
          {some && (
            options.length === 0 ? (
              <p className={HINT_TEXT}>No businesses yet. Add them in 6.4 Businesses &amp; Brands.</p>
            ) : (
              <div className="grid gap-0.5 rounded-md border border-border p-1 dark:border-input">
                {options.map((b) => {
                  const on = ticked.includes(b.slug);
                  const saved = savedBrands(person, b.slug);
                  return (
                    <div key={b.slug} className="grid">
                      <label className={cn(OPTION_ROW, "items-center")}>
                        <input type="checkbox" name="businesses" value={b.slug} checked={on} onChange={(e) => tick(b.slug, e.currentTarget.checked)} className={TICK} />
                        <span className="min-w-0 break-words">{b.name}{b.hidden && <span className="text-muted-foreground"> (hidden)</span>}</span>
                      </label>
                      {on && <BrandPicker business={b} options={brandOptions(brandCatalog, b.slug, saved ?? [])} saved={saved} />}
                    </div>
                  );
                })}
              </div>
            )
          )}
          <FieldError id={brandsErrorId} state={state} field="brands" />
        </Group>
```

- [ ] **Step 5: The people list**

In `src/app/(modules)/settings/users/users-body.tsx`:
- `import type { BrandAccess } from "@/store/staff";` and `import { PasswordForm, PersonForm, type BrandOption, type CatalogOption } from "./person-form";`
- `PersonRow` gains `brands: BrandAccess;` after `businesses`.
- Add below `businessesText`:

```ts
/** "All brands", "1 brand", "3 brands", or "3 brands + 1 whole business" when some of their businesses have all brands. */
export function brandsText(p: Pick<PersonRow, "businesses" | "brands">): string {
  const lists = p.businesses !== null && p.brands ? p.brands : null;
  if (!lists || Object.keys(lists).length === 0) return "All brands";
  const n = Object.values(lists).reduce((t, ids) => t + ids.length, 0);
  const whole = p.businesses!.filter((s) => !Object.hasOwn(lists, s)).length;
  const brands = `${n} ${n === 1 ? "brand" : "brands"}`;
  return whole === 0 ? brands : `${brands} + ${whole} whole ${whole === 1 ? "business" : "businesses"}`;
}
```
- `UsersBody` props gain `brandCatalog: BrandOption[]`; pass `brandCatalog={brandCatalog}` to both `PersonForm`s.
- Table: add `<TableHead>Brands</TableHead>` after `<TableHead>Businesses</TableHead>`, add `<TableCell className="min-w-28 whitespace-normal">{brandsText(p)}</TableCell>` after the businesses cell, and change the phone keys to `phone={{ title: 1, keys: [0, 2, 3, 4, 5, 6, 7] }}` (update the comment above it to name brands).

In `src/app/(modules)/settings/users/users-content.tsx`:

```tsx
  const rows: PersonRow[] = people.map(({ id, name, role, active, mustChange, sections, businesses, brands }) => ({ id, name, role, active, mustChange, sections, businesses, brands }));
  return (
    <UsersBody
      people={rows}
      requireSignIn={requireSignIn}
      catalog={catalog.businesses.map(({ slug, name, hidden }) => ({ slug, name, hidden }))}
      brandCatalog={catalog.brands.map(({ id, name, businessSlug, hidden }) => ({ id, name, businessSlug, hidden }))}
    />
  );
```

- [ ] **Step 6: 7.3 My Access**

In `src/lib/pages/settings.ts`, extend `RoleView` with:

```ts
  /** A brand-limited person: each of their businesses with its brands ("All brands" where not limited). Absent otherwise. */
  brands?: { business: string; brands: string }[];
```
and replace the staff part of `roleView` (from `const mine = person.businesses;` to the end of the function) with:

```ts
  const mine = person.businesses;
  const view: RoleView = {
    role: person.role === "editor" ? "Editor" : "Viewer",
    text: person.role === "editor"
      ? "You can see the sections below, and upload Excel files and enter data in 6 Data Entry."
      : "You can see the sections below. You cannot upload or edit data.",
    signIn: null,
    changePassword: "/change-password",
    businesses: mine === null ? "All businesses" : catalog.filter((b) => mine.includes(b.slug)).map((b) => b.name).join(", "),
  };
  const limit = mine === null ? null : person.brands;
  if (mine === null || !limit || Object.keys(limit).length === 0) return view;
  const namesOf = (slug: string) =>
    brandCatalog.filter((x) => x.businessSlug === slug && limit[slug].includes(x.id)).map((x) => x.name).join(", ") || "None";
  return {
    ...view,
    brands: catalog.filter((b) => mine.includes(b.slug)).map((b) => ({ business: b.name, brands: Object.hasOwn(limit, b.slug) ? namesOf(b.slug) : "All brands" })),
  };
```
with the signature `export function roleView(person: Person, catalog: readonly { slug: string; name: string }[], brandCatalog: readonly { id: number; name: string; businessSlug: string }[] = []): RoleView {` and its doc comment gaining "`brandCatalog`: the brands, to name a brand-limited person's own."

In `src/app/(modules)/settings/access/my-access.tsx`, right after the Businesses block:

```tsx
          {role.brands && (
            <div data-testid="ma-brands" className="space-y-0.5">
              <p className="text-xs font-semibold text-muted-foreground">Brands</p>
              <ul className="space-y-0.5">
                {role.brands.map((x) => (
                  <li key={x.business} className="text-gray-700 dark:text-foreground">
                    <span className="font-medium">{x.business}:</span> {x.brands}
                  </li>
                ))}
              </ul>
            </div>
          )}
```
and update the file's top comment to "(with a person's businesses and brands and Change password)".

In `src/app/(modules)/settings/access/page.tsx`: `roleView(person, catalog.businesses, catalog.brands)`.

- [ ] **Step 7: Run the tests to see them pass**

Run: `npx vitest run "src/app/(modules)/settings" src/lib/pages/settings.test.ts src/store/staff.test.ts`
Expected: PASS.

- [ ] **Step 8: Mutation proof (admin-only write, ids from the body)**

Back up `src/store/staff.ts`; in `cleanBrands` delete the `businessSlug !== slug` part so the line reads `if (!b) throw new ValidationError(UNKNOWN_BRAND);`; run `npx vitest run "src/app/(modules)/settings/users/actions.test.ts"` (the "SALT:OIL" case must FAIL); restore; PASS. The existing "7.1 actions, called by anyone but the admin" test still proves every action refuses a non-admin; run it and say so.

- [ ] **Step 9: Look at it**

Start the dev server on 3100 the same way Playwright does (or with `npm run dev -- -p 3100` against a temp data folder from `.env.local` rules; never `D:/media-mind-data`), open 7.1, add a person with Some businesses and Some brands at desktop and 375px, light and dark. Fix spacing or contrast issues against the existing form before committing.

- [ ] **Step 10: Types, lint, commit**

Run: `npx tsc --noEmit` and `npx eslint "src/app/(modules)/settings" src/lib/pages/settings.ts src/lib/pages/settings.test.ts`

```bash
git add "src/app/(modules)/settings/users/person-input.ts" "src/app/(modules)/settings/users/actions.ts" "src/app/(modules)/settings/users/person-form.tsx" "src/app/(modules)/settings/users/users-body.tsx" "src/app/(modules)/settings/users/users-content.tsx" "src/app/(modules)/settings/users/actions.test.ts" "src/app/(modules)/settings/users/person-form.test.tsx" "src/app/(modules)/settings/users/users-body.test.tsx" "src/app/(modules)/settings/users/users-content.test.tsx" src/lib/pages/settings.ts src/lib/pages/settings.test.ts "src/app/(modules)/settings/access/my-access.tsx" "src/app/(modules)/settings/access/page.tsx" "src/app/(modules)/settings/access/my-access.test.tsx"
git commit -m "feat(access): 7.1 brand picker per business, brand counts in the people list, brands on My Access" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: End to end on 3100

**Files:**
- Create: `e2e/per-person-brands.spec.ts` (the name sorts after `per-person-access.spec.ts`, which uploads the FY file when it is missing; this spec checks again)

**Interfaces:**
- Consumes: everything above, through the browser; `withE2eStore` (`e2e/ooh-helpers.ts`); `uploadToCard`, `addBusinessesAsNew`, `fileOf`, `publishBtn` (`e2e/helpers.ts`).
- Produces: the regression test for the spec's Playwright line.

- [ ] **Step 1: Write the spec**

```ts
import fs from "node:fs";
import { test, expect, type Browser, type Locator, type Page } from "@playwright/test";
import * as XLSX from "xlsx";
import { addBusinessesAsNew, fileOf, publishBtn, uploadToCard } from "./helpers";
import { withE2eStore } from "./ooh-helpers";
import { hasClientFiles } from "../src/lib/ingest/test-workbooks";
import type { FyRow } from "../src/lib/ingest/readers/fy";
import { fyStartOf } from "../src/lib/manual/rules";
import { fySpendView } from "../src/lib/pages/fy-spend";
import { SESSION_COOKIE, createSession } from "../src/auth/session";
import { getCatalog } from "../src/store/catalog";
import { getActiveData } from "../src/store/datasets";
import { setRequireSignIn } from "../src/store/staff";

// Brands per person, end to end on the e2e server: the admin limits a Viewer to one brand of one business on 7.1, the
// person signs in, sets their own password, and sees only that brand on FY Media Spend, in its Excel download and on
// 7.3 My Access. The admin's own page shows the other brand (the positive control).
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const FY_FILE = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
const PERSON = { id: "E2E-BR1", name: "E2E Brand Viewer", first: "first-Brand-e2e-2031", own: "own-Brand-e2e-2031-x" };

const freshContext = (browser: Browser, baseURL: string | undefined) => browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });

/** Clicks `target` until `shown` is visible: a click before the page has hydrated is lost. */
async function clickUntil(target: Locator, shown: Locator) {
  await expect(async () => {
    if (!(await shown.isVisible())) await target.click({ timeout: 2_000 });
    await expect(shown).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

async function signIn(page: Page, user: string, password: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Staff ID or user name").fill(user);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function fyLoaded(page: Page) {
  await page.goto("/fy-spend");
  await expect(page.getByTestId("fy-table").filter({ visible: true })).toBeVisible({ timeout: 30_000 });
}

/** FY Media Spend as Excel: the Brand column of the brand table, without the total rows. */
async function fyBrands(page: Page): Promise<string[]> {
  await expect(page.getByTestId("download-menu").filter({ visible: true })).toHaveCount(1, { timeout: 30_000 });
  await clickUntil(page.getByTestId("download-menu"), page.getByRole("menu"));
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("menu").getByRole("menuitem", { name: "Excel (.xlsx)" }).click()]);
  const wb = XLSX.read(fs.readFileSync((await dl.path())!));
  const table = wb.SheetNames.find((n) => n !== "Summary")!;
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[table]);
  return [...new Set(rows.map((r) => String(r.Brand ?? "")))].filter((b) => b && b !== "Total");
}

/** A business with at least two visible brands on the FY page: their first brand line is "mine", the second "other". */
let pick: { biz: string; mine: string; other: string } | null = null;

test.beforeAll(async () => {
  test.skip(!hasClientFiles, "client files not present");
});

test.afterAll(async () => {
  await withE2eStore((store) => setRequireSignIn(store, false));
});

test("0. FY data is in; pick a business with two brands; the admin sees both (positive control)", async ({ page }) => {
  test.setTimeout(180_000);
  if (!(await withE2eStore((store) => getActiveData(store, "fy")))) {
    const dialog = await uploadToCard(page, "fy", [fileOf(FY_FILE)]);
    await addBusinessesAsNew(page, dialog.getByTestId("preview-row"));
    await publishBtn(page).click();
    await expect(page.getByText(/^Published 1 file: FY spend/)).toBeVisible();
  }
  pick = await withE2eStore(async (store) => {
    const fy = await getActiveData<FyRow[]>(store, "fy");
    const catalog = await getCatalog(store);
    for (const b of catalog.businesses.filter((x) => !x.hidden)) {
      const view = fySpendView({ rows: fy!.data, fyStart: fyStartOf(fy, new Date()), businessOf: catalog.businessOf, brandOf: catalog.brandOf, business: { slug: b.slug, name: b.name }, media: "All" });
      const lines = view.groups.flatMap((g) => g.lines).filter((l) => {
        const br = catalog.brandOf(l.name);
        return !!br && !br.hidden && br.businessSlug === b.slug;
      });
      if (lines.length >= 2) return { biz: b.name, mine: lines[0].name, other: lines[1].name };
    }
    return null;
  });
  expect(pick, "a business with two brands on the FY page").not.toBeNull();
  await fyLoaded(page);
  const table = page.getByTestId("fy-table");
  await expect(table.getByText(pick!.mine, { exact: true }).first()).toBeVisible();
  await expect(table.getByText(pick!.other, { exact: true }).first()).toBeVisible();
});

test("1-5. the admin limits a Viewer to one brand; they see only that brand on the page, in the download and on My Access", async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const p = pick!;
  const admin = await freshContext(browser, baseURL);
  const { token, expiresAt } = await withE2eStore((store) => createSession(store));
  await admin.addCookies([{ name: SESSION_COOKIE, value: token, url: baseURL!, httpOnly: true, secure: true, sameSite: "Lax", expires: Math.floor(expiresAt.getTime() / 1000) }]);
  const person = await freshContext(browser, baseURL);
  try {
    // 1. 7.1: Add person, Viewer, Media Spend, Some businesses, that business, Some brands, one brand.
    const page = await admin.newPage();
    await page.goto("/settings/users");
    const dialog = page.getByRole("dialog");
    await clickUntil(page.getByRole("button", { name: "Add person" }), dialog);
    await dialog.getByLabel("Staff ID", { exact: true }).fill(PERSON.id);
    await dialog.getByLabel("Name", { exact: true }).fill(PERSON.name);
    await dialog.getByLabel("First password", { exact: true }).fill(PERSON.first);
    await dialog.getByRole("radio", { name: /^Viewer/ }).check();
    await dialog.getByRole("group", { name: "Sections" }).getByRole("checkbox", { name: "Media Spend", exact: true }).check();
    const businesses = dialog.getByRole("group", { name: "Businesses" });
    await businesses.getByRole("radio", { name: "Some businesses", exact: true }).check();
    await businesses.getByRole("checkbox", { name: p.biz, exact: true }).check();
    const brands = businesses.getByRole("group", { name: `Brands for ${p.biz}` });
    await brands.getByRole("radio", { name: "Some brands", exact: true }).check();
    await brands.getByRole("checkbox", { name: p.mine, exact: true }).check();
    await dialog.getByRole("button", { name: "Add person", exact: true }).click();
    await expect(page.getByText(`Added ${PERSON.name}. They set their own password at first sign-in.`)).toBeVisible();
    const row = page.getByTestId("users-table").getByRole("row").filter({ hasText: PERSON.id });
    await expect(row).toContainText(p.biz);
    await expect(row).toContainText("1 brand");

    // 2. The person signs in and sets their own password; they land on their first page.
    const me = await person.newPage();
    await signIn(me, PERSON.id, PERSON.first);
    await expect(me).toHaveURL(/\/change-password$/);
    await me.getByLabel("Current password", { exact: true }).fill(PERSON.first);
    await me.getByLabel("New password", { exact: true }).fill(PERSON.own);
    await me.getByLabel("Repeat new password", { exact: true }).fill(PERSON.own);
    await me.getByRole("button", { name: "Save password" }).click();
    await expect(me).toHaveURL(/\/calendar$/);

    // 3. FY Media Spend: their brand and their business total; never the other brand.
    await fyLoaded(me);
    const table = me.getByTestId("fy-table");
    await expect(table.getByText(p.mine, { exact: true }).first()).toBeVisible();
    await expect(table.getByText(`${p.biz} total`, { exact: true })).toBeVisible();
    await expect(me.getByText(p.other, { exact: true })).toHaveCount(0);

    // 4. The Excel download has only their brand.
    expect(await fyBrands(me)).toEqual([p.mine]);

    // 5. 7.3 My Access names it.
    await me.goto("/settings/access");
    await expect(me.getByTestId("ma-brands")).toContainText(`${p.biz}: ${p.mine}`);
  } finally {
    await admin.close();
    await person.close();
  }
});
```

- [ ] **Step 2: Run it**

Stop any other `next dev` started from this folder first (only processes you started). Then:

Run: `npx playwright test e2e/per-person-access.spec.ts e2e/per-person-brands.spec.ts --project=chromium`
Expected: both specs PASS (the project's setup projects run first). If the client files are missing the specs skip; say so in the report, never claim a pass.

- [ ] **Step 3: Run the full unit suite and types once more**

Run: `npx vitest run` and `npx tsc --noEmit` and `npx eslint src e2e/per-person-brands.spec.ts`
Expected: PASS, no type errors, no lint errors. (The known flaky `samples.test` may need one rerun; say so if it does.)

- [ ] **Step 4: Commit**

```bash
git add e2e/per-person-brands.spec.ts
git commit -m "test(access): end to end, a person limited to one brand sees only that brand" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 5: Controller (not the implementer): live test**

At finish, the controller runs the live test on mm-live 3200 with an on-page subtitle per step (admin limits a person to one brand; the person checks Home, FY Media Spend, Calendar, Billing, ATL and a download), and saves the report in `.spine/` (never committed).
