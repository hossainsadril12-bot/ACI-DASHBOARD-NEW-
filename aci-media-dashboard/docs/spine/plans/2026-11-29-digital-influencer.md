# 2.2 Digital and 2.4 Influencer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build 2.2 Digital Media Performance (USD as uploaded) and 2.4 Influencer Campaign Performance (BDT Mn at the stored USD rate) from the `digital:<slug>` datasets. Also make the digital reader date months from the file's FY instead of a hard-coded FY 2026-27.

**Architecture:**
- **2.2 builder.** `src/lib/pages/digital.ts` turns datasets, catalog lookups, the Business choice and the address parameters into the 2.2 view model.
- **2.4 builder.** `src/lib/pages/influencer.ts` does the same for 2.4, plus the USD rate.
- **Pages.** They read the store and render the view models.
- **Testing.** All rules sit in the builders and are unit-tested, including against his real files.

**Tech Stack:** Next.js 16 App Router with cacheComponents, React 19, TypeScript strict, Tailwind 4, shadcn on base-ui, Vitest, Playwright.

**References:**
- Spec: `docs/spine/specs/2026-11-29-digital-influencer-design.md`.
- Model pages: 3.1 Calendar, 4.x Channel Wise and 2.1 ATL. Use their builders, GET forms, plain-element charts with sr-only text, render tests, and e2e with his real files using the SHOTS option.
- Read `node_modules/next/dist/docs/` before writing Next.js code.

## Global Constraints

- **Copy:** exactly as in the spec. No em or en dashes. The only dash allowed is the single-character "–" for empty values.
- **Currency:**
  - 2.2 is USD only: "$" with en-US grouping, decimals as in the spec.
  - 2.4 is BDT Mn via `formatMn(usd * rate / 1e6)`. CPV and CPM show "৳" with 2 decimals.
  - Round only at display.
- **Short counts:** "1.2K", "3.4M", "1.05B", built by one tested helper.
- **CPV (both pages):** spend of rows with views > 0, divided by total views. "–" when views are 0.
- **Other rates:**
  - CPM = spend ÷ impressions × 1000.
  - CTR = clicks ÷ impressions.
  - CPC = spend ÷ clicks.
  - Each shows "–" when its denominator is 0.
- **Brand names:** `catalog.brandOf(b)?.name ?? b`.
- **Business:** dataset key `digital:<slug>`. The Business filter (`getBusinessChoice()`) keeps only that slug's dataset.
- **Address parameters:** strings only, each validated, with any unknown value falling back.
  - `platform` is one of Meta, YouTube, TikTok or All.
  - `brand` must be a brand in view.
  - `month` must be a month in the data.
  - `tab` must be a platform.
  - `all` must equal "1".
- **Links:** only http(s) URLs are rendered as links, with `target="_blank" rel="noopener noreferrer"`. Anything else renders as text.
- **Look:**
  - Shared components and the existing look.
  - Touch targets of at least 40px.
  - No page sideways scroll at 375px.
  - Tables scroll inside their cards with a sticky header, max height 640px.
  - Platform colours: Meta sky-600, YouTube rose-600, TikTok gray-800.
- **Tests:** only on the in-memory store or the Playwright temp store, never the real data dir or Neon. Expected values in real-file tests and e2e come from his workbook cells or plain sums over `readDigital` output, never from the builders.
- **Security:**
  - The pages are read-only.
  - Text from the file renders as React text only.
  - No new dependency, no new write action.

---

### Task 1: Digital reader months from the file's FY

**File:** `src/lib/ingest/readers/digital.ts` (+ test).

1. Replace the fixed `MONK` map with months computed from an FY start, using `fyMonths(fyStart)` from `src/lib/manual/rules.ts`.
2. Find `fyStart` from the file name. The workbook or reader context should carry it; check `ReaderContext` and how `src/server/ingest.ts` calls the readers, and pass the file name and upload time if they are not already passed. Match "FY_26-27", "FY 26-27", "FY2026-27" or "2026-27" to get 2026. Otherwise use `currentFyStart(now)` in Dhaka.
3. Add a reader warning, so the upload preview shows it: "Months read as FY 2026-27 (from the file name)" or "Months read as FY 2026-27 (from today's date)".
4. Tests:
   - his real Toiletries file (its name holds FY_26-27) gives the same months as today;
   - a synthetic file named without an FY uses the given "now";
   - a name holding FY 27-28 gives 2027-07 and later.
5. Keep the answer-key test meaning.
6. Commit `fix(digital): months from the file's FY, not a fixed 2026-27`.
7. Revised after the final review: a month cell with a year ("Jul'26") gives its own month and year; the FY above is only the fallback for a cell without one, and the warning reads "Months read from the month cells" when no row needed it. The FY helpers now live in `src/lib/fy.ts` (re-exported from `src/lib/manual/rules.ts`).

