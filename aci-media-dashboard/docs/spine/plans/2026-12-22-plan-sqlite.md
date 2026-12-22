# Plan on SQLite, old pages and Neon removed: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move /plan to the SQLite store, starting empty, and remove every page, route and package that still needs Neon.

**Architecture:** Pure plan figures and constants in `src/lib/plan.ts` (safe for the browser), all reads and writes behind `src/store/plan.ts`. The page and its actions use only those two. The old code is deleted after nothing kept imports it.

**Tech Stack:** Next.js 16.4.6 App Router, React 19, TypeScript, Drizzle SQLite + @libsql/client, Vitest, Playwright.

## Global Constraints

- Spec: `docs/spine/specs/2026-12-22-plan-sqlite-design.md`. It wins over this plan where they differ.
- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code (AGENTS.md).
- Work only in this worktree (`.../worktrees/plan-sqlite/aci-media-dashboard`). Never build, run or edit in another worktree. Never touch `D:/media-mind-data` or `D:/media-mind-demo`. Never contact Neon. Never create or print `.env.local`.
- Tests use `createTestStore()` (in memory) or the Playwright temp store on port 3100 only. Never start anything on 3005 or 3007.
- Never commit `.spine/`, `src/.spine/`, `.claude/`, `test-results`, `playwright-report`. Stage files by name, never `git add -A`. No bare `git stash`, no `git checkout --` to undo a mutation (restore from a copy).
- Every commit message ends with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Screen text: short plain English, no em dashes.
- Security (security-standard section 1): "Every route is authenticated and authorised on the server"; "Parameterised queries only"; "Input is validated on the server, and the database enforces key invariants itself"; "Tests never touch production"; "No secrets in code". Every permission guard gets a mutation proof.
- Money is whole taka in the store; the FY data is in BDT Mn.

---

### Task 1: Plan tables and store functions

**Files:**
- Create: `src/lib/plan.ts`, `src/lib/plan.test.ts`, `src/store/plan.ts`, `src/store/plan.test.ts`
- Modify: `src/store/schema.ts` (append the four tables)
- Create: `drizzle-store/0007_*.sql` with `npm run db:store:generate`, then append the triggers by hand

**Interfaces:**
- Consumes: `getCatalog(store)` (`src/store/catalog.ts`), `getActiveData<FyRow[]>(store, "fy")` (`src/store/datasets.ts`), `fyStartOf` (`src/lib/manual/rules.ts`), `fyMonths` (`src/lib/fy.ts`), `saveTx` (`src/server/save-tx.ts`), `budgetStatus`, `prorateByMonth` (`src/lib/rules.ts`), `isIsoDate`, `isMonth`, `monthBounds` (`src/lib/month.ts`), `ValidationError` (`src/server/errors.ts`).
- Produces, `src/lib/plan.ts`:
```ts
import { fyMonths } from "@/lib/fy";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { fyStartOf } from "@/lib/manual/rules";
import { budgetStatus, type BudgetLevel } from "@/lib/rules";

// Plan (/plan): the fixed lists, the shapes the page draws and the pure figures. Safe for the browser: no store.

export const PLAN_CHANNELS = [
  { code: "TV", name: "TV" },
  { code: "PRESS", name: "Press" },
  { code: "RADIO", name: "Radio" },
  { code: "OOH", name: "OOH" },
  { code: "DIGITAL", name: "Digital" },
  { code: "META", name: "Meta" },
  { code: "YOUTUBE", name: "YouTube" },
  { code: "TIKTOK", name: "TikTok" },
] as const;
export type PlanChannel = (typeof PLAN_CHANNELS)[number]["code"];

export const CAMPAIGN_STATUSES = ["planned", "live", "done"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export type CampaignInput = {
  brandId: number; name: string; startDate: string; endDate: string; status: CampaignStatus; notes?: string | null;
  lines: { channel: PlanChannel; plannedAmount: number }[];
};
export type CampaignView = {
  id: number; brandId: number; brandName: string; name: string; startDate: string; endDate: string;
  status: CampaignStatus; notes: string | null; updatedAt: string; total: number;
  lines: { code: PlanChannel; name: string; plannedAmount: number }[];
};
/** "no-spend": there is a budget, but the FY file has no figure for the month yet. */
export type PlanLevel = BudgetLevel | "no-spend";
export type BudgetRow = {
  brandId: number; brandName: string; budget: number | null; reason: string | null; planned: number;
  /** null = unknown (no FY data, another FY, or a month not reported yet). Never shown as 0. */
  actual: number | null; level: PlanLevel; pct: number | null; plannedOverBudget: boolean;
};

type FyActive = { label: string; summary: Record<string, unknown>; data: FyRow[] };

/** Taka spent per brand id in one month, from the active FY data. null when the data says nothing about that month. */
export function fySpendByBrand(active: FyActive | null, month: string, brandIdOf: (name: string) => number | null, now: Date): Map<number, number> | null {
  if (!active) return null;
  const i = fyMonths(fyStartOf(active, now)).indexOf(month);
  if (i < 0 || !active.data.some((r) => r.m.slice(i).some((x) => x))) return null;
  const mn = new Map<number, number>();
  for (const r of active.data) {
    const id = brandIdOf(r.b);
    if (id !== null) mn.set(id, (mn.get(id) ?? 0) + (r.m[i] ?? 0));
  }
  return new Map([...mn].map(([id, v]) => [id, Math.round(v * 1_000_000)]));
}

/** Budget against spend; unknown spend never reads as "On track". */
export function planStatus(actual: number | null, budget: number | null): { pct: number | null; level: PlanLevel } {
  if (actual === null && budget) return { pct: null, level: "no-spend" };
  return budgetStatus(actual ?? 0, budget);
}
```
- Produces, `src/store/plan.ts`:
```ts
export type PlanData = { brands: { id: number; name: string }[]; brandId: number | undefined; campaigns: CampaignView[]; rows: BudgetRow[] };
/** Everything the page shows for one month. An unknown or hidden brandId means all brands. */
export function getPlan(store: Store, q: { month: string; brandId?: number; now?: Date }): Promise<PlanData>;
export function createCampaign(store: Store, input: CampaignInput): Promise<{ id: number }>;
export function updateCampaign(store: Store, id: number, input: CampaignInput): Promise<void>;
export function deleteCampaign(store: Store, id: number): Promise<void>;
export function setBudget(store: Store, input: { brandId: number; month: string; amount: number; reason: string }): Promise<void>;
```

