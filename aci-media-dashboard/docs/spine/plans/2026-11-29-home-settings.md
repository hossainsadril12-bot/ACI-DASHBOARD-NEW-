# 1 Home, 7.2 Data Sources and USD rate, 7.3 My Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build the last three Phase 3 pages:

- 1 Home at `/`, a one-page summary built from the same builders as 3.2, 2.1 and 2.2;
- 7.2 Data Sources and USD rate at `/settings`, with the only write on these pages: the admin's USD rate;
- 7.3 My Access at `/settings/access`.

**Architecture:**
- **Builders:** `src/lib/pages/home.ts` shapes Home from `fySpendView`, `atlView` and `digitalView` output, so Home always agrees with those pages. `src/lib/pages/settings.ts` holds the 7.2 row states, the 7.3 role text and the rate validation (zod). They are pure and unit-tested, including against his real FY file.
- **Pages:** they read the store and the address and render the view models.
- **Write:** one server action, `saveUsdRateAction`: `requireAdmin()` first, then zod (a number greater than 50 and less than 500), then `setUsdRate(store, rate)`, then revalidate the layout.

**Tech Stack:** Next.js 16 App Router with cacheComponents, React 19, TypeScript strict, Tailwind 4, shadcn on base-ui, zod, Vitest, Playwright.

**References:**
- Spec: `docs/spine/specs/2026-11-29-home-settings-design.md`, which holds the exact copy.
- Content reference: `docs/page-specs/01-home-atl-digital-influencer.md` section 1 and `docs/page-specs/03-billing-data-entry-settings-global.md` sections 7.2 and 7.3.
- Model pages: 3.2 (`src/app/(modules)/fy-spend/`), 2.1 (`atl/`), 2.2 (`digital-performance/`), 2.4 (`influencer/`, reads `getUsdRate`). Registry: `src/components/shell/nav-items.ts`. Upload card anchors: `id="card-<key>"` on 6.1. Server action pattern: `src/app/(modules)/data-entry/` actions with `requireAdmin` and `toActionError`.
- Read `node_modules/next/dist/docs/` before writing any Next.js code (server actions, forms, `revalidatePath`, `connection`).

## Global Constraints

- **Copy:** exactly as in the spec. No em or en dashes. The only dash used is the single-character "–" for empty or zero values.
- **Numbers:** BDT Mn via `formatMn`. Percents are whole numbers. Short counts via `shortCount` (2.2). Round only at display. Months and dates via `src/lib/month.ts` helpers (no "Sept").
- **No projections:** months come from the data; months not reported are not drawn and never filled.
- **Business:** every Home figure follows `getBusinessChoice()`. Brand names via `catalog.brandOf(b)?.name ?? b`.
- **Agreement:** Home "Spend to date" equals the 3.2 Grand total FY to date for the same business; the TV, Digital, Print and OOH figures equal the 3.2 cards; the ATL snapshot figures equal 2.1's for that category and month; the digital snapshot equals 2.4's BDT conversion at the same rate.
- **Rate:** `DEFAULT_USD_RATE` until the admin saves one. Valid when 50 < rate < 500, at most 2 decimals kept as typed. The store guard in `setUsdRate` stays.
- **Look:** shared components and the existing look; medium colours from `src/lib/channel-colors.ts`; touch targets at least 40px; no page sideways scroll at 375px; tables scroll inside their cards with a sticky header and max height 640px; plain-element charts with sr-only text.
- **Tests:** only the in-memory store or the Playwright temp store, never the real data dir or Neon. Expected values in real-file tests and e2e come from his workbook cells or plain sums over reader output, never from the builders.
- **Security:**
  - `saveUsdRateAction` calls `requireAdmin()` before reading the form, validates with zod, and returns a plain error text, never a stack.
  - A viewer gets no form in the markup at all.
  - No new dependency. No other write.
  - Text from files renders as React text only.

---

### Task 1: Home builder (`src/lib/pages/home.ts`)

1. Write failing synthetic tests for:
   - the header subline (all businesses or the business; reported range; "no months reported");
   - the four cards, including "▲ 12% vs Sep'26", "▼ …", "Latest month" when only one month, TV share "–" when the total is 0;
   - the monthly stacked chart (reported months only, totals, medium order TV, Digital, Print, OOH);
   - bars: "Spend by business" under All, "Top brands" (top 8) under one business;
   - the ATL snapshot: first category in the 2.1 order for the chosen business, latest month with data, rank n of N, "No <category> activity this month.", "No ATL data yet.";
   - the digital snapshot: latest month in the data, businesses in view, BDT Mn at the given rate, short counts, ads live, "No digital data yet.";
   - the brand table: sorted by FY to date, zero cells "–", "new" tag when no last-year figure, % of FY 2025-26.
2. Write a failing real-file test: his FY file (`Asset/xlsx/` CB Media Spent Report, via the FY reader) gives Home "Spend to date" equal to his Grand Total FY-to-date cell, and each medium equal to his medium total cells, read directly from the workbook.
3. Implement by calling `fySpendView`, `atlView` and `digitalView` and shaping their output; no new number rules beyond the share, change and top-N.
4. Run the tests and tsc. Commit `feat(home): Home view builder from the 3.2, 2.1 and 2.2 builders, checked against his FY file`.