### Task 2: Builders `src/lib/pages/digital.ts` and `src/lib/pages/influencer.ts` (+ tests), checked against his files

**Interfaces.** These are the implementer's to shape. Follow the spec's page sections and keep every number and text helper in the builders.

**`digitalView`** takes `{ sources: { slug, name, data: DigitalData }[]; brandOf; business; params; rate? }`. It returns:
- `cards`;
- `monthly`: the months, with Meta, YouTube and TikTok USD per month;
- `bars`: by business or by brand, with a title;
- `tables`: for each platform, the columns (from the raw headings), the shown rows, the total row, the count and a `cut` flag;
- the brand and month options;
- `empty`.

**`influencerView`** takes the same sources plus `rate`. It returns `cards`, `monthly`, `brands`, `posts`, and `empty`.

**Formatting helpers:** `shortCount`, `usd(n, decimals)`, `cellFormat(platform, columnIndex, value)`, `safeLink(url)`.

**Tests:**
- Write failing synthetic tests for every rule in the Global Constraints and the spec.
- Write a real-file test: for each of his 3 Digital files, the Spend card and each platform's table total spend equal the plain sum of his sheet's spend column. Read his cells directly with `openWorkbook`. Find the spend column by its heading ("Spent (USD)" or "Cost").

**Finish:** run the tests and `npx tsc --noEmit`. Commit `feat(digital): Digital and Influencer view builders, checked against his files`.

### Task 3: The 2.2 and 2.4 pages

**Files:**
- Rewrite `src/app/(modules)/digital-performance/page.tsx` and `src/app/(modules)/influencer/page.tsx`.
- Add components and render tests.
- Mark 2.2 and 2.4 `built: true` in `nav-items.ts` and its test.
- Move any being-built fixture that uses `/digital-performance` or `/influencer` to `/billing/overview` (card `billing`).
- Add empty-store tests for 2.2 and 2.4 like the 3.1 one ("This page needs the Digital file.", "Upload it" opens `#card-digital`, and a viewer sees no button).

**Pages:**
- **Header** as in the spec, with the Business filter.
- **2.2 controls:** one GET form with the Platform, Brand and Month selects and a "Show" button.
- **2.4 controls:** a segmented Platform control as links.
- **Body:** inside `<Suspense>` after `connection()`. It reads:
  - the active versions whose keys start `digital:`;
  - each version's data;
  - the catalog;
  - `getBusinessChoice()`, `isAdmin()` and `getUsdRate(store)`;
  - the address parameters.
- **Test ids:**
  - 2.2: `dg-card-spend|imp|reach|views|clicks`, `dg-chart-monthly`, `dg-bars`, `dg-table` (with `data-platform`), `dg-total-row`.
  - 2.4: `inf-card-spend|views|imp|eng|clicks`, `inf-chart-monthly`, `inf-bars`, `inf-table`.

**Steps:**
1. Write the registry test first, see it fail, then make it pass.
2. Build the pages.
3. Run tsc, vitest, eslint and `npx playwright test --project=empty-store`.
4. Commit `feat(digital): 2.2 Digital Media Performance and 2.4 Influencer pages`.

### Task 4: Playwright with his 3 Digital files

**File:** create `e2e/digital.spec.ts` in the chromium project.

**Upload:** upload his 3 files the way `e2e/phase2b-upload.spec.ts` does (Digital cards per business). The files are `Toiletries_Business_Digital_Media_Data_FY_26-27.xlsx`, `Hygiene_Business.xlsx` and `Salt_Business.xlsx`.

**Assert:**
- on 2.2, the Spend card equals the sum over his 3 files;
- Platform "Meta" narrows the Spend card to the Meta sum;
- the Meta table's Total spend equals the Meta sum;
- "Show all" shows every Meta row;
- 2.4 lists every row whose Content Type mentions "influenc", sorted by spend, and the Spend card equals their USD sum × the rate ÷ 1e6, compared as formatted text;
- with the Business filter on Salt, 2.2 shows only Salt (reset to All in `finally`);
- at 375×812, `scrollWidth <= 375` on both pages.

**Screenshots:** add `DG_SHOTS=1` screenshots, saved to `process.env.DG_SHOTS_DIR ?? os.tmpdir()/dg-shots`.

**Finish:** run the spec, then the full suite in the background, and report the counts. The known `competitors.spec.ts` Neon timeout is reported, not fixed. Commit `test(digital): his 3 Digital files on 2.2 and 2.4, filters, show all, phone width`.

## After the tasks (controller)

1. Final review, then `next build`.
2. Look at the screenshots.
3. Tick tracker p3-08 and p3-09, and the p3-18 note.
4. Update the flows page.
5. Merge and push. No PR.
