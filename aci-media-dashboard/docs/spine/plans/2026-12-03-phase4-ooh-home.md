# Phase 4 slice C: Home OOH snapshot and the Phase 4 walk — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Home gets an "OOH snapshot" card (mini map, Sites, FY cost, running cost per month, sites ending in 60 days), and `e2e/phase4-walk.spec.ts` walks the whole Phase 4 user flow from an empty store.

**Architecture:** A new pure builder `oohSnapshot` in `src/lib/pages/home-ooh.ts` runs the 2.3 builder `oohView` for the same sites, Business filter and Dhaka date, so Home and 2.3 always agree. It adds only the Home rules: the running month's cost of the live sites, and the sites ending in the next 60 days. The Home page loads the OOH sites and renders a new server component `OohSnapshot` (no client code). The walk is its own Playwright project. It runs after the fresh-store specs and before every other spec, because it must start with no OOH sites. At the end it seeds his 40 sites, as the later OOH specs expect.

**Tech Stack:** Next.js 16 App Router (cacheComponents, `await connection()` inside `<Suspense>`), React 19, TypeScript strict, Tailwind 4, shadcn on base-ui, Vitest, Playwright (port 3100, e2e temp store).

**Spec:** `docs/spine/specs/2026-12-02-phase4-ooh-design.md`, section "Slice C" (lines 156–175), plus "The cost rule", "Assumed" and "Tests". Tracker items: p4-08 (Home snapshot) and p4-90 (Phase 4 walk). The gate p4-09 is Sadril's own check.

## Global Constraints

- Branch `phase4-ooh-home`, from main `a81776b`. Finish = merge `--no-ff` into main, then push main and the branch to the `personal` remote. Never open a PR.
- PRD v2.1 wins over his template. Decisions in the spec win over both.
- **The Home "OOH" snapshot card follows the Business filter.** It shows (spec, verbatim):
  - a mini map (the same outlines with pins, no controls), with a link to 2.3;
  - Sites;
  - FY cost (Mn);
  - Running cost per month (Mn): the share of today's month across live sites;
  - "Ending in 60 days": the count, in amber when above zero, and a small table (Site · Brand · Ends in n days) of the first 6 sorted by end date, then "+n more on the OOH page".
  - Empty: the shared empty state.