### Task 2: 7.2 and 7.3 builders, the USD rate action, and the old Settings move

1. **Find what `/settings` holds today** (sample data card, brands and rivals, alert rules, vendors, TV stations, Excel templates; all on the old Neon pages). Move that page unchanged to `/old-settings` (not in the sidebar, like `/old-home`), keep its actions working there, and point the old e2e specs that open `/settings` for those cards (`competitors`, `digital`, `home`, `performance`, `plan`, `remember-month`, `sample-data`, `settings`, `spend`, `phase1-access` where it means the old cards) at `/old-settings`. Report the list in the commit body.
2. **`src/lib/pages/settings.ts`**, failing tests first:
   - `dataSourceRows(active, registry, catalog)`: one row per file type in the spec order (ATL (TV), Digital, FY spend, Channel cost, Media billing, Activity calendar, OOH bills), with Feeds from the registry `card`, "Now showing: <file> · <date>", "Manual edit · <date>" or "Nothing uploaded yet", the tag, and for ATL and Digital the count of categories or businesses loaded;
   - `roleView(isAdmin)`: the 7.3 role text;
   - `parseRate(form)`: zod; accepts "123", "123.45"; refuses "", "abc", "50", "500", "-1", "1e9", arrays; message "Enter a rate between 50 and 500.".
3. **`saveUsdRateAction`** in `src/app/(modules)/settings/actions.ts` (new file content for the new page): `requireAdmin()`, `parseRate`, `setUsdRate(getStore(), rate)`, `revalidatePath("/", "layout")`, return `{ ok: true, message: "Saved. Digital spend now uses BDT <rate> per USD." }`. Server action tests on the in-memory store: a viewer is refused and the stored rate is unchanged; the admin saves; out-of-range values are refused.
4. Run the tests, tsc, eslint and the old specs you moved (`npx playwright test e2e/settings.spec.ts e2e/sample-data.spec.ts` at least). Commit `feat(settings): 7.2 and 7.3 builders and the admin USD rate action; old Settings moves to /old-settings`.

### Task 3: The Home page

**Files:** rewrite `src/app/(modules)/page.tsx`; components and render tests; `nav-items.ts` 1 Home `built: true` (and its test); move any being-built fixture that uses `/` to `/ooh` (card null).

**Body:** inside `<Suspense>` after `connection()`; reads the active fy, atl and digital versions, the catalog, `getBusinessChoice()`, `isAdmin()` and `getUsdRate(store)`.

**Test ids:** `home-card-spend|month|lastfy|tv`, `home-chart-monthly`, `home-bars`, `home-atl`, `home-digital`, `home-brands`.

**Empty:** no FY data shows `NoDataYet` (file "CB Media Spent Report", card `fy`) in place of the cards, chart, bars and table; the ATL and Digital snapshots still show when their data exists. Add the empty-store test.

Run tsc, vitest, eslint and `npx playwright test --project=empty-store`. Commit `feat(home): 1 Home page`.

### Task 4: The 7.2 and 7.3 pages

**Files:** `src/app/(modules)/settings/page.tsx` (7.2), `src/app/(modules)/settings/access/page.tsx` (7.3), a small client form for the rate (`useActionState`, number field "BDT per 1 USD", step 0.01, "Save rate", the message under the field with `aria-live`); render tests; `nav-items.ts` 7.3 `built: true`; move any being-built fixture off `/settings/access` to `/ooh`.

**Test ids:** `ds-row-<card>`, `ds-rate`, `ds-rate-form`, `ma-role`, `ma-sections`.

**7.2:** each row links to `/data-entry#card-<key>` for the admin only. The viewer sees the rate as text and no form.
**7.3:** role card, sections card (tags for every PRD page from the registry, all open), the note.

Run tsc, vitest, eslint and the empty-store project (7.2 rows read "Nothing uploaded yet"; 7.3 shows Admin). Commit `feat(settings): 7.2 Data Sources and USD rate, 7.3 My Access`.

### Task 5: Playwright with his files

**File:** create `e2e/home-settings.spec.ts` (chromium project). Upload his FY file, one ATL file and the Toiletries Digital file the way `e2e/phase2b-upload.spec.ts` does.

**Assert:**
- the Home cards match 3.2's cards and Grand total (read from the 3.2 page after the same upload, and from his cells);
- the ATL snapshot names the first category of the 2.1 overview;
- the admin changes the rate on 7.2 to 110, 2.4 Spend changes to the USD sum × 110 ÷ 1e6 (formatted), then the rate is restored in `finally`;
- an out-of-range rate shows "Enter a rate between 50 and 500.";
- a viewer (signed out) sees no rate field on 7.2 and "Viewer" on 7.3;
- at 375×812, `scrollWidth <= 375` on Home, 7.2 and 7.3.

**Screenshots:** `HS_SHOTS=1` to `process.env.HS_SHOTS_DIR ?? os.tmpdir()/hs-shots`.

**Finish:** run the spec, then the full suite in the background, and report the counts. Known old flaky specs are reported, not fixed. Commit `test(home): his files on Home, 7.2 rate change and 7.3, phone width`.

## After the tasks (controller)

- Final review, then `next build`.
- Look at the screenshots.
- Tick tracker p3-14 and p3-16.
- Update the flows page.
- Merge and push; no PR.