- [ ] **Step 1: Write the failing tests**

`src/lib/plan.test.ts` covers `fySpendByBrand` and `planStatus`: no data gives null; a month outside the FY gives null; a month after the last reported month gives null; a zero month before a reported one gives 0, not null; two rows of one brand (TV and Digital) add up; 1.25 Mn becomes 1250000; a brand name not on the list is left out; `planStatus(null, 100)` is `no-spend`; `planStatus(null, null)` is `no-budget`; 89, 90 and 100 of 100 are ok, orange, red. Use an active value of `{ label: "FY spend, FY 2026-27", summary: { fyStart: 2026 }, data: [{ biz: "Toiletries", b: "Savlon Soap", med: "TV", m: [1.25, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0], py: 0 }] }`.

`src/store/plan.test.ts` ports every case of `src/server/plan.test.ts` to the store (make the brands with `createBusiness` and `createBrand`, publish FY data with `publishVersion`) and adds:
  - hidden brand, and brand of a hidden business: not in `brands`, `campaigns` or `rows`; back after it is shown again
  - `getPlan` with a hidden or unknown `brandId` gives all brands and `brandId: undefined`
  - `setBudget` twice: one budget, the latest reason in the row, both reasons in `plan_change` in order
  - `plan_change` refuses UPDATE and DELETE (raw SQL through `store.$client`)
  - the tables refuse a bad status, an unknown channel, a negative amount, an end before the start and an unknown brand id by raw SQL
  - a failed update (unknown brand) leaves the campaign and its lines as they were
  - refusals: wrong types (`name: 5`, `lines: null`, `brandId: "1"`), a name over 120 characters, notes over 500, a reason over 200, an amount over 1,000,000,000,000, a campaign longer than 1,096 days, the same channel twice

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/lib/plan.test.ts src/store/plan.test.ts`
Expected: FAIL, the modules do not exist.

- [ ] **Step 3: Add the tables to `src/store/schema.ts`**

```ts
/** Plan (/plan): one campaign of one brand. Dates are "YYYY-MM-DD". */
export const planCampaign = sqliteTable(
  "plan_campaign",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    brandId: integer("brand_id").notNull().references(() => brand.id),
    name: text("name").notNull(),
    startDate: text("start_date").notNull(),
    endDate: text("end_date").notNull(),
    status: text("status", { enum: ["planned", "live", "done"] }).notNull(),
    notes: text("notes"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [
    index("plan_campaign_dates_idx").on(t.startDate, t.endDate),
    check("plan_campaign_name_length", sql`length(${t.name}) BETWEEN 1 AND 120`),
    check("plan_campaign_status_valid", sql`${t.status} IN ('planned', 'live', 'done')`),
    check("plan_campaign_dates_valid", sql`${t.startDate} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND ${t.endDate} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND ${t.endDate} >= ${t.startDate}`),
  ],
);

/** A campaign's planned cost per channel, whole taka. The channel codes are PLAN_CHANNELS in src/lib/plan.ts. */
export const planCampaignLine = sqliteTable(
  "plan_campaign_line",
  {
    campaignId: integer("campaign_id").notNull().references(() => planCampaign.id),
    channel: text("channel").notNull(),
    amount: integer("amount").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.campaignId, t.channel] }),
    check("plan_campaign_line_channel_valid", sql`${t.channel} IN ('TV', 'PRESS', 'RADIO', 'OOH', 'DIGITAL', 'META', 'YOUTUBE', 'TIKTOK')`),
    check("plan_campaign_line_amount_valid", sql`typeof(${t.amount}) = 'integer' AND ${t.amount} >= 0`),
  ],
);

