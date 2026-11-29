# 4 Channel Wise Spend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build 4.1 Electronic Media, 4.2 Digital Media and 4.3 Press & Radio as one shared layout from the `channel` dataset. The totals match his Channel Cost sheets.

**Architecture:**
- A pure builder `src/lib/pages/channel.ts` turns one sheet (`elec`, `dig` or `press`), the FY start, the version date and the row filter into a view model. All rules are unit-tested there, including against his real file.
- One shared server component `src/app/(modules)/channel/channel-page.tsx` renders it, and the three route files pass their sheet key.

**Tech Stack:** Next.js 16 App Router (cacheComponents: `await connection()` before reading store, cookies, searchParams or `new Date()`, all inside `<Suspense>`), React 19, TypeScript strict, Tailwind 4, shadcn on base-ui, Vitest, Playwright.

Spec: `docs/spine/specs/2026-11-29-channel-wise-design.md` (exact copy). Model pages to copy patterns from:
- 3.2 FY Media Spend: `src/lib/pages/fy-spend.ts`, `src/app/(modules)/fy-spend/`, `e2e/fy-spend.spec.ts`;
- 3.1 Calendar: `src/lib/pages/calendar.ts`, `src/app/(modules)/calendar/spend-chart.tsx`, `e2e/calendar.spec.ts`.

Shared helpers to reuse:
- `src/lib/pages/numbers.ts` (`r6`, `tidy`, `sum`);
- `formatMn` (fy-spend);
- `fyStartOf`, `fyMonthLabels`, `fyName` (`src/lib/manual/rules.ts`).

Read `node_modules/next/dist/docs/` before Next.js code (AGENTS.md).

## Global Constraints

- **Copy:** exactly as in the spec's Page section. The unit in cards and charts is "BDT Mn". Ranges use "to", never a dash. The only dash allowed is the single-character "–" for zero cells and "no top row". No other em or en dashes.
- **Numbers:**
  - Table cells are whole BDT with en-US grouping (`Math.round`). "In Million", chart and cards are 2-decimal Mn via `formatMn`.
  - The "%" column has 1 decimal. Contribution and change % are whole numbers.
  - Values keep their stored precision and are rounded only at display.
- **FY:** from `fyStartOf(active, now)`. Never hard-code a year. A month not reported yet is a blank cell and is absent from the chart. No projections.
- **Rows:** his sheet order. Names exactly as stored.
- **Address parameter:** `rows` is "spend", or else means all.
- **Look:**
  - Shared components and the existing look.
  - Touch targets of at least 40px.
  - No page sideways scroll at 375px; tables and charts scroll inside their cards.
  - The tint uses the accent like 3.2.
  - The "updated" date is the active version's `createdAt` in Dhaka ("11 Nov 2026").
- **Tests:** only on the in-memory store or the Playwright temp store. Never the real data dir, never Neon. Expected values in real-file tests and e2e come from his workbook cells or plain sums over `readChannel` rows, never from the builder.
- **Security:** read-only page; the address parameter is allowlisted; no new write action, no new dependency, no secrets; names render as React text only.

## Builder interface

```ts
import type { ChannelSheet } from "@/lib/ingest/readers/channel";
export type ChannelKey = "elec" | "dig" | "press";
export const CHANNEL_PAGES: Record<ChannelKey, { code: string; title: string; href: string; sub: string; noun: string; plural: string }>;
// elec: "4.1", "Electronic Media", "/channel/electronic", "TV spend by channel", "Channel", "Channels"
// dig: "4.2", "Digital Media", "/channel/digital", "Digital spend by platform", "Platform", "Platforms"
// press: "4.3", "Press & Radio", "/channel/press-radio", "Newspaper and radio spend by name", "Newspaper / station", "Newspapers / stations"
export function parseRowsParam(v: unknown): "all" | "spend";
export function formatBdt(n: number): string; // whole BDT en-US, "" never: 0 -> "0" (the page shows "–" itself)
export type ChannelView = {
  fyLabel: string; monthLabels: string[]; reported: number; lastLabel: string | null; prevLabel: string | null;
  listed: number; withSpend: number;
  cards: { fytd: number; last: number | null; changePct: number | null; top: { name: string; total: number; share: number } | null };
  rows: { sl: string; name: string; m: (number | null)[]; total: number; pct: number; mn: number }[]; // after the rows filter; m null = not reported
  totals: { m: (number | null)[]; total: number };
  contribution: (number | null)[];   // whole %, null = not reported
  maxCell: number;                   // biggest month cell in the shown rows
  chart: { label: string; value: number }[];                 // reported months
  share: { name: string; value: number; pct: number }[];     // rows with spend, biggest first
  footnote: { name: string; sum: number; sheetTotal: number | null }[];
  empty: boolean;                    // the sheet has no rows
};
export function channelView(input: { sheet: ChannelSheet; fyStart: number; rows: "all" | "spend" }): ChannelView;
```