- **The cost rule** (spec): days = end − start + 1, both dates count. Per-day cost = cost ÷ days. A month's share = per-day cost × the days of that month inside start to end. An FY's share = the sum of its months, July to June. A site with no cost, no valid dates, or an end before its start adds nothing. Values are rounded only for display.
- **Live today:** a site is live when its start to end period covers today's date in Asia/Dhaka (`isLive` in `src/lib/ooh/cost.ts`). Today is `todayDhaka()` from `src/lib/month.ts`.
- **FY on Home** is the current FY from today's Dhaka date (`fyStartOfDate`), the same default 2.3 uses.
- **Units:** the Home figures are BDT Mn (`mnText`, 2 decimals, en-US) or counts. Names from his files are React text, never HTML.
- **No projections**, and Home's OOH figures must equal 2.3's for the same Business filter (Sites = 2.3 "Billboard sites", FY cost = 2.3 "Billboard cost FY YYYY-YY").
- **Without FY data, a snapshot shows only when its own data exists** (the existing Home rule). So the OOH card is hidden when the store has neither FY data nor an OOH sites dataset. Otherwise it shows, with the shared empty state when there is no sites dataset.
- **Front end:** every UI task (Task 2) loads the `design-taste-frontend` skill before writing UI. It works inside the project conventions: the Wix dashboard + Mixpanel references, existing shared components (`Card`, `NoDataYet`, `FigureValue`, the table parts in `@/components/ui/table`), the navy palette, `dark:` classes, and no new UI library. Text contrast is 4.5:1 or more in light and dark mode. The page never scrolls sideways at 390 px; a wide table scrolls inside its card.
- No new npm dependency. No DOM test environment (no jsdom or happy-dom): component tests are static renders with `renderToStaticMarkup`; live UI is proved in the browser and in Playwright.
- Tests use his real master sheet `ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx` (through `clientFile` / the answer key `sites.json`). Expected values come from his cells, the answer key, or a hand calculation in the test, never from the code under test. Real-file tests use `describe.skipIf(!hasClientFiles)` (Vitest) or `test.skip(!hasClientFiles, ...)` (Playwright).
- Small commits. Messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Security constraints** (from the `security-standard` skill, section 1; the rules this plan's code can touch):

- Rule 1: **No secrets in code.** Never commit `.env.local` or any credential. The e2e admin comes from `e2e/admin-credentials.ts`, as today.
- Rule 2: **Server env never reaches the client.** The new Home component is a server component; it imports no client module and no env.
- Rule 3: **Every route is authenticated and authorised on the server.** This slice adds no route and no write. Home stays read-only and the same for viewers and the admin, except the empty state's note.
- Rule 11: **Tests never touch production.** Every e2e store access goes through `isE2eTempStore` (a `media-mind-e2e-*` folder directly in the OS temp folder). Never touch `D:/media-mind-data`.
- Rule 12: **No production action without the owner's explicit OK.** Pushing goes only to the `personal` remote, after the finish checks.
- Rule 13: **No claim without proof.** Each claim in a report names the test that shows it.
- Section 2 checklist: no route, upload, cookie, service or dependency is added, so only "no secret in the diff" and "new tests refuse to run off the development database" apply. Task 3's walk refuses to run unless the store is the e2e temp store and has no OOH sites.

---

## File structure and seams

- **Create `src/lib/pages/home-ooh.ts`** — the Home OOH builder. Seam: `oohSnapshot(input: HomeOohInput): HomeOoh` and the exported types `HomeOohInput`, `HomeOoh`, `HomeOohFigure`, `HomeOohEnding`, `HomeOohPin`, plus the constants `ENDING_DAYS = 60` and `ENDING_ROWS = 6`. Pure. It reuses `oohView` (so the figures agree with 2.3) and `isLive` / `monthCost` (the cost rule). Nothing else in the app computes these figures.
- **Create `src/lib/pages/home-ooh.test.ts`** — hand-made sites with every edge, plus his master sheet.
- **Create `src/app/(modules)/home-ooh.tsx`** — the server component. Seam: `OohSnapshot({ snap, admin }: { snap: HomeOoh; admin: boolean })`. It only maps `HomeOoh` to markup. The mini map inside it draws `DIVISION_PATHS` and the pins as plain SVG, with no controls and no client code.
- **Create `src/app/(modules)/home-ooh.test.tsx`** — static render checks.
- **Modify `src/app/(modules)/home-body.tsx`** — `HomeBody` takes a new `ooh: HomeOoh` prop and renders `OohSnapshot` after the ATL and Digital snapshots, before the brand table.
- **Modify `src/app/(modules)/page.tsx`** (Home) — loads the OOH sites dataset and calls `oohSnapshot`.
- **Create `e2e/ooh-helpers.ts`** — the OOH page helpers that `e2e/ooh-edit.spec.ts` defines today, moved without change so the walk can share them. Seam: the exported names listed in Task 3.
- **Modify `e2e/ooh-edit.spec.ts`** — imports those helpers instead of defining them. No behaviour change.
- **Create `e2e/phase4-walk.spec.ts`** — the Phase 4 walk.
- **Modify `playwright.config.ts`** — a new project `ooh-walk` between `fresh-store` and `chromium`.

---

### Task 1: The Home OOH builder

**Files:**
- Create: `src/lib/pages/home-ooh.ts`
- Test: `src/lib/pages/home-ooh.test.ts`

**Interfaces:**
- Consumes (existing):
  - `oohView(input: OohInput): OohView` and `type OohInput` from `@/lib/pages/ooh`. With `params: { fy: null, metric: "sites" }`, `view.total.fyMn` is the current FY's cost in BDT Mn; `view.pins` are the pins inside Bangladesh, each `{ id, x, y, location, brand, ... }`; `view.sites` are the sites in the Business filter, each with `id`.
  - `isLive(s, today)` and `monthCost(s, month)` from `@/lib/ooh/cost` (`month` is `"YYYY-MM"`).
  - `fyName`, `fyStartOfDate` from `@/lib/fy`; `isIsoDate` from `@/lib/month`; `monthLabel` from `@/lib/ingest/cells` (`"2026-12"` → `"Dec'26"`); `mnText` from `@/lib/pages/mn-format`; `r6`, `sum` from `@/lib/pages/numbers`; `type OohSite` from `@/lib/ooh/site`.
- Produces (Task 2 relies on these exact names):

```ts
export const ENDING_DAYS = 60;
export const ENDING_ROWS = 6;
export type HomeOohInput = {
  /** The active "ooh-sites" data; null when the store has no OOH sites dataset. */
  sites: OohSite[] | null;
  catalog: OohInput["catalog"];
  /** The Business filter; null = All businesses. */
  business: OohInput["business"];
  /** "YYYY-MM-DD", Dhaka. */
  today: string;
};
export type HomeOohFigure = { label: string; value: string; unit?: "BDT Mn"; sub: string; warn?: boolean };
export type HomeOohEnding = { id: string; location: string; brand: string; ends: string };
export type HomeOohPin = { id: string; x: number; y: number; label: string };
export type HomeOoh = {
  title: string;
  sub: string;
  /** An OOH sites dataset exists (even an empty one). Without it the card shows the shared empty state. */
  hasData: boolean;
  /** In place of the figures: no site in view. Null when the figures show, or when there is no dataset. */
  message: string | null;
  /** Sites, FY cost, Running cost per month, Ending in 60 days; null with a message or without a dataset. */
  figures: HomeOohFigure[] | null;
  /** The first ENDING_ROWS sites ending in ENDING_DAYS days; null when none is ending (or no figures). */
  ending: { rows: HomeOohEnding[]; more: string | null } | null;
  /** The mini map's pins and its accessible name; null with a message or without a dataset. */
  map: { pins: HomeOohPin[]; label: string } | null;
};
export function oohSnapshot(input: HomeOohInput): HomeOoh;
```

**Rules and exact texts:**
- `title`: `` `OOH snapshot · FY ${fyName(fyStartOfDate(today))}` `` (for 3 Dec 2026: "OOH snapshot · FY 2026-27").
- `sub`: `"Billboard sites · contracts spread by day, BDT Mn"`.
- No dataset (`sites === null`): `hasData: false`, everything else null.
- Dataset, but no site in the Business filter: `hasData: true`, `figures`, `ending` and `map` null, and `message` is `` `No billboard sites for ${business.name}.` `` with a business, or `"No billboard sites yet."` without one.
- The sites in view are the stored sites whose `id` is in `oohView(...).sites`. So the Business filter is 2.3's own rule and is not repeated.
- The figures, in this order:
  1. `{ label: "Sites", value: String(count), sub: `${view.pins.length} on the map` }`
  2. `{ label: `FY ${fyShort} cost`, value: mnText(view.total.fyMn), unit: "BDT Mn", sub: "contracts spread by day" }`
  3. `{ label: "Running cost per month", value: mnText(r6(sum(live.map((s) => monthCost(s, month))) / 1e6)), unit: "BDT Mn", sub: `${monthLabel(month)} share, ${live.length} live ${live.length === 1 ? "site" : "sites"}` }`, where `month = today.slice(0, 7)` and `live` is the sites in view with `isLive(s, today)`.
  4. `{ label: "Ending in 60 days", value: String(ending.length), sub: ending.length === 1 ? "site" : "sites", warn: ending.length > 0 }`
- **Ending in 60 days:** a site in view whose `end` is a valid ISO date and is 0 to 60 days after today, both ends included (today counts as 0). It does not need a cost or a start date. Sorted by end date, then location (`localeCompare(..., "en")`), then id. `ends` is `"today"` for 0, `"in 1 day"` for 1, `` `in ${n} days` `` otherwise. `more` is `` `+${n} more on the OOH page` `` when more than 6 are ending, else null. `ending` is null when none is ending.
- **Map:** one pin per `view.pins` entry: `{ id, x, y, label }`, where `label` is the location and brand trimmed and joined with ", ", leaving out a blank one. `map.label` is `` `Map of ${n} billboard ${n === 1 ? "site" : "sites"} by division. Opens OOH Media Performance.` `` with `n` = the pin count.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/pages/home-ooh.test.ts
import { beforeAll, describe, expect, it } from "vitest";
import { answerKey, hasClientFiles } from "@/lib/ingest/test-workbooks";
import type { OohSite } from "@/lib/ooh/site";
import { oohSnapshot, type HomeOohInput } from "./home-ooh";
import { oohView } from "./ooh";

const site = (o: Partial<OohSite> & { id: string }): OohSite => ({
  sl: null, location: o.id, city: "", brand: "", size: "", start: "", end: "", cost: null, vendor: "", lat: null, lng: null, photos: [], ...o,
});
const BIZ = [
  { slug: "toiletries", name: "Toiletries", hidden: false, names: [] },
  { slug: "salt", name: "Salt", hidden: false, names: [] },
  { slug: "hygiene", name: "Hygiene", hidden: false, names: [] },
];
const BRANDS: Record<string, string> = { "aci pure salt": "salt", "savlon soap": "toiletries" };
const catalog: HomeOohInput["catalog"] = {
  businesses: BIZ,
  brandOf: (n) => (BRANDS[n.trim().toLowerCase()] ? { id: 1, name: n, businessSlug: BRANDS[n.trim().toLowerCase()], hidden: false, names: [] } : null),
  businessOf: (n) => BIZ.find((b) => b.name.toLowerCase() === n.trim().toLowerCase()) ?? null,
};
const TODAY = "2026-12-03";
const input = (sites: OohSite[] | null, over: Partial<HomeOohInput> = {}): HomeOohInput => ({ sites, catalog, business: null, today: TODAY, ...over });

// Worked out by hand for 3 Dec 2026 (FY 2026-27, Jul 2026 to Jun 2027; Dec'26 has 31 days):
// a: 4 Nov to 23 Dec 2026 = 50 days, 5,00,000 = 10,000 a day. Live. Ends in 20 days. Dec'26: 23 days = 2,30,000. FY: 5,00,000.
// b: 4 May 2026 to 3 May 2027 = 365 days, 3,65,000 = 1,000 a day. Live. Ends in 151 days. Dec'26: 31,000. FY: 1 Jul to 3 May = 307 days = 3,07,000.
// c: 1 Oct 2026 to 31 Jan 2027, no cost, no pin. Live. Ends in 59 days.
// d: 1 Jan to 2 Dec 2026 = 336 days, 3,36,000 = 1,000 a day. Ended yesterday: not live, not ending. FY: 1 Jul to 2 Dec = 155 days = 1,55,000.
// e: 3 Dec 2026, one day, 1,000. Live. Ends today. Dec'26 and FY: 1,000.
// f: 1 Jan to 1 Feb 2027, cost 0. Not live. Ends in exactly 60 days (counted).
// g: ends 2 Feb 2027, 61 days away (not counted).
const a = site({ id: "a", location: "Gulshan 1", brand: "ACI Pure Salt", start: "2026-11-04", end: "2026-12-23", cost: 500000, lat: 23.79, lng: 90.41 });
const b = site({ id: "b", location: "Trishal", brand: "Savlon Soap", start: "2026-05-04", end: "2027-05-03", cost: 365000, lat: 24.5826, lng: 90.3948 });
const c = site({ id: "c", location: "Comilla Road", brand: "Mystery", start: "2026-10-01", end: "2027-01-31" });
const d = site({ id: "d", location: "Banani", brand: "ACI Pure Salt", start: "2026-01-01", end: "2026-12-02", cost: 336000, lat: 23.79, lng: 90.40 });
const e = site({ id: "e", location: "Mirpur 10", brand: "ACI Pure Salt", start: "2026-12-03", end: "2026-12-03", cost: 1000 });
const f = site({ id: "f", location: "Uttara", brand: "Savlon Soap", start: "2027-01-01", end: "2027-02-01", cost: 0 });
const g = site({ id: "g", location: "Bogura", brand: "Mystery", start: "2027-01-01", end: "2027-02-02" });
const ALL = [a, b, c, d, e, f, g];

describe("oohSnapshot (hand-made sites)", () => {
  it("no OOH sites dataset: no data, nothing else", () => {
    expect(oohSnapshot(input(null))).toEqual({
      title: "OOH snapshot · FY 2026-27", sub: "Billboard sites · contracts spread by day, BDT Mn",
      hasData: false, message: null, figures: null, ending: null, map: null,
    });
  });
  it("a dataset with no sites, and a business with none, give a message in place of the figures", () => {
    expect(oohSnapshot(input([]))).toMatchObject({ hasData: true, message: "No billboard sites yet.", figures: null, ending: null, map: null });
    expect(oohSnapshot(input(ALL, { business: { slug: "hygiene", name: "Hygiene" } })))
      .toMatchObject({ hasData: true, message: "No billboard sites for Hygiene.", figures: null, ending: null, map: null });
  });
  it("all businesses: the four figures by hand", () => {
    const s = oohSnapshot(input(ALL));
    expect(s.message).toBeNull();
    expect(s.figures).toEqual([
      { label: "Sites", value: "7", sub: "3 on the map" },
      // a 5,00,000 + b 3,07,000 + d 1,55,000 + e 1,000 = 9,63,000.
      { label: "FY 2026-27 cost", value: "0.96", unit: "BDT Mn", sub: "contracts spread by day" },
      // Live a, b, c, e: 2,30,000 + 31,000 + 0 + 1,000 = 2,62,000.
      { label: "Running cost per month", value: "0.26", unit: "BDT Mn", sub: "Dec'26 share, 4 live sites" },
      { label: "Ending in 60 days", value: "4", sub: "sites", warn: true },
    ]);
  });
  it("ending: by end date, today as 'today', 60 days counted, 61 not", () => {
    expect(oohSnapshot(input(ALL)).ending).toEqual({
      rows: [
        { id: "e", location: "Mirpur 10", brand: "ACI Pure Salt", ends: "today" },
        { id: "a", location: "Gulshan 1", brand: "ACI Pure Salt", ends: "in 20 days" },
        { id: "c", location: "Comilla Road", brand: "Mystery", ends: "in 59 days" },
        { id: "f", location: "Uttara", brand: "Savlon Soap", ends: "in 60 days" },
      ],
      more: null,
    });
  });
  it("ending: 1 day is singular; the first 6 only, then '+n more on the OOH page'; same end date sorts by location", () => {
    const soon = ["H", "G", "F", "E", "D", "C", "B", "A"].map((x) => site({ id: x, location: `Site ${x}`, end: "2026-12-04" }));
    const s = oohSnapshot(input(soon));
    expect(s.ending!.rows.map((r) => r.location)).toEqual(["Site A", "Site B", "Site C", "Site D", "Site E", "Site F"]);
    expect(s.ending!.rows[0].ends).toBe("in 1 day");
    expect(s.ending!.more).toBe("+2 more on the OOH page");
    expect(s.figures![3]).toEqual({ label: "Ending in 60 days", value: "8", sub: "sites", warn: true });
  });
  it("nothing ending: count 0, not amber, no table; one live site is singular", () => {
    const s = oohSnapshot(input([b]));
    expect(s.figures![3]).toEqual({ label: "Ending in 60 days", value: "0", sub: "sites", warn: false });
    expect(s.figures![2].sub).toBe("Dec'26 share, 1 live site");
    expect(s.ending).toBeNull();
  });
  it("a Business filter narrows every figure, the table and the map (Salt: a, d, e)", () => {
    const s = oohSnapshot(input(ALL, { business: { slug: "salt", name: "Salt" } }));
    expect(s.figures!.map((x) => x.value)).toEqual(["3", "0.66", "0.23", "2"]); // 6,56,000; 2,31,000; e and a
    expect(s.figures![0].sub).toBe("2 on the map");
    expect(s.ending!.rows.map((r) => r.id)).toEqual(["e", "a"]);
    expect(s.map!.pins.map((p) => p.id).sort()).toEqual(["a", "d"]);
  });
  it("map: one pin per 2.3 pin, at 2.3's spot, labelled by location and brand", () => {
    const s = oohSnapshot(input(ALL));
    const v = oohView({ sites: ALL, catalog, business: null, fy: null, params: { fy: null, metric: "sites" }, today: TODAY });
    expect(s.map!.pins).toEqual(v.pins.map((p) => ({ id: p.id, x: p.x, y: p.y, label: `${p.location}, ${p.brand}` })));
    expect(s.map!.label).toBe("Map of 3 billboard sites by division. Opens OOH Media Performance.");
    const one = oohSnapshot(input([site({ id: "z", location: " Tejgaon ", brand: " ", lat: 23.76, lng: 90.39 })]));
    expect(one.map).toEqual({ pins: [expect.objectContaining({ id: "z", label: "Tejgaon" })], label: "Map of 1 billboard site by division. Opens OOH Media Performance." });
  });
  it("Sites and FY cost equal 2.3's cards for the same filter", () => {
    for (const business of [null, { slug: "salt", name: "Salt" }]) {
      const v = oohView({ sites: ALL, catalog, business, fy: null, params: { fy: null, metric: "sites" }, today: TODAY });
      const s = oohSnapshot(input(ALL, { business }));
      expect(s.figures![0].value).toBe(v.kpis.find((k) => k.id === "sites")!.value);
      expect(s.figures![1].value).toBe(v.kpis.find((k) => k.id === "fycost")!.value);
    }
  });
});

describe.skipIf(!hasClientFiles)("oohSnapshot on his master sheet", () => {
  // His 40 sites from the answer key (= the master sheet). Read in beforeAll, which a skipped block never runs.
  let sites: OohSite[] = [];
  beforeAll(() => {
    const key = Object.values(answerKey<Record<string, Record<string, unknown>>>("sites.json"));
    sites = key.map((k, i) => site({
      id: `k${i}`, sl: k.sl === "" ? null : Number(k.sl), location: String(k.location), brand: String(k.brand), start: String(k.start), end: String(k.end),
      cost: k.cost === "" ? null : Number(k.cost), lat: k.lat === "" ? null : Number(k.lat), lng: k.lng === "" ? null : Number(k.lng),
    }));
  });

  // The cost rule, by hand.
  const DAY = 86_400_000;
  const utc = (x: string) => { const [y, m, dd] = x.split("-").map(Number); return Date.UTC(y, m - 1, dd); };
  const span = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY) + 1; // both dates count
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const ok = (s: OohSite) => iso.test(s.start) && iso.test(s.end) && s.end >= s.start;
  const perDay = (s: OohSite) => (ok(s) && s.cost !== null && s.cost > 0 ? s.cost / span(s.start, s.end) : 0);
  const inside = (s: OohSite, lo: string, hi: string) => { const x = s.start > lo ? s.start : lo, y = s.end < hi ? s.end : hi; return ok(s) && y >= x ? span(x, y) : 0; };
  const mn2 = (taka: number) => (taka / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  it("Sites, FY 2026-27 cost, Dec'26 running cost and the ending count, by hand on 3 Dec 2026", () => {
    const s = oohSnapshot(input(sites));
    const fy = sites.reduce((t, x) => t + perDay(x) * inside(x, "2026-07-01", "2027-06-30"), 0);
    const live = sites.filter((x) => ok(x) && x.start <= TODAY && TODAY <= x.end);
    const run = live.reduce((t, x) => t + perDay(x) * inside(x, "2026-12-01", "2026-12-31"), 0);
    const ending = sites.filter((x) => iso.test(x.end) && x.end >= TODAY && span(TODAY, x.end) - 1 <= 60);
    expect(s.figures!.map((x) => x.value)).toEqual(["40", mn2(fy), mn2(run), String(ending.length)]);
    expect(s.figures![2].sub).toBe(`Dec'26 share, ${live.length} live ${live.length === 1 ? "site" : "sites"}`);
    const pinned = sites.filter((x) => x.lat !== null && x.lng !== null).length; // his pins are all inside Bangladesh
    expect(s.figures![0].sub).toBe(`${pinned} on the map`);
    expect(s.map!.pins).toHaveLength(pinned);
    expect(s.ending?.rows.length ?? 0).toBe(Math.min(6, ending.length));
  });
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/lib/pages/home-ooh.test.ts`
Expected: FAIL, because `./home-ooh` does not exist yet.

- [ ] **Step 3: Write the builder**

```ts
// src/lib/pages/home-ooh.ts
import { fyName, fyStartOfDate } from "@/lib/fy";
import { monthLabel } from "@/lib/ingest/cells";
import { isIsoDate } from "@/lib/month";
import { isLive, monthCost } from "@/lib/ooh/cost";
import type { OohSite } from "@/lib/ooh/site";
import { mnText } from "@/lib/pages/mn-format";
import { r6, sum } from "@/lib/pages/numbers";
import { oohView, type OohInput } from "@/lib/pages/ooh";

// 1 Home's OOH snapshot: the 2.3 builder's figures for the same sites, Business filter and Dhaka date (so Home and 2.3
// always agree), plus the two Home-only rules: this month's cost of the live sites, and the sites ending in 60 days.
// Pure; the page only renders this. Text is rounded here, at display.

export const ENDING_DAYS = 60;
export const ENDING_ROWS = 6;

export type HomeOohInput = {
  /** The active "ooh-sites" data; null when the store has no OOH sites dataset. */
  sites: OohSite[] | null;
  catalog: OohInput["catalog"];
  /** The Business filter; null = All businesses. */
  business: OohInput["business"];
  /** "YYYY-MM-DD", Dhaka. */
  today: string;
};
export type HomeOohFigure = { label: string; value: string; unit?: "BDT Mn"; sub: string; warn?: boolean };
export type HomeOohEnding = { id: string; location: string; brand: string; ends: string };
export type HomeOohPin = { id: string; x: number; y: number; label: string };
export type HomeOoh = {
  title: string;
  sub: string;
  /** An OOH sites dataset exists (even an empty one). Without it the card shows the shared empty state. */
  hasData: boolean;
  /** In place of the figures: no site in view. Null when the figures show, or when there is no dataset. */
  message: string | null;
  /** Sites, FY cost, Running cost per month, Ending in 60 days; null with a message or without a dataset. */
  figures: HomeOohFigure[] | null;
  /** The first ENDING_ROWS sites ending in ENDING_DAYS days; null when none is ending (or no figures). */
  ending: { rows: HomeOohEnding[]; more: string | null } | null;
  /** The mini map's pins and its accessible name; null with a message or without a dataset. */
  map: { pins: HomeOohPin[]; label: string } | null;
};

const SUB = "Billboard sites · contracts spread by day, BDT Mn";
const DAY = 86_400_000;
const utc = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return Date.UTC(y, m - 1, dd); };
/** Whole days from `from` to `to` (0 on the same day). */
const daysUntil = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const endsText = (n: number) => (n === 0 ? "today" : `in ${n} ${plural(n, "day", "days")}`);
const pinLabel = (location: string, brand: string) => [location, brand].map((x) => x.trim()).filter(Boolean).join(", ");

export function oohSnapshot(input: HomeOohInput): HomeOoh {
  const { sites, catalog, business, today } = input;
  const fyStart = fyStartOfDate(today);
  const fyShort = fyName(fyStart);
  const none = { title: `OOH snapshot · FY ${fyShort}`, sub: SUB, figures: null, ending: null, map: null };
  if (!sites) return { ...none, hasData: false, message: null };

  // 2.3's own builder decides which sites the Business filter keeps, the FY cost and the pins.
  const view = oohView({ sites, catalog, business, fy: null, params: { fy: null, metric: "sites" }, today });
  const ids = new Set(view.sites.map((s) => s.id));
  const shown = sites.filter((s) => ids.has(s.id));
  if (!shown.length) return { ...none, hasData: true, message: business ? `No billboard sites for ${business.name}.` : "No billboard sites yet." };

  const month = today.slice(0, 7);
  const live = shown.filter((s) => isLive(s, today));
  const running = r6(sum(live.map((s) => monthCost(s, month))) / 1e6);
  const ending = shown
    .flatMap((s) => {
      if (!isIsoDate(s.end)) return [];
      const n = daysUntil(today, s.end);
      return n >= 0 && n <= ENDING_DAYS ? [{ s, n }] : [];
    })
    .sort((x, y) => x.s.end.localeCompare(y.s.end) || x.s.location.localeCompare(y.s.location, "en") || x.s.id.localeCompare(y.s.id));
  const pins = view.pins.map((p) => ({ id: p.id, x: p.x, y: p.y, label: pinLabel(p.location, p.brand) }));

  return {
    ...none,
    hasData: true,
    message: null,
    figures: [
      { label: "Sites", value: String(shown.length), sub: `${pins.length} on the map` },
      { label: `FY ${fyShort} cost`, value: mnText(view.total.fyMn), unit: "BDT Mn", sub: "contracts spread by day" },
      { label: "Running cost per month", value: mnText(running), unit: "BDT Mn", sub: `${monthLabel(month)} share, ${live.length} live ${plural(live.length, "site", "sites")}` },
      { label: `Ending in ${ENDING_DAYS} days`, value: String(ending.length), sub: plural(ending.length, "site", "sites"), warn: ending.length > 0 },
    ],
    ending: ending.length
      ? {
          rows: ending.slice(0, ENDING_ROWS).map(({ s, n }) => ({ id: s.id, location: s.location, brand: s.brand, ends: endsText(n) })),
          more: ending.length > ENDING_ROWS ? `+${ending.length - ENDING_ROWS} more on the OOH page` : null,
        }
      : null,
    map: { pins, label: `Map of ${pins.length} billboard ${plural(pins.length, "site", "sites")} by division. Opens OOH Media Performance.` },
  };
}
```

- [ ] **Step 4: Run the tests to see them pass, then the type check**

Run: `npx vitest run src/lib/pages/home-ooh.test.ts`
Expected: PASS. The master-sheet block passes too when the client files are present (it skips otherwise).
Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/pages/home-ooh.ts src/lib/pages/home-ooh.test.ts
git commit -m "feat(home): OOH snapshot builder (sites, FY cost, running month, ending in 60 days, mini map pins)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The Home OOH card

**Load the design-taste-frontend skill before writing UI.** Work inside the project conventions in the Global Constraints. The layout below is the required structure. Spacing, type scale and pin size may be tuned by the skill, as long as every test below still holds.

**Files:**
- Create: `src/app/(modules)/home-ooh.tsx`
- Test: `src/app/(modules)/home-ooh.test.tsx`
- Modify: `src/app/(modules)/home-body.tsx` (the `HomeBody` props and the snapshot area, lines 166–211)
- Modify: `src/app/(modules)/page.tsx` (the Home loader)
- Modify: any test that renders `HomeBody` (find them with `grep -rn "HomeBody" src`), to pass the new `ooh` prop.

**Interfaces:**
- Consumes: `oohSnapshot`, `type HomeOoh` from `@/lib/pages/home-ooh` (Task 1). `DIVISION_PATHS` (`{ name, d, label }[]`) and `MAP_VIEWBOX` (`{ x, y, w, h }`) from `@/lib/ooh/map-geometry`. `DIVISIONS` (`{ name, color }`) from `@/lib/ooh/divisions`. `NoDataYet` from `@/components/data/no-data-yet`. `FigureValue` from `@/components/data/stat-card`. `OOH_SITES_KEY`, `type OohSite` from `@/lib/ooh/site`. `todayDhaka` from `@/lib/month`.
- Produces:
  - `export function OohSnapshot({ snap, admin }: { snap: HomeOoh; admin: boolean })` — a server component (no `"use client"`).
  - `HomeBody({ view, ooh, admin, business }: { view: HomeView; ooh: HomeOoh; admin: boolean; business: string | null })`.
  - Test ids the walk (Task 3) relies on: `home-ooh` (the card), `home-ooh-figure` (each figure's wrapper `div`), `home-ooh-map` (the mini map link), `home-ooh-ending` (the ending table's scroll region). The amber figure's value `dd` carries `data-warn="true"`.

**The card, top to bottom:**
- A `Card` with `data-testid="home-ooh"` and `className="min-w-0"`. Header: `CardTitle` = `snap.title`; `CardDescription` = `snap.sub`.
- **No dataset** (`!snap.hasData`): `<NoDataYet fileName="Billboard master sheet" card={null} admin={admin} note={admin ? "Upload it on the OOH page." : "Not uploaded yet. The admin uploads it on the OOH page."} />`, then the link.
- **A message** (`snap.message`): `<p className="py-2 text-sm text-muted-foreground">{snap.message}</p>`, then the link.
- **Figures:** a grid, `lg:grid-cols-5` with `gap-6`:
  - Left, `lg:col-span-2`: the mini map. A `Link href="/ooh"` with `data-testid="home-ooh-map"`, `aria-label={snap.map.label}`, a visible focus ring, and a rounded box. Inside, an `svg` with `viewBox` from `MAP_VIEWBOX`, `aria-hidden`, `className="h-auto w-full"` and a `max-h` that keeps the card short (about 280 px). It draws one `path` per `DIVISION_PATHS` entry, filled with that division's colour from `DIVISIONS`, with `className="stroke-white dark:stroke-slate-900"` and `vectorEffect="non-scaling-stroke"`. Then one navy `circle` per pin (`className="fill-[#1e2a5a] stroke-white"`, `vectorEffect="non-scaling-stroke"`, `data-pin={p.id}`), with a `<title>` holding the pin's label. There are no controls, no zoom and no client code.
  - Right, `lg:col-span-3`, `space-y-4`:
    - A `dl` grid of the 4 figures (`grid-cols-2 gap-4 sm:grid-cols-4`), each in a `div` with `data-testid="home-ooh-figure"`: `dt` = label (`text-xs text-muted-foreground`), `dd` = `<FigureValue value unit />` (`text-lg font-semibold tabular-nums`), and a second `dd` = sub (`text-xs text-muted-foreground`). When `warn`, the value `dd` adds `data-warn="true"` and `text-amber-700 dark:text-amber-400` in place of `text-foreground`.
    - When `snap.ending`: a heading "Ending in 60 days" (`text-sm font-medium`), then a `div` with `data-testid="home-ooh-ending"`, `tabIndex={0}`, `role="region"`, `aria-label="Sites ending in 60 days"` and `overflow-x-auto`. It holds a table with the columns **Site · Brand · Ends** and one row per `snap.ending.rows` entry (Ends cell right-aligned, `whitespace-nowrap`). Under it, when `more`, a `p` (`text-xs text-muted-foreground`) with the `more` text.
- **The link**, always last: `<Link href="/ooh" className="inline-flex min-h-10 items-center text-sm font-medium text-primary underline-offset-2 hover:underline">Open OOH Media Performance</Link>` (the same classes as the other snapshots).

**HomeBody:** render the card after the ATL/Digital grid and before `Brands`, when `fy || ooh.hasData` (the Home rule: without FY data, a snapshot shows only when its own data exists):

```tsx
{(fy || ooh.hasData) && <OohSnapshot snap={ooh} admin={admin} />}
```

**Home loader** (`src/app/(modules)/page.tsx`): add `getActiveData<OohSite[]>(store, OOH_SITES_KEY)` to the existing `Promise.all`, then:

```ts
const ooh = oohSnapshot({ sites: oohSites?.data ?? null, catalog, business: choice, today: todayDhaka() });
// ...
<HomeBody view={view} ooh={ooh} admin={admin} business={choice?.name ?? null} />
```

Update the page's top comment to name the OOH snapshot (from 2.3).

- [ ] **Step 1: Load the design-taste-frontend skill.** Read the existing Home cards (`home-body.tsx`) and the 2.3 map (`ooh/ooh-map.tsx`, the division `path` and pin drawing) so the card matches them.

- [ ] **Step 2: Write the failing static render tests**

Follow the `renderToStaticMarkup` pattern of `src/app/(modules)/ooh/ooh-body.test.tsx` (including how it handles `next/link`, if it mocks it).

```tsx
// src/app/(modules)/home-ooh.test.tsx
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { HomeOoh } from "@/lib/pages/home-ooh";
import { OohSnapshot } from "./home-ooh";

const BASE = { title: "OOH snapshot · FY 2026-27", sub: "Billboard sites · contracts spread by day, BDT Mn" };
const FULL: HomeOoh = {
  ...BASE, hasData: true, message: null,
  figures: [
    { label: "Sites", value: "7", sub: "3 on the map" },
    { label: "FY 2026-27 cost", value: "0.96", unit: "BDT Mn", sub: "contracts spread by day" },
    { label: "Running cost per month", value: "0.26", unit: "BDT Mn", sub: "Dec'26 share, 4 live sites" },
    { label: "Ending in 60 days", value: "4", sub: "sites", warn: true },
  ],
  ending: { rows: [{ id: "e", location: "Mirpur <10>", brand: "ACI Pure Salt", ends: "today" }], more: "+3 more on the OOH page" },
  map: { pins: [{ id: "a", x: 500, y: 400, label: "Gulshan 1, ACI Pure Salt" }], label: "Map of 1 billboard site by division. Opens OOH Media Performance." },
};
const html = (snap: HomeOoh, admin = false) => renderToStaticMarkup(<OohSnapshot snap={snap} admin={admin} />);

describe("OohSnapshot", () => {
  it("figures: four, the ending count amber, its table and the '+n more' line", () => {
    const h = html(FULL);
    expect(h.match(/data-testid="home-ooh-figure"/g)).toHaveLength(4);
    expect(h).toContain("Running cost per month");
    expect(h.match(/data-warn="true"/g)).toHaveLength(1);
    expect(h).toMatch(/data-warn="true"[^>]*class="[^"]*text-amber-700[^"]*dark:text-amber-400/);
    expect(h).toContain('aria-label="Sites ending in 60 days"');
    for (const head of [">Site<", ">Brand<", ">Ends<"]) expect(h).toContain(head);
    expect(h).toContain("Mirpur &lt;10&gt;"); // his names are text, never HTML
    expect(h).toContain("+3 more on the OOH page");
  });
  it("no amber at 0 and no table when nothing is ending", () => {
    const h = html({ ...FULL, figures: FULL.figures!.map((f, i) => (i === 3 ? { ...f, value: "0", warn: false } : f)), ending: null });
    expect(h).not.toContain('data-warn="true"');
    expect(h).not.toContain("home-ooh-ending");
  });
  it("mini map: a link to 2.3 named for screen readers, 8 divisions, one pin with its label, no controls", () => {
    const h = html(FULL);
    expect(h).toMatch(/<a[^>]*href="\/ooh"[^>]*data-testid="home-ooh-map"|<a[^>]*data-testid="home-ooh-map"[^>]*href="\/ooh"/);
    expect(h).toContain('aria-label="Map of 1 billboard site by division. Opens OOH Media Performance."');
    expect(h.match(/<path /g)).toHaveLength(8);
    expect(h).toContain('data-pin="a"');
    expect(h).toContain("<title>Gulshan 1, ACI Pure Salt</title>");
    expect(h).not.toContain("<button");
  });
  it("a message shows in place of the figures and the map", () => {
    const h = html({ ...BASE, hasData: true, message: "No billboard sites for Hygiene.", figures: null, ending: null, map: null });
    expect(h).toContain("No billboard sites for Hygiene.");
    expect(h).not.toContain("home-ooh-figure");
    expect(h).not.toContain("home-ooh-map");
    expect(h).toContain("Open OOH Media Performance");
  });
  it("no dataset: the shared empty state, with the note for a viewer and for the admin", () => {
    const empty: HomeOoh = { ...BASE, hasData: false, message: null, figures: null, ending: null, map: null };
    expect(html(empty)).toContain("This page needs the Billboard master sheet file.");
    expect(html(empty)).toContain("Not uploaded yet. The admin uploads it on the OOH page.");
    expect(html(empty, true)).toContain("Upload it on the OOH page.");
    expect(html(empty, true)).not.toContain("Upload it</a>"); // no Data Entry link: the master sheet is uploaded on 2.3
  });
});
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `npx vitest run "src/app/(modules)/home-ooh.test.tsx"`
Expected: FAIL, because `./home-ooh` does not exist yet.

- [ ] **Step 4: Write `home-ooh.tsx`, then wire `HomeBody` and the Home loader** as described above. Keep the existing ATL/Digital/Brands markup unchanged.

- [ ] **Step 5: Run the tests and the checks**

Run: `npx vitest run "src/app/(modules)/home-ooh.test.tsx" src/lib/pages` and every test file `grep -rln "HomeBody" src` lists.
Expected: PASS.
Run: `npx tsc --noEmit` and `npx eslint "src/app/(modules)/home-ooh.tsx" "src/app/(modules)/home-body.tsx" "src/app/(modules)/page.tsx"`.
Expected: no errors.

- [ ] **Step 6: Check it in the browser.** Start the dev server with `preview_start` (the project's `.claude/launch.json` entry; never the real data folder for writes). Open `/`:
  - The OOH card shows under the ATL and Digital snapshots, with the mini map, the four figures, the amber count when above zero, and the ending table.
  - Its Sites and FY cost equal the 2.3 cards "Billboard sites" and "Billboard cost FY 2026-27" at `/ooh`, with All businesses and with one business chosen.
  - Clicking the mini map opens `/ooh`. Tab reaches the map link with a visible focus ring.
  - Dark mode: the card reads clearly; the division borders show.
  - 390 px wide: no sideways page scroll; the ending table scrolls inside its card if it must.
  Fix anything that is off before committing.

- [ ] **Step 7: Run the Home e2e specs that already exist**, so the new card breaks none of them:

Run: `npx playwright test e2e/phase3-shell.spec.ts e2e/home.spec.ts e2e/phase3-walk.spec.ts e2e/dark-mode.spec.ts`
Expected: PASS. (phase3-shell's empty Home has neither FY nor OOH data, so the OOH card is hidden there and its single "No data yet" stays single.) If a check fails only because the new card adds a matching text (a strict-mode double match), narrow that check to its own card and say so in the report.

- [ ] **Step 8: Commit**

```bash
git add "src/app/(modules)/home-ooh.tsx" "src/app/(modules)/home-ooh.test.tsx" "src/app/(modules)/home-body.tsx" "src/app/(modules)/page.tsx"
git commit -m "feat(home): OOH snapshot card with mini map, figures and sites ending in 60 days

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(Add any `HomeBody` test file you changed.)

---

### Task 3: The Phase 4 walk

**Files:**
- Create: `e2e/ooh-helpers.ts`
- Modify: `e2e/ooh-edit.spec.ts` (imports the moved helpers; no behaviour change)
- Create: `e2e/phase4-walk.spec.ts`
- Modify: `playwright.config.ts` (new project `ooh-walk`)

**Interfaces:**
- Consumes: Task 2's test ids (`home-ooh`, `home-ooh-figure`, `home-ooh-map`, `home-ooh-ending`, `data-warn="true"`) and texts; `seedOohSites`, `OOH_MASTER` from `e2e/ooh-seed.ts`; `chooseBusiness`, `XLSX_TYPE` from `e2e/helpers.ts`; `isE2eTempStore` from `e2e/temp-store.ts`; `getCatalog` from `src/store/catalog.ts`; `getActiveData`, `listHistory` from `src/store/datasets.ts`.
- Produces: `e2e/ooh-helpers.ts`, exporting exactly the names that `e2e/ooh-edit.spec.ts` defines today, moved without change: `withE2eStore`, `activeSites`, `norm`, `parts`, `plural`, `themeToggle`, `ready`, `open`, `toolbar`, `kpiSites`, `sitesRows`, `rowOf`, `mapSvg`, `esc`, `pinOf`, `dhaka`, `dhakaSites`, `banner`, `toast`, `openDialog`, `scrolled`, `dhakaPoint`, `loaded`, `readability`, plus `OOH_PAGE = "/ooh"` (the `PAGE` that `open` uses). `mergeByHand` and the spec's own constants stay in `ooh-edit.spec.ts`.

**Where the walk runs.** It must start with no OOH sites dataset, but `ooh-edit.spec.ts` seeds one in the `chromium` project. So the walk is its own project, after `fresh-store` and before `chromium`, the same pattern as `empty-store`. At the end it seeds his 40 sites with `seedOohSites()`, so `ooh-edit.spec.ts` finds the seeded baseline it checks for (ids `e2e-site-N`), exactly as on a run without the walk. Add to `playwright.config.ts`:

```ts
    // Phase 4 walk: starts with no OOH sites, so it runs before the specs that seed them. At the end it seeds his 40
    // sites, the baseline ooh-edit.spec.ts expects.
    {
      name: "ooh-walk",
      use: { ...devices["Desktop Chrome"], storageState: "e2e/.auth/admin.json" },
      testMatch: /phase4-walk\.spec\.ts/,
      dependencies: ["admin-setup", "fresh-store"],
    },
```

and in the `chromium` project: `dependencies: ["admin-setup", "fresh-store", "ooh-walk"]`, and add `/phase4-walk\.spec\.ts/` to its `testIgnore`.

**The walk's flow** (each numbered item is one `test` in a serial describe; the spec's list, in order):

1. **The empty store.** The viewer's 2.3 shows "No data yet", "This page needs the Billboard master sheet file." and "Not uploaded yet. The admin uploads it on this page.", with no edit button. The admin's 2.3 shows "Upload master sheet" and "Add billboard", and no "Paste from Excel". Home: when the store has FY data, the OOH card shows "This page needs the Billboard master sheet file."; without FY data there is no OOH card.
2. **Way 1, Add billboard** on the empty page: the walk's own site, live, ending in 20 days, no pin. Start = today − 30 days, end = today + 20 days (51 days), cost 5,10,000, so 10,000 a day. The table shows "Not on map", Contract "5,10,000" and Per month "3,04,167" (10,000 × 365 ÷ 12, whole taka).
3. **Way 2, Set on map:** the site's pin lands in Dhaka.
4. **A photo; hover and click a pin:** a photo is added to the site. Hovering its pin shows the tooltip with the photo, and clicking it opens the site pop-up with the photo.
5. **Way 3, his master sheet** through Upload master sheet: "40 billboard rows read. 0 update existing sites, 40 are new. 1 site already in the dashboard is not in this sheet and will be kept." Then "Update 40 sites", and the Sites card reads 41.
6. **Way 4, Paste from Excel:** one row is added, and the Sites card reads 42.
7. **Cost by day:** the walk's site's FY cell, and the "Billboard cost FY" card, by hand.
8. **Click a division:** clicking Dhaka on the map sets it pressed, dims the other divisions and shows only Dhaka's pins; "Reset map" clears it.
9. **Edit, then delete and restore** from Upload History: the cost changes to 6,12,000; the site is deleted; restoring the version before the delete brings it back with its photo.
10. **Home's OOH snapshot (admin):** the figures, the amber count, the ending table and "+n more", all by hand; the mini map opens 2.3; the Business filter narrows it.
11. **The viewer's view:** 2.3 has no edit control; Home's OOH figures equal the admin's.
12. **Dark mode and phone width:** Home and 2.3 at 1440 and 390 px, light and dark. No sideways page scroll, readable OOH card text (4.5:1), and full-page screenshots for each.

- [ ] **Step 1: Move the helpers.** Create `e2e/ooh-helpers.ts` with the names listed under Produces, cut verbatim from `e2e/ooh-edit.spec.ts` (with the imports they need, and `OOH_PAGE` in place of `PAGE` inside `open`). In `ooh-edit.spec.ts`, import them. Keep `const PAGE = OOH_PAGE;` there if other lines use `PAGE`.

Run: `npx playwright test e2e/ooh-edit.spec.ts`
Expected: PASS, the same tests as before the move.

Commit:

```bash
git add e2e/ooh-helpers.ts e2e/ooh-edit.spec.ts
git commit -m "test(ooh): share the OOH e2e helpers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 2: Write the walk.** The 2.3 flows reuse the exact locators and texts that `e2e/ooh-edit.spec.ts` already proves (cases 2–9). For the division click (item 8), reuse the assertions of `e2e/ooh-page.spec.ts` "the map: SL 1's pin tooltip and pop-up, a division filter and Reset, zoom" (its Mymensingh part), pointed at Dhaka through `dhakaPoint`.

```ts
// e2e/phase4-walk.spec.ts
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { clientFile, hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { readOohSites } from "../src/lib/ingest/readers/ooh-sites";
import type { OohSite } from "../src/lib/ooh/site";
import { getCatalog } from "../src/store/catalog";
import { getActiveData, listHistory } from "../src/store/datasets";
import { chooseBusiness, XLSX_TYPE } from "./helpers";
import {
  activeSites, dhaka, dhakaPoint, dhakaSites, kpiSites, loaded, mapSvg, open, openDialog, parts, pinOf, readability, rowOf,
  scrolled, themeToggle, toast, toolbar, withE2eStore, banner,
} from "./ooh-helpers";
import { OOH_MASTER, seedOohSites } from "./ooh-seed";

// Phase 4 walk (tracker p4-90): the Phase 4 user flow from an empty store, with his real master sheet. All four ways to
// add a site, a photo, cost by day, a pin's hover and click, a division click, edit, delete and restore, Home's OOH
// snapshot, the viewer's view, dark mode and a phone. Expected values come from his sheet, the e2e store or a hand
// calculation here, never from the pages' builders. It runs in its own project before the specs that seed OOH sites,
// and seeds his 40 sites at the end, the baseline those specs expect.
test.describe.configure({ mode: "serial", timeout: 180_000 });
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const SITE = "E2E Walk Site";
const PASTED = "E2E Walk Paste";

// --- The cost rule and dates, by hand -------------------------------------------------------------------------------
const DAY = 86_400_000;
const utc = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return Date.UTC(y, m - 1, dd); };
const addDays = (d: string, n: number) => new Date(utc(d) + n * DAY).toISOString().slice(0, 10);
const span = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY) + 1; // both dates count
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const ok = (s: OohSite) => ISO.test(s.start) && ISO.test(s.end) && s.end >= s.start;
const perDay = (s: OohSite) => (ok(s) && s.cost !== null && s.cost > 0 ? s.cost / span(s.start, s.end) : 0);
const inside = (s: OohSite, lo: string, hi: string) => { const a = s.start > lo ? s.start : lo, b = s.end < hi ? s.end : hi; return ok(s) && b >= a ? span(a, b) : 0; };
const lastDay = (month: string) => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const mn2 = (taka: number) => (taka / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const taka = (n: number) => Math.round(n).toLocaleString("en-IN");
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const FY = Number(TODAY.slice(5, 7)) >= 7 ? Number(TODAY.slice(0, 4)) : Number(TODAY.slice(0, 4)) - 1;
const FY_LO = `${FY}-07-01`, FY_HI = `${FY + 1}-06-30`;
const FY_SHORT = `${FY}-${String((FY + 1) % 100).padStart(2, "0")}`;
const MONTH = TODAY.slice(0, 7);
const live = (s: OohSite) => ok(s) && s.start <= TODAY && TODAY <= s.end;
const endsIn = (s: OohSite) => (ISO.test(s.end) && s.end >= TODAY ? span(TODAY, s.end) - 1 : -1);
const inBox = (s: OohSite) => s.lat !== null && s.lng !== null && s.lat >= 20.5 && s.lat <= 26.7 && s.lng >= 88 && s.lng <= 92.8;
const START = addDays(TODAY, -30), END = addDays(TODAY, 20); // 51 days

/** Home's OOH figures and ending rows, by hand, for a set of sites. */
function homeByHand(sites: OohSite[]) {
  const ending = sites.filter((s) => { const n = endsIn(s); return n >= 0 && n <= 60; })
    .sort((a, b) => a.end.localeCompare(b.end) || a.location.localeCompare(b.location, "en") || a.id.localeCompare(b.id));
  const liveSites = sites.filter(live);
  const ends = (n: number) => (n === 0 ? "today" : `in ${n} ${n === 1 ? "day" : "days"}`);
  return {
    values: [String(sites.length), mn2(sites.reduce((t, s) => t + perDay(s) * inside(s, FY_LO, FY_HI), 0)),
      mn2(liveSites.reduce((t, s) => t + perDay(s) * inside(s, `${MONTH}-01`, lastDay(MONTH)), 0)), String(ending.length)],
    pinned: sites.filter(inBox).length,
    live: liveSites.length,
    rows: ending.slice(0, 6).map((s) => [s.location, s.brand, ends(endsIn(s))]),
    more: ending.length > 6 ? `+${ending.length - 6} more on the OOH page` : null,
  };
}

// --- Page helpers ---------------------------------------------------------------------------------------------------
const oohCard = (page: Page) => page.getByTestId("home-ooh");
const openHome = async (page: Page) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
  await expect(page.getByRole("status", { name: /^Loading/ })).toHaveCount(0);
};
/** The four figure values as the card shows them (value only, without the unit). */
const homeValues = async (page: Page) => {
  const figs = oohCard(page).getByTestId("home-ooh-figure");
  await expect(figs).toHaveCount(4);
  return Promise.all((await figs.all()).map(async (f) => ((await f.locator("dd").first().textContent()) ?? "").replace(/\s*BDT Mn$/, "").trim()));
};
const noSideScroll = async (page: Page, width: number, what: string) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth), what).toBeLessThanOrEqual(width);
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });

let admin: BrowserContext;
let viewer: BrowserContext;
let page: Page;
let jpeg: Buffer;
let photoId: string;
let beforeDelete: number;

test.beforeAll(async ({ browser }, testInfo) => {
  test.skip(!hasClientFiles, "client files not present");
  expect(await activeSites(), "the walk starts with no OOH sites dataset (run it through its own project)").toBeNull();
  const { baseURL, storageState } = testInfo.project.use;
  admin = await browser.newContext({ baseURL, storageState, viewport: { width: 1440, height: 900 } });
  viewer = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
  page = await admin.newPage();
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 200;
    const g = c.getContext("2d")!;
    g.fillStyle = "#1e2a5a";
    g.fillRect(0, 0, 320, 200);
    g.fillStyle = "#f59e0b";
    g.fillRect(40, 40, 240, 120);
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  });
  jpeg = Buffer.from(b64, "base64");
});

test.afterAll(async () => {
  try {
    // His 40 sites with the seed's ids: the baseline the chromium project's OOH specs check for.
    if (hasClientFiles) await seedOohSites();
  } finally {
    await admin?.close();
    await viewer?.close();
  }
});

test("1. the empty store: 2.3's empty state for the viewer and the admin; Home's OOH card follows the Home rule", async () => {
  const vp = await viewer.newPage();
  try {
    await vp.goto("/ooh");
    await expect(vp.getByText("No data yet", { exact: true })).toBeVisible();
    await expect(vp.getByText("This page needs the Billboard master sheet file.")).toBeVisible();
    await expect(vp.getByText("Not uploaded yet. The admin uploads it on this page.")).toBeVisible();
    for (const name of ["Upload master sheet", "Paste from Excel", "Add billboard"]) await expect(vp.getByRole("button", { name, exact: true }), name).toHaveCount(0);
  } finally {
    await vp.close();
  }
  await page.goto("/ooh");
  await expect(toolbar(page).getByRole("button", { name: "Upload master sheet", exact: true })).toBeVisible();
  await expect(toolbar(page).getByRole("button", { name: "Add billboard", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Paste from Excel", exact: true })).toHaveCount(0);

  const fy = await withE2eStore((store) => getActiveData(store, "fy"));
  await openHome(page);
  if (fy) {
    await expect(oohCard(page)).toBeVisible();
    await expect(oohCard(page).getByText("This page needs the Billboard master sheet file.")).toBeVisible();
    await expect(oohCard(page).getByText("Upload it on the OOH page.")).toBeVisible();
  } else {
    await expect(oohCard(page), "no FY data and no OOH sites: Home shows no OOH card").toHaveCount(0);
  }
});

test("2. way 1, Add billboard on the empty page: a live site ending in 20 days, with no pin", async () => {
  await page.goto("/ooh");
  const dialog = await openDialog(page, toolbar(page).getByRole("button", { name: "Add billboard", exact: true }));
  await dialog.getByLabel("Location*", { exact: true }).fill(SITE);
  await dialog.getByLabel("Brand", { exact: true }).fill("ACI Pure Salt");
  await dialog.getByLabel("Start", { exact: true }).fill(START);
  await dialog.getByLabel("End", { exact: true }).fill(END);
  await dialog.getByLabel("Cost (BDT)", { exact: true }).fill("510000");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(toast(page, `Added ${SITE}.`)).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Edit billboard" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await open(page);
  expect(await kpiSites(page)).toBe(1);
  const row = rowOf(page, SITE);
  await expect(row.getByText("Not on map", { exact: true }).first()).toBeVisible();
  await expect(row.locator("td").nth(9)).toHaveText(taka(510000)); // 5,10,000
  expect(span(START, END)).toBe(51);
  await expect(row.locator("td").nth(10)).toHaveText(taka(((510000 / 51) * 365) / 12)); // 3,04,167
  await expect(row.getByText("Live", { exact: true })).toBeVisible();
});

test("3. way 2, Set on map: a click in Dhaka places the site's pin there", async () => {
  await open(page);
  const setOnMap = page.getByRole("button", { name: `Set on map: ${SITE}`, exact: true });
  await expect(async () => {
    await setOnMap.click({ timeout: 2_000 });
    await expect(banner(page)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await scrolled(page);
  const at = await dhakaPoint(page);
  expect(at, "a free point inside Dhaka").not.toBeNull();
  await page.mouse.click(at!.x, at!.y);
  await expect(toast(page, `Saved the pin for ${SITE}.`)).toBeVisible();
  await expect(pinOf(page, SITE)).toHaveCount(1);
  await expect(rowOf(page, SITE).locator("td").nth(3)).toHaveText("Dhaka");
});

test("4. a photo, then the pin: hover shows the tooltip with the photo, a click opens the pop-up with it", async () => {
  await open(page);
  const dialog = await openDialog(page, page.getByRole("button", { name: `Add a photo of ${SITE}`, exact: true }));
  await dialog.getByLabel("Choose a photo").setInputFiles({ name: "billboard.jpg", mimeType: "image/jpeg", buffer: jpeg });
  const thumb = dialog.getByRole("img", { name: `Photo 1 of ${SITE}` });
  await expect(thumb).toBeVisible({ timeout: 30_000 });
  await loaded(thumb);
  photoId = /\/api\/ooh\/photos\/([0-9a-f]{32})$/.exec((await thumb.getAttribute("src"))!)![1];
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await mapSvg(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
  const pin = pinOf(page, SITE);
  const tooltip = page.getByRole("tooltip");
  await expect(async () => {
    await page.mouse.move(0, 0);
    await pin.hover();
    await expect(tooltip).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(tooltip).toContainText(SITE);
  await expect(tooltip.locator("img")).toHaveAttribute("src", `/api/ooh/photos/${photoId}`);

  await pin.click();
  const popup = page.getByRole("dialog");
  await expect(popup).toContainText(SITE);
  const big = popup.locator(`img[src="/api/ooh/photos/${photoId}"]`).first();
  await expect(big).toBeVisible();
  await loaded(big);
  await page.keyboard.press("Escape");
  await expect(popup).toBeHidden();
});

test("5. way 3, his master sheet through Upload master sheet: 40 new, the walk's site kept", async () => {
  const rows = readOohSites(openWorkbook(new Uint8Array(clientFile(OOH_MASTER)))).data;
  expect(rows).toHaveLength(40);
  await open(page);
  const dialog = await openDialog(page, toolbar(page).getByRole("button", { name: "Upload master sheet", exact: true }));
  await dialog.getByLabel("Choose the master sheet").setInputFiles({ name: OOH_MASTER, mimeType: XLSX_TYPE, buffer: clientFile(OOH_MASTER) });
  const preview = dialog.getByTestId("ooh-master-preview");
  await expect(preview).toBeVisible({ timeout: 30_000 });
  // His rows have SLs and locations the walk's one site does not share: none updates it, so it is kept.
  await expect(preview.locator("p").nth(1)).toHaveText("40 billboard rows read. 0 update existing sites, 40 are new. 1 site already in the dashboard is not in this sheet and will be kept.");
  await dialog.getByRole("button", { name: "Update 40 sites", exact: true }).click();
  await expect(toast(page, "40 billboard sites updated from the master sheet.")).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect.poll(() => kpiSites(page)).toBe(41);
  await expect(rowOf(page, SITE)).toHaveCount(1);
});

test("6. way 4, Paste from Excel: one row added", async () => {
  await open(page);
  const dialog = await openDialog(page, toolbar(page).getByRole("button", { name: "Paste from Excel", exact: true }));
  const row = ["", PASTED, "ACI Pure Salt", "20x10 ft", START, END, "51,000", "E2E Vendor", "23.75", "90.4"];
  await dialog.getByLabel("Rows from Excel").fill(row.join("\t"));
  const preview = dialog.getByTestId("ooh-paste-preview");
  await expect(preview.getByRole("heading", { name: "1 row to add", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Add 1 site", exact: true }).click();
  await expect(toast(page, "Pasted 1 site")).toBeVisible();
  await expect.poll(() => kpiSites(page)).toBe(42);
  await expect(rowOf(page, PASTED)).toHaveCount(1);
});

test("7. cost by day: the walk's site's FY cell and the FY cost card, worked out here", async () => {
  await open(page);
  const site = (await activeSites())!.data.find((s) => s.location === SITE)!;
  await expect(rowOf(page, SITE).locator("td").nth(11)).toHaveText(taka(10000 * inside(site, FY_LO, FY_HI)));
  const all = (await activeSites())!.data;
  const fyMn = mn2(all.reduce((t, s) => t + perDay(s) * inside(s, FY_LO, FY_HI), 0));
  await expect(page.getByTestId("ooh-kpi-fycost").locator(":scope > div > p > span").first()).toHaveText(fyMn);
});

test("8. a division click: Dhaka is pressed and only its pins show; Reset clears it", async () => {
  await open(page);
  await mapSvg(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
  const n = await dhakaSites(page);
  expect(n).toBeGreaterThan(0);
  await page.mouse.move(0, 0);
  const at = await dhakaPoint(page);
  expect(at, "a free point on Dhaka").not.toBeNull();
  await page.mouse.click(at!.x, at!.y);
  await expect(dhaka(page)).toHaveAttribute("aria-pressed", "true");
  // The other divisions are dimmed, and only Dhaka's pins stay (the checks of ooh-page.spec.ts, for Dhaka).
  for (const p of await mapSvg(page).locator("path[data-division]").all()) {
    const name = (await p.getAttribute("data-division"))!;
    await expect(p, name).toHaveAttribute("opacity", name === "Dhaka" ? "1" : "0.3");
  }
  const pins = page.getByTestId("ooh-pin");
  await expect(pins).toHaveCount(n);
  await expect(pinOf(page, SITE)).toHaveCount(1);
  const outside = await mapSvg(page).evaluate((el) => {
    const svg = el as unknown as SVGSVGElement;
    const others = [...svg.querySelectorAll<SVGPathElement>("path[data-division]")].filter((p) => p.dataset.division !== "Dhaka");
    return [...svg.querySelectorAll<SVGGElement>("[data-testid=ooh-pin]")].flatMap((g) => {
      const m = /translate\(([-\d.e]+) ([-\d.e]+)\)/.exec(g.getAttribute("transform")!)!;
      const pt = { x: Number(m[1]), y: Number(m[2]) };
      return others.filter((p) => p.isPointInFill(pt)).map((p) => `${g.getAttribute("aria-label")} in ${p.dataset.division}`);
    });
  });
  expect(outside).toEqual([]);

  await page.getByRole("button", { name: "Reset map" }).click();
  await expect(dhaka(page)).toHaveAttribute("aria-pressed", "false");
  const pinned = (await activeSites())!.data.filter(inBox).length;
  await expect(pins).toHaveCount(pinned);
  for (const p of await mapSvg(page).locator("path[data-division]").all()) await expect(p).toHaveAttribute("opacity", "1");
});

test("9. Edit the cost, Delete the site, then Restore it from Upload History with its photo", async () => {
  await open(page);
  let dialog = await openDialog(page, page.getByRole("button", { name: `Edit ${SITE}`, exact: true }));
  await dialog.getByLabel("Cost (BDT)", { exact: true }).fill("612000");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(toast(page, `Saved ${SITE}.`)).toBeVisible();
  await expect(rowOf(page, SITE).locator("td").nth(9)).toHaveText(taka(612000));

  beforeDelete = (await activeSites())!.versionId;
  dialog = await openDialog(page, page.getByRole("button", { name: `Edit ${SITE}`, exact: true }));
  await dialog.getByRole("button", { name: "Delete site", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Delete site" });
  await expect(confirm.locator("p").first()).toHaveText(`Delete ${SITE}? You can restore it from Upload History.`);
  await confirm.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(toast(page, `Deleted ${SITE}.`)).toBeVisible();
  await expect(rowOf(page, SITE)).toHaveCount(0);

  const history = await withE2eStore((store) => listHistory(store, { limit: 200 }));
  const at = history.findIndex((r) => r.versionId === beforeDelete);
  expect(at).toBeGreaterThan(0);
  await page.goto("/data-entry?tab=history");
  const row = page.getByTestId("history-table").locator("tbody tr").nth(at);
  page.once("dialog", (d) => void d.accept());
  await row.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(toast(page, `Restored. ${history[at].label} uses this upload again.`)).toBeVisible();
  await expect.poll(async () => (await activeSites())?.versionId).toBe(beforeDelete);
  await open(page);
  await expect(rowOf(page, SITE)).toHaveCount(1);
  await expect(page.getByRole("button", { name: `Photos of ${SITE}`, exact: true }).locator("img")).toHaveAttribute("src", `/api/ooh/photos/${photoId}`);
});

test("10. Home's OOH snapshot: the figures, the amber count, the ending table and the mini map, worked out here", async () => {
  const sites = (await activeSites())!.data;
  const want = homeByHand(sites);
  await openHome(page);
  await expect(oohCard(page)).toBeVisible();
  await expect(oohCard(page).getByText(`OOH snapshot · FY ${FY_SHORT}`)).toBeVisible();
  expect(await homeValues(page)).toEqual(want.values);
  await expect(oohCard(page).getByText(`${want.pinned} on the map`, { exact: true })).toBeVisible();
  // The walk's own site ends in 20 days, so the count is above 0 and amber.
  expect(Number(want.values[3])).toBeGreaterThan(0);
  await expect(oohCard(page).locator('dd[data-warn="true"]')).toHaveCount(1);
  const cells = oohCard(page).getByTestId("home-ooh-ending").locator("tbody tr");
  await expect(cells).toHaveCount(want.rows.length);
  for (const [i, r] of want.rows.entries()) await expect(cells.nth(i).locator("td")).toHaveText(r);
  if (want.more) await expect(oohCard(page).getByText(want.more, { exact: true })).toBeVisible();
  else await expect(oohCard(page).getByText(/more on the OOH page$/)).toHaveCount(0);
  await expect(oohCard(page).getByTestId("home-ooh-map").locator("[data-pin]")).toHaveCount(want.pinned);
  // Home and 2.3 agree: Sites and FY cost equal the 2.3 cards.
  await oohCard(page).getByTestId("home-ooh-map").click();
  await expect(page).toHaveURL(/\/ooh$/);
  await expect.poll(() => kpiSites(page)).toBe(sites.length);
  await expect(page.getByTestId("ooh-kpi-fycost").locator(":scope > div > p > span").first()).toHaveText(want.values[1]);

  // The Business filter: the business with the most sites by the brand rule worked out here.
  const pick = await withE2eStore(async (store) => {
    const catalog = await getCatalog(store);
    const bizOf = (brand: string) => {
      for (const p of parts(brand)) {
        const b = catalog.brandOf(p);
        if (b && catalog.businesses.some((x) => x.slug === b.businessSlug)) return b.businessSlug;
      }
      return null;
    };
    return catalog.businesses.filter((b) => !b.hidden)
      .map((b) => ({ name: b.name, sites: sites.filter((s) => bizOf(s.brand) === b.slug) }))
      .sort((a, b) => b.sites.length - a.sites.length)[0];
  });
  expect(pick, "the fresh-store specs leave at least one business").toBeDefined();
  await openHome(page);
  try {
    await chooseBusiness(page, pick.name);
    if (pick.sites.length) {
      await expect.poll(() => homeValues(page)).toEqual(homeByHand(pick.sites).values);
    } else {
      await expect(oohCard(page).getByText(`No billboard sites for ${pick.name}.`, { exact: true })).toBeVisible();
    }
  } finally {
    await chooseBusiness(page, "All businesses");
    await expect.poll(() => homeValues(page)).toEqual(want.values);
  }
});

test("11. the viewer's view: 2.3 has no edit control; Home's OOH figures equal the admin's", async () => {
  const want = homeByHand((await activeSites())!.data);
  const vp = await viewer.newPage();
  try {
    await open(vp);
    await expect(toolbar(vp)).toHaveCount(0);
    await expect(vp.getByRole("button", { name: /^(Edit|Set on map|Move pin)\b/ })).toHaveCount(0);
    await expect(vp.getByText("+ Photo", { exact: true })).toHaveCount(0);
    await openHome(vp);
    expect(await homeValues(vp)).toEqual(want.values);
  } finally {
    await vp.close();
  }
});

test("12. dark mode and phone width: Home and 2.3 at 1440 and 390, light and dark, readable and with no sideways scroll", async () => {
  const html = page.locator("html");
  const setTheme = async (dark: boolean) => {
    const to = dark ? "Dark mode" : "Light mode";
    if (!(await themeToggle(page, to).isVisible())) return; // already in that theme
    await expect(async () => {
      await themeToggle(page, to).click({ timeout: 2_000 });
      if (dark) await expect(html).toHaveClass(/(^|\s)dark(\s|$)/, { timeout: 2_000 });
      else await expect(html).not.toHaveClass(/(^|\s)dark(\s|$)/, { timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
  };
  try {
    for (const dark of [false, true]) {
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await openHome(page);
        if (width >= 768) await setTheme(dark);
        await expect(oohCard(page)).toBeVisible();
        await noSideScroll(page, width, `Home at ${width}`);
        const { texts } = await readability(oohCard(page));
        for (const t of texts) expect(t.ratio, `"${t.text}" (${t.tag}) at ${width}, ${dark ? "dark" : "light"}`).toBeGreaterThanOrEqual(4.5);
        await shot(page, `home-${width}-${dark ? "dark" : "light"}`);
        await open(page);
        await noSideScroll(page, width, `2.3 at ${width}`);
        await shot(page, `ooh-${width}-${dark ? "dark" : "light"}`);
      }
    }
  } finally {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page);
    await setTheme(false);
    await expect(html).not.toHaveClass(/(^|\s)dark(\s|$)/);
  }
});
```

Note for this step: the theme toggle shows only at 768 px and wider (`ready` in `ooh-helpers.ts` checks it the same way), so test 12 sets the theme at 1440 first; the theme then holds at 390 for the same page.

- [ ] **Step 3: Add the project to `playwright.config.ts`** as shown above.

- [ ] **Step 4: Run the walk**

Run: `npx playwright test --project=ooh-walk`
Expected: admin-setup, empty-store and fresh-store run first, then the 12 walk tests PASS. The screenshots are in `test-results/` (8 files: home and 2.3, at 1440 and 390, light and dark). Look at each one and fix anything that looks broken before going on.

- [ ] **Step 5: Run the OOH and Home specs after it**, to prove the walk leaves the store as they expect:

Run: `npx playwright test e2e/ooh-edit.spec.ts e2e/ooh-page.spec.ts e2e/home.spec.ts e2e/phase3-walk.spec.ts`
Expected: PASS (the `ooh-walk` project runs first as a dependency). `ooh-edit.spec.ts` case 2 checks that its baseline is the seeded 40, so it proves the walk's `afterAll`.

- [ ] **Step 6: Commit**

```bash
git add e2e/phase4-walk.spec.ts playwright.config.ts
git commit -m "test(phase4): the Phase 4 walk from an empty store (four ways to add, photo, cost by day, map, edit/delete/restore, Home snapshot, viewer, dark, phone)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## After the tasks

1. Final whole-branch review (most capable model) on `git merge-base main HEAD..HEAD`, with the Minor findings from the task reviews.
2. Release checks: `npm ci`, `npm audit --omit=dev`, the full `npx vitest run`, `npx next build`, the full `npx playwright test` (known outside this branch: `competitors.spec.ts` fails on the old Neon page; `ooh-page.spec.ts:352` has been flaky once). Secrets scan: `gitleaks` is not installed, so say so in the finish report.
3. Merge `--no-ff` into main, push main and `phase4-ooh-home` to `personal`. Tick p4-08 and p4-90 in the tracker. The gate p4-09 is Sadril's own browser check.