/** A brand's budget for one month ("YYYY-MM"), whole taka, with the reason for its latest change. */
export const planBudget = sqliteTable(
  "plan_budget",
  {
    brandId: integer("brand_id").notNull().references(() => brand.id),
    month: text("month").notNull(),
    amount: integer("amount").notNull(),
    reason: text("reason").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [
    primaryKey({ columns: [t.brandId, t.month] }),
    check("plan_budget_month_valid", sql`${t.month} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'`),
    check("plan_budget_amount_valid", sql`typeof(${t.amount}) = 'integer' AND ${t.amount} >= 0`),
    check("plan_budget_reason_length", sql`length(${t.reason}) BETWEEN 1 AND 200`),
  ],
);

/** Every campaign and budget change. Append-only (triggers in the migration), like the Upload History. */
export const planChange = sqliteTable("plan_change", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  entity: text("entity", { enum: ["campaign", "budget"] }).notNull(),
  /** The campaign id, or "<brand id>:<month>" for a budget. */
  entityKey: text("entity_key").notNull(),
  action: text("action", { enum: ["create", "update", "delete"] }).notNull(),
  before: text("before", { mode: "json" }).$type<unknown>(),
  after: text("after", { mode: "json" }).$type<unknown>(),
  reason: text("reason"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
});
```

Run `npm run db:store:generate`, then append to the new SQL file, after a `--> statement-breakpoint` line:

```sql
CREATE TRIGGER `plan_change_no_update` BEFORE UPDATE ON `plan_change`
BEGIN SELECT RAISE(ABORT, 'The Plan change log cannot be changed.'); END;
--> statement-breakpoint
CREATE TRIGGER `plan_change_no_delete` BEFORE DELETE ON `plan_change`
BEGIN SELECT RAISE(ABORT, 'The Plan change log cannot be deleted.'); END;
```

- [ ] **Step 4: Write `src/lib/plan.ts` (as above) and `src/store/plan.ts`**

Rules for `src/store/plan.ts`:
  - One `checkCampaign(input)` checks shape and types first (the input comes from the browser), trims and collapses the name, then the limits listed in Step 1. Every refusal is a `ValidationError` with a plain sentence; keep the old messages where one exists ("Campaign name is required", "End date is before start date", "Add at least one channel with a planned amount", "Planned amounts must be whole taka, 0 or more", "Each channel can appear only once", "A reason is required for budget changes").
  - Each write runs in one `saveTx`: read the row before, check the brand exists, write the campaign and its lines, add one `plan_change` row with before and after. Delete the lines before the campaign.
  - `getPlan` reads the catalog once, keeps the brands where neither the brand nor its business is hidden (sorted by name), then the campaigns overlapping the month, their lines, the month's budgets and the FY data. Planned money uses `prorateByMonth(...)[month] ?? 0`. Lines come in PLAN_CHANNELS order. Campaigns are sorted by start date, then id.

- [ ] **Step 5: Run the tests, then the whole suite, tsc and eslint**

Run: `npx vitest run src/lib/plan.test.ts src/store/plan.test.ts` then `npm test`, `npx tsc --noEmit`, `npx eslint src/lib/plan.ts src/store`
Expected: PASS. A test elsewhere that lists the store's tables or migrations may need the new ones.

- [ ] **Step 6: Commit** `feat(plan): campaigns, budgets and a change log in the SQLite store`

---

### Task 2: The Plan page and Quick actions on the new store

**Files:**
- Modify: `src/app/(modules)/plan/actions.ts`, `page.tsx`, `plan-board.tsx`, `campaign-dialog.tsx`, `budget-panel.tsx`, `plan-board.test.tsx`
- Create: `src/app/(modules)/plan/budget-panel.test.tsx`, `src/app/(modules)/plan/actions.test.ts`, `src/components/shell/quick-actions.test.tsx` (or extend the sidebar test that already covers it)
- Modify: `src/components/shell/quick-actions.tsx`, `src/lib/view-cookies.ts`

**Interfaces:**
- Consumes: everything Task 1 produces, `getStore()`, `requireAdmin()`, `isAdmin()`.
- Produces: `saveCampaignAction(id: number | null, input: CampaignInput)`, `deleteCampaignAction(id: number)`, `setBudgetAction(prev, formData)`: the same names and returns as today.

- [ ] **Step 1: Write the failing tests**
  - `actions.test.ts` (mock `next/headers`, `next/cache` and `@/store/client` as `src/auth/guard-every-action.test.ts` does): a visitor, a viewer and an editor are refused by all three and no table changes; the admin's save, edit, delete and budget change land in the store. Mutation proof: remove `requireAdmin()` from each action in a copy and see the test fail.
  - `budget-panel.test.tsx`: unknown spend shows "–" and "No spend data yet"; the reason shows; a budgeted brand at 95% shows "Near limit"; a visitor sees no form.
  - `plan-board.test.tsx`: update the fixtures; the list has an "Updated" column and no "Source"; with no brands the empty state links to `/businesses`, and to nothing for a visitor.
  - Quick actions: exactly New campaign, Upload data and Manual entry, with their three addresses; no "bill", no "spend entry", no download.
- [ ] **Step 2: Run them and see them fail**
- [ ] **Step 3: Make the change**
  - `actions.ts`: `getStore()` in place of `getDb()`, functions from `@/store/plan`, `revalidatePath("/plan")` only. `requireAdmin()` stays the first line of each.
  - `page.tsx`: one `getPlan` call and `isAdmin()`. Remove UploadPanel and the old imports. `FilterBar` gets `plan.brands` and `plan.brandId`.
  - `campaign-dialog.tsx`: the channel options are PLAN_CHANNELS (value = code); a new line starts on the first channel not used yet; "Add channel" is off when all eight are used.
  - `plan-board.tsx`: types from `@/lib/plan`; `CHANNEL_COLORS` keys are the same codes.
  - `budget-panel.tsx`: a "Reason" column after Budget; the note reads "Planned cost is split across months by campaign days. Actual spend comes from 3.2 FY Media Spend. Used % compares actual spend with budget."
  - `quick-actions.tsx`: the three links, icons `CalendarPlus`, `Upload`, `Keyboard` (or the icons the app already uses for those pages), the label "Create" becomes "Go to". Remove `downloadBills`.
  - `view-cookies.ts`: `BRAND_COOKIE = "aci-plan-brand"`, with a comment saying why (the old cookie held ids of the old database).
  - Keep the look: the same classes, spacing and dark-mode pairs. Phone: a control is at least 44 px high, as on the other pages.
- [ ] **Step 4: Run the tests, `npm test`, tsc, eslint**. Old modules still exist and still compile.
- [ ] **Step 5: Commit** `feat(plan): the Plan page and Quick actions run on the SQLite store`

---

### Task 3: Remove the old pages, Neon and what only they used

**Files:**
- Delete: `src/app/(modules)/old-home`, `old-settings`, `spend`, `performance`, `digital`, `competitors`, `uploads`; `src/app/(modules)/billing/page.tsx`, `actions.ts`, `bills-table.tsx`, `chips.tsx` (keep `billing-controls.tsx`, `billing-parts.tsx` and the four sub-pages); `src/app/api/export`, `api/templates`, `api/samples`; `src/db`; `src/server/appliers` and `src/server/` `billing`, `competitors`, `digital`, `export`, `filters`, `home`, `lookups`, `master-data`, `performance`, `plan`, `samples`, `spend`, `uploads` with their tests; `src/lib/upload`; `drizzle`; `drizzle.config.ts`; `neon.ts`; `demo/live-demo.spec.ts` and its own helpers; `playwright.demo.config.ts`
- Delete the specs that test only old pages: `e2e/billing`, `competitors`, `digital`, `export`, `home`, `performance`, `sample-data`, `settings`, `spend` (`.spec.ts`)
- Modify: `src/instrumentation.ts`, `src/proxy.ts`, `src/proxy.test.ts`, `src/components/shell/nav-items.ts`, `nav-items.test.ts`, `top-bar.tsx`, `src/auth/guard-actions.test.ts`, `guard-every-action.test.ts`, `access.test.ts`, `src/app/api/access-routes.test.ts`, `src/server/route-access.test.ts`, `e2e/global-setup.ts`, `global-teardown.ts`, `playwright.demo3.config.ts`, `demo/demo3-config.test.ts`, `package.json`, `package-lock.json`, `.env.example`, `README.md` (both), `vitest`/`eslint` config where they name removed paths

**Interfaces:**
- Consumes: nothing old. Produces: an app with no Neon.

- [ ] **Step 1: Before deleting, read each file's importers** (`grep -rn`). A helper a kept page imports stays. List every deleted shared component or lib file in the report with the search that shows nothing uses it (candidates: `components/data/` `upload-panel`, `bar-list`, `card-link`, `row-actions`, `source-tag`; `lib/bill-status`, `lib/sample`; in `lib/rules` the bill-age and cost-per-1000 parts and the settable limits; `isUniqueViolation`).
- [ ] **Step 2: Move the guard tests first.** `guard-every-action.test.ts`: drop the `@/db/client` mock and the page-read set (its one action, `billHistoryAction`, is gone), set the count to the new exact number of actions, keep every person case. `guard-actions.test.ts`: whatever it proves that the every-action test does not moves to kept actions; if nothing is left, delete it and say so. `access-routes.test.ts`: drop only the four removed routes. Mutation proof: with `requireAdmin()` out of one kept action, the every-action test fails.
- [ ] **Step 3: Delete and rewire.** `proxy.ts`: `VIEW_PATHS` holds `/plan` only and the Competitors rule goes. `nav-items.ts`: `OLD_PAGE_TITLES` goes; the breadcrumb still says "Plan" on /plan. `instrumentation.ts` runs only `assertStoreEnv`. `global-setup.ts` and `global-teardown.ts` keep only the temp store parts. `playwright.demo3.config.ts` needs no Neon setting.
- [ ] **Step 4: Packages.** `npm uninstall @neon/config @neon/env @neondatabase/serverless ws @types/ws @electric-sql/pglite` after checking no other use. Remove the scripts `db:generate`, `db:setup`, `demo`. Change no other version.
- [ ] **Step 5: Prove it.** With `DATABASE_URL` and `NEON_*` unset: `npm test`, `npx tsc --noEmit`, `npx eslint .`, and `rm -rf .next && npx next build` in this worktree with `MEDIA_MIND_DATA_DIR` on a new temp folder. `git grep -niE "neon|@/db|DATABASE_URL|pglite"` finds only dated docs.
- [ ] **Step 6: Commit** `feat!: remove the old pages and Neon`

---

### Task 4: E2E on the new shape

**Files:**
- Rewrite: `e2e/plan.spec.ts`, `e2e/quick-actions.spec.ts`, `e2e/remember-month.spec.ts`
- Modify: `e2e/mobile.spec.ts`, `e2e/page-motion.spec.ts`, `e2e/phase1-access.spec.ts`, `e2e/table-search.spec.ts`, and any other spec the run shows still leaning on a removed page

**Interfaces:** consumes the running app only.

- [ ] **Step 1: `plan.spec.ts`**: make the brand in Businesses & Brands and enter its FY spend through Manual Entry (the helpers in `manual-entry.spec.ts`), then: add a campaign over two months, see it in all three views, the split planned cost, set a budget with a reason, see the reason, the real spend and the status, edit, delete. A visitor sees the page with no form and no Add campaign. An empty month shows "No campaigns this month". Use 2031 dates only.
- [ ] **Step 2: `quick-actions.spec.ts`**: the three items; New campaign opens the dialog and cleans the address; the other two land on their tabs. `remember-month.spec.ts`: Plan keeps its month and brand over a refresh and a menu click.
- [ ] **Step 3: The other specs.** Move each check that ran on a removed page to a kept page that shows the same behaviour (old /billing to /billing/sheet, /competitors to /plan). Never drop a check only because its page went: if it has no kept page, say so in the report. `phase1-access.spec.ts` also checks that each removed address gives 404 and no error page.
- [ ] **Step 4: Run the whole suite** with no `.env.local` in this worktree: `npx playwright test`. Expected: PASS. Compare any failure with main before calling it old.
- [ ] **Step 5: Commit** `test(e2e): Plan, Quick actions and access on the new store`