Rules:
- `reported` counts up to the last month with any non-zero value in this sheet.
- `changePct` = `Math.round((last - prev) / prev * 100)`, or null when there is no earlier month or it is 0. Use the same sign-and-negative-zero care as the calendar's `pct1`.
- `pct` = row total ÷ FY total × 100, to 1 decimal.
- `contribution[i]` = month total ÷ FY total × 100, rounded.
- The cards, chart, share and footnote use all rows, regardless of the rows filter. Only `rows`, `totals`, `contribution` and `maxCell` follow the filter.

---

### Task 1: Pure builder `src/lib/pages/channel.ts` (+ test), checked against his real file

- [ ] Write failing synthetic tests for every rule above: reported months and blank cells, cards (change ▲▼ null, top, no spend), %, contribution, the filter, chart and share order, footnote, `parseRowsParam`, `formatBdt`, and the empty sheet.
- [ ] Write the failing real-file test with `Channel_Cost_26-27_Nov26_Updated_V5_11.11.26.xlsx`. For each sheet ("Electronic", "Digital", "Press & Radio"), read his cells directly with `openWorkbook`:
  - each row's month cells (columns 3 to 14), and his "Total" row;
  - assert the builder's `totals.m` and `totals.total` equal his Total row's month cells and month sum, as `formatBdt` text;
  - assert every row's `total` equals the sum of its month cells.
  - Where his own Total column (15) differs, assert the footnote names that row. The page follows the months.
- [ ] Implement and make the tests pass. Run `npx vitest run src/lib/pages/channel.test.ts` and `npx tsc --noEmit`.
- [ ] Commit `feat(channel): Channel Wise view builder, checked against his Channel Cost sheets`.

### Task 2: The shared page and the three routes

**Files:**
- create `src/app/(modules)/channel/channel-page.tsx`, `channel-charts.tsx`, `channel-table.tsx` (+ render tests in the style of `calendar/gantt.test.tsx`);
- rewrite `src/app/(modules)/channel/{electronic,digital,press-radio}/page.tsx` to render `<ChannelPage sheetKey="elec|dig|press" searchParams={...} />` with metadata titles "Electronic Media", "Digital Media", "Press & Radio";
- set 4.1 to 4.3 `built: true` in `src/components/shell/nav-items.ts` and update its test (the built list gains "4.1", "4.2", "4.3");
- in `e2e/phase3-shell.spec.ts`, add a 4.1 empty-state test like the 3.1 one ("This page needs the Channel Cost file.", "Upload it" opens `#card-channel` in the viewport, a viewer sees no button). Check whether any being-built fixture uses a channel page and, if so, move it to `/atl`.

**Page:**
- Header as in the spec, with no BusinessFilter. The rows switch is `SegmentedLinks` (`aria-label="Rows shown"`) wrapped `max-w-full overflow-x-auto [&_a]:h-10`. The counts in its labels come from `listed` and `withSpend`.
- The body sits in `<Suspense>` after `connection()`. No data gives `NoDataYet fileName="Channel Cost" card="channel"`. An empty sheet gives the spec's `EmptyState`. Otherwise show the cards (testids `ch-card-fytd|last|count|top`), the two chart cards (`ch-chart-monthly`, `ch-chart-share`), and the table (`ch-table`, total row `ch-total-row`, contribution row `ch-contribution-row`).
- Sticky SL and name columns. Tooltips via `title`. Screen-reader text on the chart columns and share bars, as on 3.1.
- **Steps:** registry test first (red, then green). Build. Run tsc, vitest, eslint, and `npx playwright test --project=empty-store` (no dev server on 3000; Playwright uses 3100). Commit `feat(channel): 4.1 to 4.3 Channel Wise pages with cards, charts and the sheet-style table`.

### Task 3: Playwright with his real Channel Cost file

Create `e2e/channel.spec.ts` (chromium project). Upload `Channel_Cost_26-27_Nov26_Updated_V5_11.11.26.xlsx` the way `e2e/fy-spend.spec.ts` uploads (helpers in `e2e/helpers.ts`). Expected values come from his workbook cells or plain sums over `readChannel` rows. For each of the three pages, assert:
- the "FY spend to date" card;
- the Totals row Total cell (whole BDT);
- the last-month card names the right month;
- blank cells after the last reported month.

On 4.1, also assert:
- "With spend" hides every row whose months are all zero (the row count equals the sheet rows with spend), and the URL has `rows=spend`;
- at 375×812, `scrollWidth <= 375`.

Add the CAL_SHOTS-style option as `CH_SHOTS=1`, saving to `process.env.CH_SHOTS_DIR ?? path.join(os.tmpdir(), "ch-shots")`: desktop 1280x900 full page of 4.1 and 4.2, and phone 375x812 of 4.1.

Run the spec, then the full suite in the background, and report the counts. The known `competitors.spec.ts` Neon timeout is reported, not fixed. Commit `test(channel): his real Channel Cost file on all three pages, rows filter, phone width`.

## After the tasks (controller)

- Final review, then `next build`.
- Look at the screenshots.
- Tick tracker p3-04, p3-05 and p3-06.
- Update the flows page.
- Merge and push. No PR.
