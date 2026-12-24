# Plan on SQLite, old pages and Neon removed: design (22 Dec 2026)

Approved by Sadril on 22 Dec 2026 ("Approve, start building the Plan page"). Step 2 of the go-live list.

## Goal
The Plan page (/plan) keeps its look and moves to the app's one SQLite store, starting empty. Every page, route, script and package that still needs Neon goes, so the app runs from one data folder and can be packed in Docker.

## Plan page
- Same three views (Timeline, Calendar, List), the same campaign dialog and the same budget table. It starts empty: nothing is copied from Neon.
- **Brands** come from 6.4 Businesses & Brands. A hidden brand, or a brand of a hidden business, is off the page (no row, no campaigns, not in the pickers). Its campaigns and budgets stay stored and come back when it is shown again. With no visible brand, the empty state links to /businesses.
- **Channels** are fixed: TV, Press, Radio, OOH, Digital, Meta, YouTube, TikTok.
- **Actual spend** is the active 3.2 FY Media Spend data: every row whose brand name matches the brand, for that month, BDT Mn turned into taka. When there is no FY data, the month is outside that file's FY, it comes after the last month with any figure, or the brand has no row in that file, spend is unknown: the cell shows "–" and a budgeted brand's status is "No spend data yet". Unknown spend is never shown as 0 or "On track".
- **Budget status**: orange from 90% used, red from 100%. Fixed: the page that changed these limits is removed.
- **A budget of 0 means no budget**: the row reads as a brand without one, and the reason still shows.
- A campaign or budget cannot be saved for a hidden brand or a brand of a hidden business.
- **A budget change needs a reason.** The latest reason shows in the budget table. Every campaign and budget change is also kept in an append-only change log in the store.
- Only the admin edits. Reading follows the Plan section rule, as now. Plan is not split by business or brand (owner decision of 14 Dec, kept on 22 Dec).
- The Excel upload panel on Plan goes; campaigns are typed in the form.
- The list's "Source" column becomes "Updated" (every campaign is typed now).
- The remembered month and brand keep working for Plan, under a new brand cookie name, because the old cookie holds Neon brand ids.

## Quick actions (admin only, as now)
New campaign (/plan?new=campaign), Upload data (/data-entry), Manual entry (/data-entry?tab=manual). New spend entry, New bill and Export all bills go.

## Removed
- Pages: /old-home, /old-settings, /spend, /performance, /digital, /competitors, /uploads and the plain /billing page. The pages 5.1 to 5.4 under /billing/ stay. A removed address shows the normal "not found" page.
- API routes: /api/export/bills, /api/export/spend, /api/templates/[kind], /api/samples/[kind].
- `src/db/`, the old modules in `src/server/`, `src/lib/upload/`, shared parts nothing uses any more, `drizzle/`, `drizzle.config.ts`, `neon.ts`, the scripts `db:generate` and `db:setup`, the DATABASE_URL boot check and the Neon lines in `.env.example`.
- Packages: @neon/config, @neon/env, @neondatabase/serverless, ws, @types/ws, @electric-sql/pglite.
- The November demo script (`demo/live-demo.spec.ts`, `playwright.demo.config.ts`, script `demo`), which walks the old pages. The Phase 3 demo stays, without its Neon check.
- E2E specs that test only old pages. Specs that also touch kept pages are changed, not deleted.
- Nothing inside the Neon account is deleted or contacted.

## Security
- Every Plan write starts with `requireAdmin()`. Input is checked on the server; the tables carry CHECK, NOT NULL and foreign key rules of their own.
- `guard-every-action.test.ts` keeps covering every server action. API route access tests keep covering every route that is left.

## Out of scope
Docker, Caddy, nightly backup, a brand split for Plan, Plan downloads, moving old Neon data, the real data store.

## Done when
- Vitest, tsc, eslint and a clean build pass with no DATABASE_URL set.
- A search of the source for neon, `@/db` and DATABASE_URL finds nothing outside dated docs.
- The e2e suite passes on a machine with no Neon settings.
- A live test walks Plan (add, edit, delete a campaign; set a budget with a reason; real FY spend in the table), Quick actions, a removed address and a visitor's view.
