# Phase 4 slice A: OOH page (2.3), read-only — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the being-built `/ooh` page with page 2.3 OOH Media Performance, read-only for everyone. It shows KPI cards, an SVG map of Bangladesh's 8 divisions with pins, a division table, billboard cost by month, all sites, a site pop-up, and two charts from the FY report.

**Architecture:**
- Small pure modules under `src/lib/ooh/`: the site shape, the cost-by-day rule, divisions and map geometry, and a site's business. They sit behind a pure page builder, `src/lib/pages/ooh.ts`, which works out every figure and text.
- The server page renders the builder's output. Only the map, the sites table and the site pop-up are client components, and they share one small context.
- The sites data is the active version of the `ooh-sites` dataset, an `OohSite[]`. Slice B writes it. In this slice, tests seed it.

**Tech Stack:** Next.js 16 App Router (cacheComponents: `await connection()` inside `<Suspense>`), React 19, TypeScript strict, Tailwind 4, shadcn on base-ui, Drizzle + libsql store, Vitest, Playwright.

**Spec:** `docs/spine/specs/2026-12-02-phase4-ooh-design.md` (slice A). **Branch:** `phase4-ooh-page`.

## Global Constraints

- PRD v2.1 wins over his template. Decisions in the spec win over both.
- **Units:**
  - KPI cards, the division table and the charts show BDT Mn with 2 decimals (`formatMn` / `mnText` from `src/lib/pages/fy-spend.ts`).
  - The all-sites table and the site pop-up show whole BDT (`formatTaka` from `src/lib/money.ts`, en-IN lakh grouping "3,26,094", the same as 5.4; Sadril, 2 Dec).
  - Round only at display. Builders keep full precision, or `r6` for Mn.
- **Cost rule:**
  - days = end − start + 1.
  - A month's share = cost ÷ days × the days of that month inside start..end.
  - An FY's share = the sum of its months, July to June.
  - A site with no cost, no valid dates, or end < start adds nothing.
  - Per month = cost ÷ days × 365 ÷ 12.
- **Live** = start ≤ today ≤ end, where today is `todayDhaka()` (Asia/Dhaka).
- **Division:**
  - A pin inside an outline belongs to that division.
  - A pin inside the box (lat 20.5–26.7, lng 88–92.8) but outside all outlines goes to the nearest outline.
  - No pin, or a pin outside the box, means no division ("Not on map"). Never guess from words.
- **Site business:** split the brand text on "/" and line breaks. The business of the first part that `catalog.brandOf` finds wins. If none is found, there is no business. Never guess.
- **Division colours:** Dhaka #e08a1e, Chattogram #3c9447, Rajshahi #1f74bb, Khulna #c13b7b, Barishal #2c3f8c, Sylhet #cf3f3a, Rangpur #7a4fa0, Mymensingh #118a83. White borders.
- **Map credit text, exact:** "Boundaries: BBS / OCHA via geoBoundaries (CC BY 4.0)".
- **Front end:** every UI task (Tasks 5, 6) loads the `design-taste-frontend` skill before writing UI, and works inside the project's conventions:
  - the Wix dashboard + Mixpanel references;
  - the existing shared components (`StatCard`, `StatGrid`, `Card`, `Table`, `Dialog`, `SegmentedLinks`, `NoDataYet`, `PageHeader`, `BusinessFilter`);
  - the navy palette and dark mode (the `dark:` classes);
  - no new UI library.
- **No new npm dependency.** The map is plain SVG.
- **Phone width:** the page never scrolls sideways at 375 px. Wide tables scroll inside their card, in a focusable region.
- Viewers and the admin see the same page in this slice. There are no edit controls.
- Names from his files are React text, never HTML.
- Tests use his real files in `Asset/xlsx/` and the answer key in `Asset/MediaMind_SelfHost_v2.1/media-mind-selfhost/source/data/`. Expected values come from his cells, the answer key, or a hand calculation in the test, never from the builder. Real-file tests use `describe.skipIf(!hasClientFiles)`.
- Small commits, one per task at least. Messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Security constraints** (from `security-standard` §1, the rules this slice can touch):
- Rule 1, no secrets in code: API keys, tokens, passwords, signing secrets and connection strings live only in git-ignored env files and the host's secret store. Never in source, tests, docs, fixtures, client bundles or commit history.
- Rule 2, server env never reaches the client: only variables explicitly meant for the browser (e.g. a `NEXT_PUBLIC_` prefix) are bundled.
- Rule 3, every route is authenticated and authorised on the server. `/ooh` is a viewer page: read-only, no write path in this slice. Viewer pages need no sign-in by the project's auth context.
- Rule 6, parameterised queries only. All store access goes through `src/store/` (Drizzle), never string-built SQL.
- Rule 9, input is validated on the server. The URL params `fy` and `metric` are parsed with an allowlist in `parseOohParams`, and anything else falls back to the default.
- Rule 11, tests never touch production. Unit tests use `createTestStore()`. The e2e seed writes only to `process.env.E2E_DATA_DIR`, and refuses to run when it is unset.
- Section 2 items for this branch: no secret in the diff; no new dependency; refusals carry no stack trace or path. No route, cookie, upload or service is added.

---

## File structure (seams)

| File | Responsibility | Seam |
|---|---|---|
| `src/lib/ooh/site.ts` | The stored site shape, and the conversion from a reader row | `OohSite`, `OOH_SITES_KEY`, `siteFromRow`, `hasPin` |
| `src/lib/ooh/cost.ts` | The cost-by-day rule, live, and the FYs a site touches | `siteDays`, `monthCost`, `fyCost`, `perMonth`, `isLive`, `fyStartsOf` |
| `src/lib/ooh/division-outlines.json` | His 8 division outlines (data, copied verbatim) | — |
| `src/lib/ooh/divisions.ts` | Division names, colours, capitals, and point → division | `DIVISIONS`, `DivisionName`, `divisionOf`, `inBangladeshBox` |
| `src/lib/ooh/map-geometry.ts` | Projection and SVG paths for the map | `MAP_VIEWBOX`, `project`, `unproject`, `DIVISION_PATHS` |
| `src/lib/ooh/business.ts` | A site's brand parts and business | `brandParts`, `siteBusiness` |
| `src/lib/pages/ooh.ts` | The 2.3 page builder: every figure and text | `oohView`, `parseOohParams`, `OohView` and its parts |
| `src/components/data/stacked-columns.tsx` | Shared stacked-column chart, server-renderable | `StackedColumns` |
| `src/app/(modules)/ooh/page.tsx` | The server page: load, build, render | — |
| `src/app/(modules)/ooh/ooh-body.tsx` | The server layout of the builder's output | `OohBody` |
| `src/app/(modules)/ooh/ooh-sites-context.tsx` | Client context: focus a pin, open a site | `OohSitesProvider`, `useOohSites` |
| `src/app/(modules)/ooh/ooh-map.tsx` | Client SVG map plus the division table | `OohMapCard` |
| `src/app/(modules)/ooh/sites-table.tsx` | Client all-sites table | `SitesTable` |
| `src/app/(modules)/ooh/site-dialog.tsx` | Client site pop-up | `SiteDialog` |
| `e2e/ooh-seed.ts` | Seeds the e2e store with his master sheet | `seedOohSites` |
| `e2e/ooh-page.spec.ts` | The slice A browser test | — |

---

### Task 1: Site shape and the cost-by-day rule

**Files:**
- Create: `src/lib/ooh/site.ts`, `src/lib/ooh/cost.ts`
- Test: `src/lib/ooh/site.test.ts`, `src/lib/ooh/cost.test.ts`

**Interfaces:**
- Consumes: `OohSiteRow` and `readOohSites` from `src/lib/ingest/readers/ooh-sites.ts`; `isIsoDate`, `addDays`, `daysInMonth` from `src/lib/month.ts`; `fyMonths` from `src/lib/fy.ts`.
- Produces:
  ```ts
  // site.ts
  export const OOH_SITES_KEY = "ooh-sites";
  export type OohSite = {
    id: string; sl: number | null; location: string; city: string; brand: string; size: string;
    start: string; end: string; cost: number | null; vendor: string; lat: number | null; lng: number | null; photos: string[];
  };
  export function siteFromRow(row: OohSiteRow, id: string): OohSite;
  export function hasPin(s: Pick<OohSite, "lat" | "lng">): s is Pick<OohSite, "lat" | "lng"> & { lat: number; lng: number };
  // cost.ts
  type Dated = Pick<OohSite, "start" | "end" | "cost">;
  export function siteDays(s: Dated): number | null;          // null when it cannot be spread
  export function monthCost(s: Dated, month: string): number; // BDT, full precision; month "YYYY-MM"
  export function fyCost(s: Dated, fyStart: number): number;  // BDT
  export function perMonth(s: Dated): number | null;          // BDT; null when it cannot be spread
  export function canSpread(s: Dated): boolean;
  export function isLive(s: Pick<OohSite, "start" | "end">, today: string): boolean;
  export function fyStartsOf(s: Pick<OohSite, "start" | "end">): number[]; // FYs the valid period touches, ascending
  ```

- [ ] **Step 1: Write the failing tests**

`src/lib/ooh/site.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { readOohSites } from "@/lib/ingest/readers/ooh-sites";
import { openWorkbook } from "@/lib/ingest/workbook";
import { answerKey, clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { hasPin, siteFromRow } from "./site";

const MASTER = "ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx";

describe("siteFromRow", () => {
  it("turns blanks into null or empty text and keeps the id", () => {
    const s = siteFromRow({ sl: "", location: "X", brand: "B", size: "", start: "2 Nov", end: "", cost: "", vendor: "", lat: "", lng: "" }, "s1");
    expect(s).toEqual({ id: "s1", sl: null, location: "X", city: "", brand: "B", size: "", start: "", end: "", cost: null, vendor: "", lat: null, lng: null, photos: [] });
    expect(hasPin(s)).toBe(false);
  });
});

describe.skipIf(!hasClientFiles)("siteFromRow on his master sheet", () => {
  it("keeps every field of his 40 sites (answer key sites.json)", () => {
    const rows = readOohSites(openWorkbook(new Uint8Array(clientFile(MASTER)))).data;
    const key = Object.values(answerKey<Record<string, Record<string, unknown>>>("sites.json")).sort((a, b) => Number(a.sl) - Number(b.sl));
    const sites = rows.map((r, i) => siteFromRow(r, `s${i + 1}`));
    expect(sites).toHaveLength(40);
    sites.forEach((s, i) => {
      const k = key[i];
      expect(s.sl).toBe(k.sl === "" ? null : k.sl);
      expect(s.location).toBe(k.location);
      expect(s.start).toBe(k.start);
      expect(s.end).toBe(k.end);
      expect(s.cost).toBe(k.cost === "" ? null : k.cost);
      expect(s.lat).toBe(k.lat === "" ? null : k.lat);
    });
  });
});
```

`src/lib/ooh/cost.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { canSpread, fyCost, fyStartsOf, isLive, monthCost, perMonth, siteDays } from "./cost";

// His SL 1 (answer key sites.json): 2026-05-04 → 2027-05-03, BDT 326,094. Days worked out by hand:
// May'26 28 (4..31), Jun 30 → FY 2025-26 = 58 days; Jul..Apr'27 = 31+31+30+31+30+31+31+28+31+30 = 304, May'27 3 → FY 2026-27 = 307 days.
const SL1 = { start: "2026-05-04", end: "2027-05-03", cost: 326094 };

describe("cost by day", () => {
  it("counts both end days", () => {
    expect(siteDays(SL1)).toBe(365);
    expect(siteDays({ start: "2026-12-01", end: "2026-12-01", cost: 10 })).toBe(1);
  });
  it("gives each month and FY only its own days", () => {
    expect(monthCost(SL1, "2026-05")).toBeCloseTo((326094 / 365) * 28, 6);
    expect(monthCost(SL1, "2026-07")).toBeCloseTo((326094 / 365) * 31, 6);
    expect(monthCost(SL1, "2027-05")).toBeCloseTo((326094 / 365) * 3, 6);
    expect(monthCost(SL1, "2027-06")).toBe(0);
    expect(fyCost(SL1, 2025)).toBeCloseTo((326094 / 365) * 58, 6);
    expect(fyCost(SL1, 2026)).toBeCloseTo((326094 / 365) * 307, 6);
    expect(fyCost(SL1, 2025) + fyCost(SL1, 2026)).toBeCloseTo(326094, 6);
  });
  it("spreads nothing without cost, without valid dates, or with end before start", () => {
    for (const s of [
      { start: "2026-07-01", end: "2026-07-31", cost: null },
      { start: "", end: "2026-07-31", cost: 100 },
      { start: "2026-07-31", end: "2026-07-01", cost: 100 },
      { start: "2026-02-30", end: "2026-07-01", cost: 100 },
    ]) {
      expect(canSpread(s)).toBe(false);
      expect(siteDays(s)).toBeNull();
      expect(fyCost(s, 2026)).toBe(0);
      expect(perMonth(s)).toBeNull();
    }
  });
  it("per month is cost ÷ days × 365 ÷ 12", () => {
    expect(perMonth(SL1)).toBeCloseTo((326094 / 365) * 365 / 12, 6);
  });
  it("live covers today, both ends included", () => {
    expect(isLive(SL1, "2026-05-04")).toBe(true);
    expect(isLive(SL1, "2027-05-03")).toBe(true);
    expect(isLive(SL1, "2027-05-04")).toBe(false);
    expect(isLive({ start: "", end: "2027-01-01" }, "2026-12-01")).toBe(false);
  });
  it("lists the FYs a period touches", () => {
    expect(fyStartsOf(SL1)).toEqual([2025, 2026]);
    expect(fyStartsOf({ start: "2025-01-01", end: "2026-12-31" })).toEqual([2024, 2025, 2026]);
    expect(fyStartsOf({ start: "", end: "" })).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the tests and see them fail**

Run: `npx vitest run src/lib/ooh`
Expected: FAIL, `Cannot find module './site'` and `'./cost'`.

- [ ] **Step 3: Implement**

`src/lib/ooh/site.ts`:
```ts
import type { OohSiteRow } from "@/lib/ingest/readers/ooh-sites";
import { isIsoDate } from "@/lib/month";

// The stored OOH site: the data of the "ooh-sites" dataset is OohSite[]. `id` never changes (photos hang on it);
// dates are "YYYY-MM-DD" or ""; money is whole-precision BDT as uploaded.

export const OOH_SITES_KEY = "ooh-sites";

export type OohSite = {
  id: string; sl: number | null; location: string; city: string; brand: string; size: string;
  start: string; end: string; cost: number | null; vendor: string; lat: number | null; lng: number | null; photos: string[];
};

const numOrNull = (v: number | ""): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const dateOrEmpty = (v: string): string => (isIsoDate(v) ? v : "");

export function siteFromRow(row: OohSiteRow, id: string): OohSite {
  return {
    id, sl: numOrNull(row.sl), location: row.location, city: row.city ?? "", brand: row.brand, size: row.size,
    start: dateOrEmpty(row.start), end: dateOrEmpty(row.end), cost: numOrNull(row.cost), vendor: row.vendor,
    lat: numOrNull(row.lat), lng: numOrNull(row.lng), photos: [],
  };
}

export function hasPin(s: Pick<OohSite, "lat" | "lng">): s is Pick<OohSite, "lat" | "lng"> & { lat: number; lng: number } {
  return s.lat !== null && s.lng !== null;
}
```

`src/lib/ooh/cost.ts`:
```ts
import { fyMonths } from "@/lib/fy";
import { isIsoDate } from "@/lib/month";
import type { OohSite } from "./site";

// The PRD's OOH cost rule: a contract's cost spread evenly by day, start and end both counted. Pure, full precision.

type Dated = Pick<OohSite, "start" | "end" | "cost">;
const DAY = 86_400_000;
const utc = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return Date.UTC(y, m - 1, dd); };
const validPeriod = (s: Pick<OohSite, "start" | "end">) => isIsoDate(s.start) && isIsoDate(s.end) && s.end >= s.start;

export function canSpread(s: Dated): boolean {
  return validPeriod(s) && s.cost !== null && s.cost > 0;
}

export function siteDays(s: Dated): number | null {
  return canSpread(s) ? Math.round((utc(s.end) - utc(s.start)) / DAY) + 1 : null;
}

/** Days of [a, b] inside [c, d], all "YYYY-MM-DD". */
const overlap = (a: string, b: string, c: string, d: string) => {
  const lo = a > c ? a : c;
  const hi = b < d ? b : d;
  return hi < lo ? 0 : Math.round((utc(hi) - utc(lo)) / DAY) + 1;
};

export function monthCost(s: Dated, month: string): number {
  const days = siteDays(s);
  if (days === null) return 0;
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return (s.cost! / days) * overlap(s.start, s.end, `${month}-01`, `${month}-${String(last).padStart(2, "0")}`);
}

export function fyCost(s: Dated, fyStart: number): number {
  return fyMonths(fyStart).reduce((a, m) => a + monthCost(s, m), 0);
}

export function perMonth(s: Dated): number | null {
  const days = siteDays(s);
  return days === null ? null : (s.cost! / days) * 365 / 12;
}

export function isLive(s: Pick<OohSite, "start" | "end">, today: string): boolean {
  return validPeriod(s) && s.start <= today && today <= s.end;
}

export function fyStartsOf(s: Pick<OohSite, "start" | "end">): number[] {
  if (!validPeriod(s)) return [];
  const fyOf = (d: string) => { const [y, m] = d.split("-").map(Number); return m >= 7 ? y : y - 1; };
  const out: number[] = [];
  for (let f = fyOf(s.start); f <= fyOf(s.end); f++) out.push(f);
  return out;
}
```

- [ ] **Step 4: Run the tests and see them pass**

Run: `npx vitest run src/lib/ooh`
Expected: PASS (all tests in site.test.ts and cost.test.ts).

- [ ] **Step 5: Commit**

```bash
git add src/lib/ooh/site.ts src/lib/ooh/cost.ts src/lib/ooh/site.test.ts src/lib/ooh/cost.test.ts
git commit -m "feat(ooh): site shape and cost-by-day rule

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Divisions and map geometry

**Files:**
- Create: `src/lib/ooh/division-outlines.json`. Copy it byte for byte from `Asset/MediaMind_SelfHost_v2.1/media-mind-selfhost/source/data/divgeo.json`. Its format is `[{ n: string, p: number[][][][] }]`, a MultiPolygon per division as [lng, lat] pairs.
- Create: `src/lib/ooh/divisions.ts`, `src/lib/ooh/map-geometry.ts`
- Test: `src/lib/ooh/divisions.test.ts`, `src/lib/ooh/map-geometry.test.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces:
  ```ts
  // divisions.ts
  export type DivisionName = "Dhaka" | "Chattogram" | "Rajshahi" | "Khulna" | "Barishal" | "Sylhet" | "Rangpur" | "Mymensingh";
  export type Division = { name: DivisionName; color: string; capital: [number, number] /* [lng, lat] */; polygons: number[][][][] };
  export const DIVISIONS: readonly Division[]; // in the outline file's order
  export function inBangladeshBox(lat: number, lng: number): boolean; // lat 20.5–26.7, lng 88–92.8, inclusive
  export function divisionOf(lat: number | null, lng: number | null): DivisionName | null;
  // map-geometry.ts
  export const MAP_VIEWBOX: { x: number; y: number; w: number; h: number };
  export function project(lng: number, lat: number): [number, number];
  export function unproject(x: number, y: number): [number, number]; // → [lng, lat]
  export const DIVISION_PATHS: readonly { name: DivisionName; d: string; label: [number, number] /* x, y of the capital */ }[];
  ```

- [ ] **Step 1: Write the failing tests**

`src/lib/ooh/divisions.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { DIVISIONS, divisionOf, inBangladeshBox } from "./divisions";

describe("divisions", () => {
  it("has the 8 divisions in his colours", () => {
    expect(Object.fromEntries(DIVISIONS.map((d) => [d.name, d.color]))).toEqual({
      Dhaka: "#e08a1e", Chattogram: "#3c9447", Rajshahi: "#1f74bb", Khulna: "#c13b7b",
      Barishal: "#2c3f8c", Sylhet: "#cf3f3a", Rangpur: "#7a4fa0", Mymensingh: "#118a83",
    });
  });
  // Each division's capital (his template's list) lies inside its own outline.
  it.each([
    ["Dhaka", 23.8103, 90.4125], ["Chattogram", 22.3569, 91.7832], ["Rajshahi", 24.3745, 88.6042], ["Khulna", 22.8456, 89.5403],
    ["Barishal", 22.701, 90.3535], ["Sylhet", 24.8949, 91.8687], ["Rangpur", 25.7439, 89.2752], ["Mymensingh", 24.7471, 90.4203],
  ] as const)("%s capital is in %s", (name, lat, lng) => {
    expect(divisionOf(lat, lng)).toBe(name);
  });
  it("his SL 1 (Trishal, Mymensingh: 24.5826, 90.3948) is in Mymensingh", () => {
    expect(divisionOf(24.5826, 90.3948)).toBe("Mymensingh");
  });
  it("a point in the bay inside the box goes to the nearest outline", () => {
    // South of Cox's Bazar, in the sea: inside the box, outside every outline.
    expect(DIVISIONS.some((d) => d.name === divisionOf(20.9, 92.0))).toBe(true);
    expect(divisionOf(20.9, 92.0)).toBe("Chattogram");
  });
  it("no pin, or a pin outside the box, has no division", () => {
    expect(divisionOf(null, 90)).toBeNull();
    expect(divisionOf(23, null)).toBeNull();
    expect(divisionOf(10, 10)).toBeNull();
    expect(inBangladeshBox(20.5, 88)).toBe(true);
    expect(inBangladeshBox(26.71, 90)).toBe(false);
  });
});
```

`src/lib/ooh/map-geometry.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { DIVISION_PATHS, MAP_VIEWBOX, project, unproject } from "./map-geometry";

describe("map geometry", () => {
  it("round-trips a point", () => {
    const [x, y] = project(90.4125, 23.8103);
    const [lng, lat] = unproject(x, y);
    expect(lng).toBeCloseTo(90.4125, 9);
    expect(lat).toBeCloseTo(23.8103, 9);
  });
  it("north is up and east is right", () => {
    expect(project(90, 25)[1]).toBeLessThan(project(90, 22)[1]);
    expect(project(92, 23)[0]).toBeGreaterThan(project(89, 23)[0]);
  });
  it("draws 8 closed paths inside the view box", () => {
    expect(DIVISION_PATHS).toHaveLength(8);
    for (const p of DIVISION_PATHS) {
      expect(p.d).toMatch(/^M[\d.]+ [\d.]+(L[\d.]+ [\d.]+)+Z/);
      const nums = p.d.match(/[\d.]+/g)!.map(Number);
      for (let i = 0; i < nums.length; i += 2) {
        expect(nums[i]).toBeGreaterThanOrEqual(MAP_VIEWBOX.x);
        expect(nums[i]).toBeLessThanOrEqual(MAP_VIEWBOX.x + MAP_VIEWBOX.w);
        expect(nums[i + 1]).toBeGreaterThanOrEqual(MAP_VIEWBOX.y);
        expect(nums[i + 1]).toBeLessThanOrEqual(MAP_VIEWBOX.y + MAP_VIEWBOX.h);
      }
    }
  });
});
```

- [ ] **Step 2: Run the tests and see them fail**

Run: `npx vitest run src/lib/ooh/divisions.test.ts src/lib/ooh/map-geometry.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

Copy the outlines:
```bash
cp "Asset/MediaMind_SelfHost_v2.1/media-mind-selfhost/source/data/divgeo.json" src/lib/ooh/division-outlines.json
```

`src/lib/ooh/divisions.ts`:
```ts
import outlines from "./division-outlines.json";

// Bangladesh's 8 divisions: his built-in outlines (BBS / OCHA via geoBoundaries, CC BY 4.0), his colours, his capitals.
// A site's division comes only from its pin; nothing is guessed from words.

export type DivisionName = "Dhaka" | "Chattogram" | "Rajshahi" | "Khulna" | "Barishal" | "Sylhet" | "Rangpur" | "Mymensingh";
export type Division = { name: DivisionName; color: string; capital: [number, number]; polygons: number[][][][] };

const COLOR: Record<DivisionName, string> = {
  Dhaka: "#e08a1e", Chattogram: "#3c9447", Rajshahi: "#1f74bb", Khulna: "#c13b7b",
  Barishal: "#2c3f8c", Sylhet: "#cf3f3a", Rangpur: "#7a4fa0", Mymensingh: "#118a83",
};
const CAPITAL: Record<DivisionName, [number, number]> = {
  Dhaka: [90.4125, 23.8103], Chattogram: [91.7832, 22.3569], Rajshahi: [88.6042, 24.3745], Khulna: [89.5403, 22.8456],
  Barishal: [90.3535, 22.701], Sylhet: [91.8687, 24.8949], Rangpur: [89.2752, 25.7439], Mymensingh: [90.4203, 24.7471],
};

export const DIVISIONS: readonly Division[] = (outlines as { n: DivisionName; p: number[][][][] }[]).map((o) => ({
  name: o.n, color: COLOR[o.n], capital: CAPITAL[o.n], polygons: o.p,
}));

export function inBangladeshBox(lat: number, lng: number): boolean {
  return lat >= 20.5 && lat <= 26.7 && lng >= 88 && lng <= 92.8;
}

/** Even-odd ray cast over every ring of every polygon, so holes count. */
function inside(polygons: number[][][][], lng: number, lat: number): boolean {
  let hit = false;
  for (const poly of polygons) for (const ring of poly) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
  }
  return hit;
}

/** Squared distance from a point to a segment, with longitude scaled by cos(lat) so degrees are about equal. */
function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  const ex = px - (ax + t * dx), ey = py - (ay + t * dy);
  return ex * ex + ey * ey;
}

function distance2(polygons: number[][][][], lng: number, lat: number): number {
  const k = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (const poly of polygons) for (const ring of poly) for (let i = 1; i < ring.length; i++) {
    best = Math.min(best, segDist2(lng * k, lat, ring[i - 1][0] * k, ring[i - 1][1], ring[i][0] * k, ring[i][1]));
  }
  return best;
}

export function divisionOf(lat: number | null, lng: number | null): DivisionName | null {
  if (lat === null || lng === null || !inBangladeshBox(lat, lng)) return null;
  const hit = DIVISIONS.find((d) => inside(d.polygons, lng, lat));
  if (hit) return hit.name;
  let best: Division | null = null;
  let bestD = Infinity;
  for (const d of DIVISIONS) {
    const dd = distance2(d.polygons, lng, lat);
    if (dd < bestD) { bestD = dd; best = d; }
  }
  return best?.name ?? null;
}
```

`src/lib/ooh/map-geometry.ts`:
```ts
import { DIVISIONS, type DivisionName } from "./divisions";

// A flat projection, good enough for a country this small: x = lng × cos(23.7°), y = −lat, scaled to 1000 px wide.
// Both server and client import it; it is pure and computed once.

const K = Math.cos((23.7 * Math.PI) / 180);
const allPoints = DIVISIONS.flatMap((d) => d.polygons.flat(2) as unknown as number[][]);
const minLng = Math.min(...allPoints.map((p) => p[0]));
const maxLng = Math.max(...allPoints.map((p) => p[0]));
const minLat = Math.min(...allPoints.map((p) => p[1]));
const maxLat = Math.max(...allPoints.map((p) => p[1]));
const SCALE = 1000 / ((maxLng - minLng) * K);
const PAD = 20;

export function project(lng: number, lat: number): [number, number] {
  return [PAD + (lng - minLng) * K * SCALE, PAD + (maxLat - lat) * SCALE];
}

export function unproject(x: number, y: number): [number, number] {
  return [(x - PAD) / (K * SCALE) + minLng, maxLat - (y - PAD) / SCALE];
}

export const MAP_VIEWBOX = { x: 0, y: 0, w: 1000 + 2 * PAD, h: (maxLat - minLat) * SCALE + 2 * PAD };

const f = (n: number) => n.toFixed(1);
export const DIVISION_PATHS: readonly { name: DivisionName; d: string; label: [number, number] }[] = DIVISIONS.map((dv) => ({
  name: dv.name,
  d: dv.polygons.map((poly) => poly.map((ring) => ring.map(([lng, lat], i) => {
    const [x, y] = project(lng, lat);
    return `${i ? "L" : "M"}${f(x)} ${f(y)}`;
  }).join("") + "Z").join("")).join(""),
  label: project(dv.capital[0], dv.capital[1]),
}));
```

Note: `polygons.flat(2)` gives the [lng, lat] pairs. If TypeScript's `flat` typing fights this, write it as `d.polygons.flatMap((p) => p.flatMap((r) => r))`. Keep the behaviour.

- [ ] **Step 4: Run the tests and see them pass**

Run: `npx vitest run src/lib/ooh`
Expected: PASS. If the bay point test lands elsewhere, print `divisionOf(20.9, 92.0)` and check it on the outline file by hand before changing the test. Change only the test point, never the rule.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ooh/division-outlines.json src/lib/ooh/divisions.ts src/lib/ooh/map-geometry.ts src/lib/ooh/divisions.test.ts src/lib/ooh/map-geometry.test.ts
git commit -m "feat(ooh): 8 division outlines, point to division, map projection

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: A site's business, and the e2e seed

**Files:**
- Create: `src/lib/ooh/business.ts`, `e2e/ooh-seed.ts`
- Test: `src/lib/ooh/business.test.ts`

**Interfaces:**
- Consumes: `Catalog` (`brandOf`, `businesses`) from `src/store/catalog.ts`; `OohSite`, `siteFromRow`, `OOH_SITES_KEY` (Task 1); `readOohSites`; `openStore`, `toFileUrl`, `STORE_FILE` from `src/store/client.ts`; `publishVersion` from `src/store/datasets.ts`.
- Produces:
  ```ts
  export function brandParts(brandText: string): string[]; // split on "/" and line breaks, trimmed, empty dropped
  export function siteBusiness(brandText: string, catalog: Pick<Catalog, "brandOf" | "businesses">): { slug: string; name: string } | null;
  // e2e/ooh-seed.ts
  export const OOH_MASTER = "ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx";
  export async function seedOohSites(): Promise<OohSite[]>; // publishes his 40 sites to the e2e store; returns them
  ```

- [ ] **Step 1: Write the failing test**

`src/lib/ooh/business.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { brandParts, siteBusiness } from "./business";

// A catalog stub: brands by any of their names (lower-cased) → business slug.
const BRANDS: Record<string, string> = {
  "aci pure salt": "salt", "freedom sanitary napkin": "hygiene", "twinkle baby diaper": "hygiene",
  "twinkle baby dipaer": "hygiene", // a same-as name for his typo
  "savlon soap": "toiletries",
};
const catalog = {
  businesses: [{ slug: "toiletries", name: "Toiletries", hidden: false, names: [] }, { slug: "hygiene", name: "Hygiene", hidden: false, names: [] }, { slug: "salt", name: "Salt", hidden: false, names: [] }],
  brandOf: (n: string) => (BRANDS[n.trim().toLowerCase()] ? { id: 1, name: n, businessSlug: BRANDS[n.trim().toLowerCase()], hidden: false, names: [] } : null),
};

describe("site business", () => {
  it("splits brand text on slashes and line breaks", () => {
    expect(brandParts("Twinkle Baby Dipaer/\nFreedom Sanitary Napkin/\nSavlon Respect Adult Diaper")).toEqual(["Twinkle Baby Dipaer", "Freedom Sanitary Napkin", "Savlon Respect Adult Diaper"]);
    expect(brandParts("  ")).toEqual([]);
  });
  it("takes the first brand found on the list, same-as names included", () => {
    expect(siteBusiness("ACI Pure Salt", catalog)).toEqual({ slug: "salt", name: "Salt" });
    expect(siteBusiness("Unknown / Twinkle Baby Dipaer / Savlon Soap", catalog)).toEqual({ slug: "hygiene", name: "Hygiene" });
  });
  it("never guesses: no brand on the list means no business", () => {
    expect(siteBusiness("Savlon All Brand", catalog)).toBeNull();
    expect(siteBusiness("", catalog)).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test and see it fail**

Run: `npx vitest run src/lib/ooh/business.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`src/lib/ooh/business.ts`:
```ts
import type { Catalog } from "@/store/catalog";

// A site's business: the business of the first brand in its brand text that the Brands list knows (same-as names too).
// Nothing is guessed: no known brand means no business.

export function brandParts(brandText: string): string[] {
  return brandText.split(/[/\r\n]+/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
}

export function siteBusiness(brandText: string, catalog: Pick<Catalog, "brandOf" | "businesses">): { slug: string; name: string } | null {
  for (const part of brandParts(brandText)) {
    const brand = catalog.brandOf(part);
    if (!brand) continue;
    const biz = catalog.businesses.find((b) => b.slug === brand.businessSlug);
    if (biz) return { slug: biz.slug, name: biz.name };
  }
  return null;
}
```

`e2e/ooh-seed.ts`:
```ts
import path from "node:path";
import { clientFile } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { readOohSites } from "../src/lib/ingest/readers/ooh-sites";
import { OOH_SITES_KEY, siteFromRow, type OohSite } from "../src/lib/ooh/site";
import { openStore, STORE_FILE, toFileUrl } from "../src/store/client";
import { publishVersion } from "../src/store/datasets";

// Slice A has no upload on the OOH page yet (slice B adds it), so the e2e test publishes his master sheet straight into
// the e2e temp store. It refuses to run without E2E_DATA_DIR, so it can never reach a real data folder.

export const OOH_MASTER = "ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx";

export async function seedOohSites(): Promise<OohSite[]> {
  const dir = process.env.E2E_DATA_DIR;
  if (!dir || !path.basename(dir).startsWith("media-mind-e2e-")) throw new Error("seedOohSites runs only on the e2e temp store.");
  const bytes = clientFile(OOH_MASTER);
  const read = readOohSites(openWorkbook(new Uint8Array(bytes)));
  const sites = read.data.map((r, i) => siteFromRow(r, `e2e-site-${i + 1}`));
  const store = await openStore(toFileUrl(path.join(dir, STORE_FILE)));
  try {
    await publishVersion(store, {
      datasetKey: OOH_SITES_KEY, kind: "ooh-sites", label: read.label, source: "upload",
      summary: { rows: sites.length, warnings: read.warnings }, data: sites, file: { name: OOH_MASTER, bytes },
    });
  } finally {
    store.$client.close();
  }
  return sites;
}
```

- [ ] **Step 4: Run the test, type check and lint**

Run: `npx vitest run src/lib/ooh && npx tsc --noEmit -p . && npx eslint src/lib/ooh e2e/ooh-seed.ts`
Expected: PASS and no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ooh/business.ts src/lib/ooh/business.test.ts e2e/ooh-seed.ts
git commit -m "feat(ooh): site business from the Brands list; e2e seed of his master sheet

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The 2.3 page builder

**Files:**
- Create: `src/lib/pages/ooh.ts`
- Test: `src/lib/pages/ooh.test.ts`

**Interfaces:**
- Consumes: Tasks 1 to 3; `fySpendView`, `formatMn`, `mnText` from `src/lib/pages/fy-spend.ts`; `FyRow`; `formatTaka` from `src/lib/money.ts`; `fyName`, `fyMonths`, `fyMonthLabels` from `src/lib/fy.ts`; `r6`, `sum` from `src/lib/pages/numbers.ts`.
- Produces:
  ```ts
  export type OohMetric = "sites" | "cost";
  export type OohParams = { fy: number | null; metric: OohMetric };
  export function parseOohParams(sp: Record<string, string | string[] | undefined>): OohParams;

  export type OohInput = {
    sites: OohSite[];
    catalog: Pick<Catalog, "brandOf" | "businessOf" | "businesses">;
    business: { slug: string; name: string } | null;     // the Business filter; null = All businesses
    fy: { rows: FyRow[]; fyStart: number } | null;         // the active FY report; null without one
    params: OohParams;
    today: string;                                         // "YYYY-MM-DD", Dhaka
  };

  export type OohKpi = { id: "sites" | "live" | "fycost" | "spend" | "share"; label: string; value: string; unit: "BDT Mn" | null; note: string };
  export type OohSiteView = {
    id: string; sl: string; location: string; city: string; brand: string; size: string; vendor: string;
    business: string;              // business name, or "–"
    division: DivisionName | null;
    start: string; end: string; period: string;   // "2026-05-04 → 2027-05-03", or "–"
    live: boolean;
    costText: string;              // whole BDT ("3,26,094", formatTaka en-IN), or "" when no cost
    perMonthText: string;          // whole BDT, "no dates" (cost without valid dates), or ""
    fyText: string;                // whole BDT share in the chosen FY, or ""
    pin: { lat: number; lng: number } | null;
    pinText: string;               // "24.5826, 90.3948", or ""
    photos: string[];
  };
  export type OohDivisionRow = {
    name: DivisionName; color: string; sites: number; live: number; contractMn: number; fyMn: number;
    share: string;                 // "34%", or "–"
    brands: string;                // two brands with most sites, joined " · ", or "–"
    metricText: string;            // "5 sites" / "1 site" / "1.23 Mn" / "–"
    topBrands: { brand: string; sites: number }[]; // up to 4, for the tooltip
  };
  export type OohStack = { label: string; values: Record<string, number>; total: number }; // BDT Mn
  export type OohView = {
    empty: boolean;                // no sites in the view (after the Business filter)
    fyStart: number; fyLabel: string /* "FY 2026-27" */; fyShort: string /* "2026-27" */;
    fyOptions: { value: number; label: string }[];        // newest first
    metric: OohMetric;
    kpis: OohKpi[];
    divisions: OohDivisionRow[];   // all 8, sorted by the metric (largest first, ties by sites, then name)
    total: { sites: number; live: number; contractMn: number; fyMn: number };
    noPin: { count: number; text: string };               // footnote part; text "" when count 0
    pins: { id: string; x: number; y: number; division: DivisionName; location: string; brand: string; size: string; vendor: string; period: string; costText: string; live: boolean; photo: string | null }[];
    costByMonth: {
      series: { key: string; label: string; index: number }[]; // business keys in list order, then "none" ("No business") if any
      columns: OohStack[];                                       // Jul..Jun of the chosen FY
      businesses: { label: string; mn: number; share: string }[];
      totalMn: number;
      unspread: string;           // footnote, "" when none
      empty: boolean;
    };
    sites: OohSiteView[];         // by SL (blank last), then location
    spend: null | {               // null without an FY report
      fyLabel: string; lastFyLabel: string;
      monthly: OohStack[];        // reported months only; series = top 3 OOH brands + "Other brands"
      series: string[];
      bars: { name: string; value: number; py: number }[]; // OOH brands with FY-to-date spend, largest first
    };
  };
  export function oohView(input: OohInput): OohView;
  ```
- KPI `value` holds the figure without its unit: a count as `String(n)`, and a Mn figure as `mnText(mn)`, with `unit: "BDT Mn"`. The share KPI has `unit: null`.
- KPI texts, exact:
  - `sites`: label "Billboard sites", value the count, note "N on the map".
  - `live`: "Live today", note "period covers today".
  - `fycost`: "Billboard cost FY YYYY-YY", BDT Mn, note "contracts spread by day".
  - `spend`: "OOH spend to date", BDT Mn, note "Jul–<last reported month label> · FY media spend report". With no FY report, value "–" and note "No FY spend report yet".
  - `share`: "Share of total spend", value "x.x%" (OOH to date ÷ all media to date, one decimal), note "FY <last FY> OOH: x.xx Mn". It shows "–" without an FY report, or when the total is 0.
- Footnotes, exact:
  - noPin: "N site(s) have no map pin yet: A, B, C" plus " +n more" when over 3. Singular: "1 site has no map pin yet: A".
  - unspread: "N site(s) have a cost but no valid start and end date, so they can't be spread over months: A, B, C" plus " +n more". Singular: "1 site has a cost but …".
- The `x`, `y` of a pin come from `project(lng, lat)`.
- Only sites with a pin **and** a division get a pin entry. A pin outside the box has no division, so it is listed under noPin.

- [ ] **Step 1: Write the failing test**

`src/lib/pages/ooh.test.ts`. It must cover the following. Expected values are worked out in the test from the answer key or by hand, never by calling `oohView` helpers.

```ts
import { describe, expect, it } from "vitest";
import { answerKey, clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { readFy } from "@/lib/ingest/readers/fy";
import type { OohSite } from "@/lib/ooh/site";
import { oohView, parseOohParams, type OohInput } from "./ooh";

const site = (o: Partial<OohSite> & { id: string }): OohSite => ({
  sl: null, location: o.id, city: "", brand: "", size: "", start: "", end: "", cost: null, vendor: "", lat: null, lng: null, photos: [], ...o,
});
const BRANDS: Record<string, string> = { "aci pure salt": "salt", "savlon soap": "toiletries" };
const catalog: OohInput["catalog"] = {
  businesses: [{ slug: "toiletries", name: "Toiletries", hidden: false, names: [] }, { slug: "salt", name: "Salt", hidden: false, names: [] }],
  brandOf: (n) => (BRANDS[n.trim().toLowerCase()] ? { id: 1, name: n, businessSlug: BRANDS[n.trim().toLowerCase()], hidden: false, names: [] } : null),
  businessOf: (n) => [{ slug: "toiletries", name: "Toiletries", hidden: false, names: [] }, { slug: "salt", name: "Salt", hidden: false, names: [] }].find((b) => b.name.toLowerCase() === n.trim().toLowerCase()) ?? null,
};
const base = (sites: OohSite[], extra: Partial<OohInput> = {}): OohInput => ({
  sites, catalog, business: null, fy: null, params: { fy: null, metric: "sites" }, today: "2026-12-02", ...extra,
});

describe("parseOohParams", () => {
  it("allows only known values", () => {
    expect(parseOohParams({ fy: "2025", metric: "cost" })).toEqual({ fy: 2025, metric: "cost" });
    expect(parseOohParams({ fy: "abc", metric: "x" })).toEqual({ fy: null, metric: "sites" });
    expect(parseOohParams({ fy: ["2026", "2025"] })).toEqual({ fy: 2026, metric: "sites" });
    expect(parseOohParams({ fy: "1999" })).toEqual({ fy: null, metric: "sites" }); // outside 2020–2099
  });
});

describe("oohView (hand-made sites)", () => {
  const a = site({ id: "a", sl: 2, location: "Trishal", brand: "ACI Pure Salt", start: "2026-05-04", end: "2027-05-03", cost: 326094, lat: 24.5826, lng: 90.3948 });
  const b = site({ id: "b", sl: 1, location: "Gulshan", brand: "Savlon Soap", start: "2026-12-01", end: "2026-12-31", cost: 31000, lat: 23.79, lng: 90.41 });
  const c = site({ id: "c", sl: null, location: "No pin", brand: "Mystery", cost: 5000 });
  const v = oohView(base([a, b, c]));

  it("defaults to the current FY and offers every FY the sites touch", () => {
    expect(v.fyStart).toBe(2026);
    expect(v.fyLabel).toBe("FY 2026-27");
    expect(v.fyOptions.map((o) => o.value)).toEqual([2026, 2025]);
  });
  it("KPIs: sites, live today, FY cost", () => {
    const k = Object.fromEntries(v.kpis.map((x) => [x.id, x]));
    expect(k.sites.value).toBe("3");
    expect(k.sites.note).toBe("2 on the map");
    expect(k.live.value).toBe("2"); // a and b cover 2026-12-02
    // FY 2026-27: a = 326094/365×307; b = all 31000 (31 days in Dec'26); c cannot spread.
    const fy = (326094 / 365) * 307 + 31000;
    expect(k.fycost.value).toBe((fy / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    expect(k.spend.value).toBe("–");
    expect(k.spend.note).toBe("No FY spend report yet");
  });
  it("divisions: pins counted where they are; the site without a pin only in the total", () => {
    const mym = v.divisions.find((d) => d.name === "Mymensingh")!;
    const dhk = v.divisions.find((d) => d.name === "Dhaka")!;
    expect([mym.sites, dhk.sites]).toEqual([1, 1]);
    expect(v.total.sites).toBe(3);
    expect(v.noPin).toEqual({ count: 1, text: "1 site has no map pin yet: No pin" });
    expect(v.pins.map((p) => p.id).sort()).toEqual(["a", "b"]);
    expect(v.divisions[0].sites).toBeGreaterThanOrEqual(v.divisions[7].sites);
  });
  it("cost by month: Dec'26 holds b's whole cost plus a's 31 days; site c is named in the footnote", () => {
    const dec = v.costByMonth.columns.find((col) => col.label === "Dec'26")!;
    expect(dec.total).toBeCloseTo(((326094 / 365) * 31 + 31000) / 1e6, 6);
    expect(dec.values.salt).toBeCloseTo((326094 / 365) * 31 / 1e6, 6);
    expect(dec.values.toiletries).toBeCloseTo(31000 / 1e6, 6);
    expect(v.costByMonth.unspread).toBe("1 site has a cost but no valid start and end date, so it can't be spread over months: No pin");
  });
  it("sites table: SL order with blank last; whole BDT; Live pill; Not on map", () => {
    expect(v.sites.map((s) => s.id)).toEqual(["b", "a", "c"]);
    const ra = v.sites.find((s) => s.id === "a")!;
    expect(ra.costText).toBe("3,26,094");
    expect(ra.perMonthText).toBe(Math.round(326094 / 12).toLocaleString("en-IN"));
    expect(ra.period).toBe("2026-05-04 → 2027-05-03");
    expect(ra.live).toBe(true);
    expect(ra.business).toBe("Salt");
    expect(ra.division).toBe("Mymensingh");
    const rc = v.sites.find((s) => s.id === "c")!;
    expect([rc.business, rc.division, rc.perMonthText, rc.pinText]).toEqual(["–", null, "no dates", ""]);
  });
  it("the Business filter keeps only that business's sites", () => {
    const s = oohView(base([a, b, c], { business: { slug: "salt", name: "Salt" } }));
    expect(s.sites.map((x) => x.id)).toEqual(["a"]);
    expect(s.total.sites).toBe(1);
  });
  it("an FY outside the options falls back to the current FY", () => {
    expect(oohView(base([a], { params: { fy: 2031, metric: "cost" } })).fyStart).toBe(2026);
  });
  it("empty", () => {
    const e = oohView(base([]));
    expect(e.empty).toBe(true);
    expect(e.sites).toEqual([]);
  });
});

describe.skipIf(!hasClientFiles)("oohView on his master sheet and FY report", () => {
  // His 40 sites from the answer key (= the master sheet, see readers/ooh-sites.test.ts), and his FY report.
  const key = Object.values(answerKey<Record<string, Record<string, unknown>>>("sites.json"));
  const sites: OohSite[] = key.map((k, i) => site({
    id: `k${i}`, sl: k.sl === "" ? null : Number(k.sl), location: String(k.location), brand: String(k.brand), start: String(k.start), end: String(k.end),
    cost: k.cost === "" ? null : Number(k.cost), lat: k.lat === "" ? null : Number(k.lat), lng: k.lng === "" ? null : Number(k.lng),
  }));
  const fyFile = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
  const fyRows = readFy(openWorkbook(new Uint8Array(clientFile(fyFile))), { fileName: fyFile }).data;

  it("counts his 40 sites and the contract total is the sum of his amounts", () => {
    const v = oohView(base(sites, { fy: { rows: fyRows, fyStart: 2026 } }));
    expect(v.total.sites).toBe(40);
    const contract = key.reduce((a, k) => a + (k.cost === "" ? 0 : Number(k.cost)), 0) / 1e6;
    expect(v.total.contractMn).toBeCloseTo(contract, 6);
    // Every pinned site lands in a division (his pins are all inside Bangladesh).
    const pinned = key.filter((k) => k.lat !== "" && k.lng !== "").length;
    expect(v.pins.length).toBe(pinned);
  });
  it("OOH spend to date equals the sum of his FY report's OOH rows, Jul to the last reported month", () => {
    const v = oohView(base(sites, { fy: { rows: fyRows, fyStart: 2026 } }));
    const ooh = fyRows.filter((r) => r.med === "OOH");
    const reported = Math.max(...fyRows.map((r) => r.m.reduce((last, x, i) => (x ? i + 1 : last), 0)));
    const toDate = ooh.reduce((a, r) => a + r.m.slice(0, reported).reduce((s, x) => s + x, 0), 0);
    const k = v.kpis.find((x) => x.id === "spend")!;
    expect(k.value).toBe(toDate.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    expect(v.spend!.bars.reduce((a, b) => a + b.value, 0)).toBeCloseTo(toDate, 6);
  });
});
```

- [ ] **Step 2: Run the test and see it fail**

Run: `npx vitest run src/lib/pages/ooh.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `src/lib/pages/ooh.ts`**

Rules the code must follow. Each is pinned by the test above.

1. `parseOohParams`:
   - `fy` is the first value, an integer 2020–2099, otherwise null.
   - `metric` is `"cost"` only when exactly "cost", otherwise "sites".
2. Business of each site: `siteBusiness(site.brand, catalog)`. The Business filter keeps a site only when that business's slug equals `business.slug`. With All businesses, every site stays.
3. `fyOptions`: the set {`currentFyStart(today)`} ∪ `fyStartsOf(site)` over the sites in view, newest first, each labelled "FY YYYY-YY" (`fyName`). `fyStart` = `params.fy` if it is in the set, otherwise the current FY. Use `currentFyStart(new Date(`${today}T12:00:00+06:00`))`, or derive it from `today` directly (month ≥ 7 ? year : year − 1).
4. Division per site: `divisionOf(site.lat, site.lng)`. Pins: only sites with a division. `[x, y] = project(lng, lat)`. `photo` = the first photo id or null.
5. Division rows:
   - sites, live (`isLive`), contractMn = r6(Σ cost / 1e6), fyMn = r6(Σ `fyCost` / 1e6).
   - share = `Math.round(fyMn / totalFy × 100) + "%"`, or "–" when the total FY cost is 0 or this row's is 0.
   - brands: count `brandParts` over the division's sites, take the top 2 by count (ties by name), joined " · ", or "–".
   - topBrands: the top 4.
   - metricText: with the sites metric, "N sites" / "1 site" / "–"; with the cost metric, `mnText(fyMn) + " Mn"` or "–" when 0.
   - Sort by the metric's value, descending, then by sites, then by name.
6. `total` covers all sites in view, including those with no division.
7. Cost by month:
   - Series = the businesses in `catalog.businesses` order that have at least one site in view, keyed by slug and labelled with the name. Then `{ key: "none", label: "No business" }` if any site has no business. `index` is its place in that list.
   - columns: one per month of `fyMonths(fyStart)`, labelled with `fyMonthLabels`. Values are r6(Σ monthCost/1e6) per series key, and total = Σ values.
   - businesses: one row per series with its FY Mn and share "x%" (no decimals) of `totalMn`.
   - empty = totalMn is 0.
   - unspread lists sites with `cost > 0` and `!canSpread`.
8. Sites table: sort by `sl` ascending with null last, then by `location` (localeCompare, en).
   - costText = `formatTaka(cost)` when cost is not null, otherwise "".
   - perMonthText = `formatTaka(Math.round(perMonth))`, or "no dates" when cost > 0 but it cannot spread, otherwise "".
   - fyText = `formatTaka(Math.round(fyCost))` when it can spread, otherwise "".
   - pinText = `lat.toFixed(4) + ", " + lng.toFixed(4)` when there is a pin (in the box or not), otherwise "".
   - period = "start → end" when both are valid, otherwise "–".
   - business = name or "–". sl = String(sl) or "".
9. FY spend (only when `input.fy` is not null):
   - `all = fySpendView({ rows, fyStart: input.fy.fyStart, businessOf: catalog.businessOf, brandOf: catalog.brandOf, business, media: "All" })`.
   - `ooh = fySpendView({ …same, media: "OOH" })`.
   - OOH to date = `all.cards.find((c) => c.medium === "OOH")?.fytd ?? 0`, and its py the same way. All to date = `all.grandTotal.fytd`.
   - bars = every line in `ooh.groups.flatMap((g) => g.lines)` with fytd > 0, as `{ name: line.name, value: line.fytd, py: line.py }`, largest first.
   - monthly: the first `ooh.reported` months. The series are the top 3 bar names plus "Other brands" (only when there are more than 3 brands). Each column's values come from `line.m[i] ?? 0`.
   - `spend.fyLabel = all.fyLabel`, `lastFyLabel = all.lastFyLabel`.
   - KPI notes use `all.lastReportedLabel` ("Jul–Oct'26 · FY media spend report"), and "FY <lastFyLabel> OOH: x.xx Mn".
10. Header comment: one short paragraph saying it is pure, the page only renders it, and display rounding happens here.

Write the code following these rules. Keep helpers private. Reuse `r6`, `sum`, `formatTaka`, `mnText` and `formatMn`; add no new formatting helpers where one exists.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/pages/ooh.test.ts src/lib/ooh`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/pages/ooh.ts src/lib/pages/ooh.test.ts
git commit -m "feat(ooh): 2.3 page builder (KPIs, divisions, cost by month, sites, FY spend)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The server page, the static cards, and a shared stacked-column chart

**Load the `design-taste-frontend` skill before writing any UI in this task.** Follow it inside the project conventions in Global Constraints.

**Files:**
- Create: `src/components/data/stacked-columns.tsx`, `src/components/data/stacked-columns.test.tsx`
- Replace: `src/app/(modules)/ooh/page.tsx`
- Create: `src/app/(modules)/ooh/ooh-body.tsx`, `src/app/(modules)/ooh/ooh-body.test.tsx`
- Modify: `src/components/shell/nav-items.ts:31`. Mark 2.3 built: `page("2.3", "OOH Media Performance", "/ooh", "the Billboard master sheet", null, true, true)`.
- Create (stub for Task 6, so the page compiles): `src/app/(modules)/ooh/ooh-sites-context.tsx`, `ooh-map.tsx`, `sites-table.tsx`, `site-dialog.tsx`. Each exports its component and renders a plain placeholder `<div data-testid="…-pending" />`. Task 6 replaces them.

**Interfaces:**
- Consumes: `oohView`, `parseOohParams`, `OohView`, `OOH_SITES_KEY`, `OohSite`.
- Produces:
  ```ts
  // stacked-columns.tsx (server component, no "use client")
  export type StackSeries = { key: string; label: string; className: string }; // Tailwind bg class(es) for the segment and legend square
  export function StackedColumns(props: {
    title: string; testId: string;
    series: StackSeries[];
    columns: { label: string; values: Record<string, number>; total: number }[];
    valueText: (n: number) => string;   // a column total above the bar
    unit: string;                       // read-out unit, "BDT Mn"
    empty: string;                      // message when there are no columns or all totals are 0
  }): JSX.Element;
  // ooh-body.tsx
  export function OohBody({ view, admin }: { view: OohView; admin: boolean }): JSX.Element;
  // Task 6 components, used here with these props:
  //   <OohSitesProvider sites={view.sites}> … </OohSitesProvider>
  //   <OohMapCard view={view} />
  //   <SitesTable sites={view.sites} fyShort={view.fyShort} />
  ```
- `StackedColumns` follows the drawing and accessibility pattern of `MonthlyChart` in `src/app/(modules)/home-body.tsx:33-83`:
  - `barScale` heights;
  - a total above each column;
  - segments bottom up in series order;
  - each column read out in an `sr-only` line ("Jul'26: Salt 0.03, total 0.05 BDT Mn");
  - a legend;
  - a focusable `role="region"` scroller, so a phone scrolls inside the card.
- Business series colours, by `index`: `["bg-blue-600","bg-orange-500","bg-emerald-600","bg-amber-500 ring-1 ring-inset ring-amber-600","bg-violet-600","bg-cyan-600"]`, cycling. "No business" is `bg-gray-400 ring-1 ring-inset ring-gray-500`. The brand series on "Monthly OOH spend" use the same list, with "Other brands" in gray.

- [ ] **Step 1: Write the failing tests**

`src/components/data/stacked-columns.test.tsx`. Use the render pattern of `src/app/(modules)/home-body.test.tsx` (`renderToStaticMarkup`). Assert:
- 2 columns give 2 `[data-testid="<testId>-column"]`;
- the totals text comes from `valueText`;
- the sr-only read-out reads `"Jul'26: A 1.00, total 1.00 BDT Mn"`;
- the legend lists the series labels;
- the empty message shows when every total is 0.

`src/app/(modules)/ooh/ooh-body.test.tsx`: render `OohBody` with a view from `oohView` on two hand-made sites (as in Task 4). Assert:
- 5 KPI cards with the builder's values;
- the cost-by-month card title "Billboard cost by month · FY 2026-27";
- the business table rows;
- the unspread footnote;
- `admin` false and true render the same, since there are no edit controls in this slice;
- with `spend` null, the bottom cards show "No FY spend report yet".

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/components/data/stacked-columns.test.tsx "src/app/(modules)/ooh"`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

`src/app/(modules)/ooh/page.tsx` follows `src/app/(modules)/billing/ooh/page.tsx`:
```tsx
import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { isAdmin } from "@/auth/admin";
import { NoDataYet } from "@/components/data/no-data-yet";
import { PageSkeleton } from "@/components/data/page-skeleton";
import { BusinessFilter, getBusinessChoice } from "@/components/shell/business-filter";
import { PageHeader } from "@/components/shell/page-header";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { fyStartOf } from "@/lib/manual/rules";
import { todayDhaka } from "@/lib/month";
import { OOH_SITES_KEY, type OohSite } from "@/lib/ooh/site";
import { oohView, parseOohParams } from "@/lib/pages/ooh";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { getActiveData } from "@/store/datasets";
import { OohBody } from "./ooh-body";

// 2.3 OOH Media Performance: billboard sites on the division map, cost spread by day, and OOH spend from the FY report.
// Read-only in this slice; every figure comes from oohView.

export const metadata: Metadata = { title: "OOH Media Performance" };
type Search = Promise<Record<string, string | string[] | undefined>>;
const TITLE = "2.3 OOH Media Performance";
const SUB = "Billboard sites, map and out-of-home spend · BDT Mn";

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<><PageHeader title={TITLE} subtitle={SUB} /><PageSkeleton label="Loading OOH sites" /></>}>
      <Ooh searchParams={searchParams} />
    </Suspense>
  );
}

function Header() {
  return (
    <PageHeader title={TITLE} subtitle={SUB}>
      <Suspense fallback={null}><BusinessFilter /></Suspense>
    </PageHeader>
  );
}

async function Ooh({ searchParams }: { searchParams: Search }) {
  await connection();
  const store = await getStore();
  const [sites, fy, catalog, choice, admin, sp] = await Promise.all([
    getActiveData<OohSite[]>(store, OOH_SITES_KEY), getActiveData<FyRow[]>(store, "fy"), getCatalog(store), getBusinessChoice(), isAdmin(), searchParams,
  ]);
  if (!sites) {
    return (<><Header /><NoDataYet fileName="Billboard master sheet" card={null} admin={false} /></>);
  }
  const view = oohView({
    sites: sites.data, catalog, business: choice, fy: fy ? { rows: fy.data, fyStart: fyStartOf(fy, new Date()) } : null,
    params: parseOohParams(sp), today: todayDhaka(),
  });
  return (<><Header /><OohBody view={view} admin={admin} /></>);
}
```

Check that `NoDataYet` with `card={null}` and `admin={false}` shows no Upload button. If it needs the admin flag for its wording, pass `admin` and confirm that `card={null}` hides the button. Read `src/components/data/no-data-yet.tsx` first.

`ooh-body.tsx` lays out, top to bottom:
1. `StatGrid` of 5 `StatCard`s from `view.kpis`. Mn values use `UnitValue`, as Home does. `testId="ooh-kpi-<id>"`.
2. `<OohMapCard view={view} />` inside `<OohSitesProvider sites={view.sites}>`, which wraps everything from here down.
3. A card "Billboard cost by month · FY YYYY-YY" with the sub-line "Each site's contract cost is spread evenly over its start–end period · BDT Mn · by business":
   - its own FY picker, as `SegmentedLinks`, or a select when there are more than 4 options. The links keep `metric`.
   - `StackedColumns` (2/3 width) and a business table (1/3 width): Business · FY YYYY-YY (Mn) · Share, then Total and "100%".
   - The empty text is "No billboard cost in FY YYYY-YY".
   - `view.costByMonth.unspread` is the footnote.
   - `data-testid="ooh-cost-month"`.
4. The card "All billboard sites", only when `view.sites.length`. Its sub-line reads "N sites · M on the map · click a location to see it on the map". It holds `<SitesTable …/>`.
5. Two cards in a 3:2 grid:
   - "Monthly OOH spend" (`StackedColumns`, sub-line "BDT Mn · top 3 brands, rest grouped · FY media spend report").
   - "OOH spend by brand", using `BarsChart` from `digital-performance/digital-charts.tsx`. Add `"ooh"` to its `prefix` union. The sub-line is "FY to date, BDT Mn". Each item's tooltip or note adds "FY <last> : x.xx Mn" if `BarsChart` supports a note. If not, put the py in the read-out text.
   - With `view.spend === null`, both cards show "No FY spend report yet".
   - With no OOH spend for this business, they show "No OOH spend for this business in FY YYYY-YY so far."

- [ ] **Step 4: Run the tests, type check, lint and build the page**

Run: `npx vitest run src/components/data "src/app/(modules)/ooh" src/lib && npx tsc --noEmit -p . && npx eslint "src/app/(modules)/ooh" src/components/data src/components/shell/nav-items.ts`
Expected: PASS, no errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/data/stacked-columns.tsx src/components/data/stacked-columns.test.tsx "src/app/(modules)/ooh" src/components/shell/nav-items.ts "src/app/(modules)/digital-performance/digital-charts.tsx"
git commit -m "feat(ooh): 2.3 page with KPIs, cost by month and FY spend cards

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: The interactive map, the division table, the sites table and the site pop-up

**Load the `design-taste-frontend` skill before writing any UI in this task.** Follow it inside the project conventions in Global Constraints.

**Files:**
- Replace the stubs: `src/app/(modules)/ooh/ooh-sites-context.tsx`, `ooh-map.tsx`, `sites-table.tsx`, `site-dialog.tsx` (all `"use client"`)
- Create: `src/app/(modules)/ooh/map-view.ts` (pure zoom and pan maths) and `src/app/(modules)/ooh/map-view.test.ts`
- Test: extend `src/app/(modules)/ooh/ooh-body.test.tsx` for the server-rendered markup of the map and the table.

**Interfaces:**
- Consumes: `OohView`, `OohSiteView`, `DIVISION_PATHS`, `MAP_VIEWBOX`, `DIVISIONS`, the `Dialog` from `src/components/ui/dialog.tsx`, and the `Table` parts.
- Produces:
  ```ts
  // map-view.ts (pure)
  export type MapView = { k: number; x: number; y: number }; // scale 1..40, and the translate in viewBox units
  export const MIN_K = 1, MAX_K = 40;
  export function zoomAt(v: MapView, factor: number, px: number, py: number): MapView; // keeps (px, py) fixed, clamps k
  export function panBy(v: MapView, dx: number, dy: number): MapView;                  // dx, dy in viewBox units
  export function fitBox(box: { x0: number; y0: number; x1: number; y1: number }, maxK: number): MapView; // centre a box
  export function isClick(dx: number, dy: number): boolean;                           // moved under 4 px on screen
  // ooh-sites-context.tsx
  export function OohSitesProvider(props: { sites: OohSiteView[]; children: React.ReactNode }): JSX.Element;
  export function useOohSites(): { focusId: string | null; focusSite(id: string): void; openSite(id: string): void };
  // ooh-map.tsx
  export function OohMapCard({ view }: { view: OohView }): JSX.Element;
  // sites-table.tsx
  export function SitesTable({ sites, fyShort }: { sites: OohSiteView[]; fyShort: string }): JSX.Element;
  // site-dialog.tsx
  export function SiteDialog({ site, onClose }: { site: OohSiteView | null; onClose(): void }): JSX.Element;
  ```

Behaviour (from the spec, slice A, item 2):
- **The map card** has the title "OOH map · Bangladesh by division" and the sub-line "Billboard sites entered in the dashboard, placed by their map pin. Click a division to zoom in; hover a pin for details."
  - Controls: a Sites | Cost FY segmented switch (`SegmentedLinks`, keeping `fy`) and the FY picker (keeping `metric`).
  - The map is about 55 % of the width at `lg`, with the division table beside it; on narrow screens the table sits underneath.
- **SVG.** `viewBox` comes from `MAP_VIEWBOX`, and a `<g transform>` holds the current `MapView`.
  - Each division path is filled with its colour, with a white stroke (`vector-effect: non-scaling-stroke`).
  - Each division shows its name (bold white) and `metricText` at its `label` point, plus a small white dot at the capital. Text sizes scale by 1/k.
  - Wheel zooms around the pointer (`zoomAt`). Drag pans (pointer capture). + / − / Reset buttons have aria-labels "Zoom in", "Zoom out", "Reset map".
  - The title "BANGLADESH · 8 divisions" sits top right. The credit text (exact, from Global Constraints) sits bottom right.
  - "No billboard pins yet" shows when `view.pins` is empty.
- **Pins** are navy teardrops (`fill-[#1e2a5a]`, with a white dot), drawn after the divisions and sized 1/k.
  - A focused pin is 35 % bigger and amber (`#f59e0b`).
  - The location label shows when k ≥ 3.
  - Hovering or focusing a pin shows a tooltip: the photo when `photo` is set (`/api/ooh/photos/<id>`, which slice B serves; in slice A `photo` is always null), location, brand, size, vendor, period, and "BDT <costText>".
  - Clicking a pin (a click, not a drag) or pressing Enter/Space opens `SiteDialog`.
  - Each pin is a `<g role="button" tabIndex={0} aria-label="<location>, <brand>">`.
- **Division select.** A click on a division (not a drag), or on its table row, selects it:
  - it zooms to the division's bounding box (`fitBox`, at most 4×);
  - other divisions drop to 30 % opacity;
  - only that division's pins show.
  - Clicking again, or Reset, clears this.
  - Division paths are focusable too (`role="button"`, aria-label "<Name> division, N sites").
  - The division tooltip shows "<Name> Division", "N billboard sites · N live", "Contract cost: x.xx BDT Mn", "FY YYYY-YY: x.xx BDT Mn", then the top 4 brands with their counts.
- **Division table**, `data-testid="ooh-division-table"`:
  - the columns as in the spec, with the FY heading "FY YY-YY (Mn)" built from `fyShort`;
  - one row per division in the builder's order, with a colour square and a bold name; zero shows "–";
  - a Total row;
  - the selected row highlighted;
  - the footnote: "Contract = full cost of the sites; FY YYYY-YY = the part of each contract in that financial year (cost spread evenly by day)." plus " " + `view.noPin.text` when it is not empty.
- **Sites table**, `data-testid="ooh-sites-table"`:
  - the columns and order as in the spec;
  - Photo is a thumbnail button when there are photos, otherwise "–";
  - Location is a button that calls `focusSite(id)`: it scrolls the map card into view, zooms to the pin at 6×, and focuses it. The city shows underneath in grey;
  - Division is a coloured pill with white text, or an amber "Not on map" pill;
  - Period is text, plus a green "Live" pill when live;
  - Contract cost, Per month and FY are right-aligned tabular figures, and "no dates" is grey;
  - Map pin is "View" (a button that calls `focusSite`) plus the coordinates, or the amber "Not on map" pill;
  - the table sits in a focusable `role="region"` scroller with aria-label "All billboard sites".
- **SiteDialog**:
  - the title is the location, with the city in grey and a "Live" pill;
  - the photo area shows "No billboard photo yet" when there are no photos, otherwise a large image plus 72×52 thumbnails;
  - a two-column definition list: Brand, Location, City / district, Size / format, Vendor, Business, Division, Start, End, Cost (BDT), Latitude, Longitude, with "–" when a field is empty;
  - a Close button. Esc closes it.
- **Dark mode:** division fills stay as they are, and the strokes use `stroke-white dark:stroke-slate-900`. The map panel background is `bg-slate-100 dark:bg-slate-900/60`.
- No `localStorage`. Zoom state is per page view.

- [ ] **Step 1: Write the failing tests for `map-view.ts`**

```ts
import { describe, expect, it } from "vitest";
import { fitBox, isClick, MAX_K, MIN_K, panBy, zoomAt } from "./map-view";

describe("map view", () => {
  it("zooms around the pointer and keeps that point fixed", () => {
    const v = zoomAt({ k: 1, x: 0, y: 0 }, 2, 100, 50);
    // A point p on the map shows at k·p + t. Before: p = (100, 50). After: 2·100 + x = 100, so x = −100.
    expect(v).toEqual({ k: 2, x: -100, y: -50 });
  });
  it("clamps the zoom to 1..40", () => {
    expect(zoomAt({ k: 1, x: 0, y: 0 }, 0.5, 0, 0).k).toBe(MIN_K);
    expect(zoomAt({ k: 30, x: 0, y: 0 }, 2, 0, 0).k).toBe(MAX_K);
  });
  it("pans", () => {
    expect(panBy({ k: 2, x: 10, y: 10 }, 5, -5)).toEqual({ k: 2, x: 15, y: 5 });
  });
  it("tells a click from a drag", () => {
    expect(isClick(2, 3)).toBe(true);
    expect(isClick(4, 0)).toBe(false);
  });
  it("fits a box no further than the cap", () => {
    expect(fitBox({ x0: 0, y0: 0, x1: 10, y1: 10 }, 4).k).toBe(4);
  });
});
```

Extend `ooh-body.test.tsx` to check:
- the division table rows and their order;
- the Total row;
- the footnote with the no-pin text;
- the sites table: one row per site, "Not on map" for site c, and the "Live" pill for site a;
- the credit text;
- the "Reset map" button.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run "src/app/(modules)/ooh"`
Expected: FAIL.

- [ ] **Step 3: Implement `map-view.ts`, then the four client components, to the behaviour above**

`map-view.ts`:
```ts
import { MAP_VIEWBOX } from "@/lib/ooh/map-geometry";

// Zoom and pan maths for the OOH map, in viewBox units. A map point p shows at k·p + (x, y).

export type MapView = { k: number; x: number; y: number };
export const MIN_K = 1;
export const MAX_K = 40;
const clamp = (k: number, max = MAX_K) => Math.min(max, Math.max(MIN_K, k));

export function zoomAt(v: MapView, factor: number, px: number, py: number): MapView {
  const k = clamp(v.k * factor);
  const mx = (px - v.x) / v.k, my = (py - v.y) / v.k; // the map point under the pointer stays under it
  return { k, x: px - mx * k, y: py - my * k };
}

export function panBy(v: MapView, dx: number, dy: number): MapView {
  return { ...v, x: v.x + dx, y: v.y + dy };
}

/** Centres a box in the view, filling about 80 % of it, never past maxK. */
export function fitBox(box: { x0: number; y0: number; x1: number; y1: number }, maxK: number): MapView {
  const bw = Math.max(1, box.x1 - box.x0), bh = Math.max(1, box.y1 - box.y0);
  const k = clamp(0.8 * Math.min(MAP_VIEWBOX.w / bw, MAP_VIEWBOX.h / bh), maxK);
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  return { k, x: MAP_VIEWBOX.w / 2 - k * cx, y: MAP_VIEWBOX.h / 2 - k * cy };
}

export function isClick(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) < 4;
}
```

Add this test to `map-view.test.ts`:
```ts
it("puts the box centre at the view centre", () => {
  const v = fitBox({ x0: 100, y0: 100, x1: 300, y1: 200 }, 4);
  expect(v.k * 200 + v.x).toBeCloseTo(MAP_VIEWBOX.w / 2, 9);
  expect(v.k * 150 + v.y).toBeCloseTo(MAP_VIEWBOX.h / 2, 9);
});
```
(Import `MAP_VIEWBOX` from `@/lib/ooh/map-geometry` in the test.)

Then the components. Keep each file under about 250 lines. Put pointer and wheel handling in `ooh-map.tsx`, and the tooltip as a small inner component.

- [ ] **Step 4: Run the tests, type check and lint**

Run: `npx vitest run "src/app/(modules)/ooh" src/lib && npx tsc --noEmit -p . && npx eslint "src/app/(modules)/ooh"`
Expected: PASS, no errors.

- [ ] **Step 5: Check it in the browser on the dev store**

Start the "dev" preview (`.claude/launch.json`). Seed the dev store **only if it has no `ooh-sites` version**, using a one-off script in the session scratchpad that calls `seedOohSites`' logic against `D:/media-mind-data`. Ask the controller first: this writes to the dev data folder.

Open `/ooh` and check by hand:
- hover a pin;
- click a pin;
- click a division, then click it again;
- wheel zoom, drag pan, Reset;
- click a location in the table;
- dark mode;
- 375 px width with no sideways page scroll.

Take desktop (1440) and phone (390) screenshots.

- [ ] **Step 6: Commit**

```bash
git add "src/app/(modules)/ooh"
git commit -m "feat(ooh): interactive division map, division table, sites table and site pop-up

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Browser test for slice A

**Files:**
- Create: `e2e/ooh-page.spec.ts`
- Modify: `playwright.config.ts`, only if the new spec needs ordering (it runs in the `chromium` project; no change is expected).

**Interfaces:**
- Consumes: `seedOohSites`, `OOH_MASTER` (Task 3); his master sheet and FY report through the readers; `getCatalog` and `openStore` to read the e2e catalog for the expected businesses.

Test cases (serial):
1. `beforeAll`: if `!hasClientFiles`, skip the suite. If there is no active `ooh-sites` version yet, `seedOohSites()`, so a second run does not add a version.
2. **Viewer** (a new context with no `storageState`): `/ooh` shows the h1 "2.3 OOH Media Performance".
   - KPI "Billboard sites" = 40, with the note "<pinned> on the map". Pinned is counted from his sheet in the test.
   - The division table Total "Sites" = 40.
   - The sites table has 40 rows. Row SL 1 shows "Trishal, Mymensingh", "Mymensingh", "3,26,094".
   - No button named "Upload master sheet", "Add billboard" or "Edit" exists.
3. **Contract total:** the Total row's Contract (Mn) = Σ his amounts ÷ 1e6, 2 decimals, worked out in the test from the reader rows.
4. **Cost by month:** pick FY 2026-27 (`?fy=2026`). Σ of the column totals = the Total in the business table. Both equal Σ over sites of the FY share, worked out in the test with the hand rule (days by `Date.UTC`), to 2 decimals.
5. **Map:**
   - hover the SL 1 pin (`getByRole("button", { name: /^Trishal, Mymensingh/ })`): the tooltip shows "Sadaf Ad" and "BDT 3,26,094";
   - click it: the dialog shows "Trishal, Mymensingh" and "No billboard photo yet"; Esc closes it;
   - click the Mymensingh division: other division paths get `opacity` 0.3, and only Mymensingh pins are visible; Reset clears this;
   - press "Zoom in" twice: the map `<g>` transform scale is 4.
6. **Location link:** click "Trishal, Mymensingh" in the sites table. The map card scrolls into view and that pin has focus.
7. **Business filter:** choose a business that has sites (read from the e2e catalog in the test), and the site count matches the test's own count for that business. Put the filter back afterwards.
8. **Phone 375 px:** no sideways page scroll, and the sites table scrolls inside its region.
9. **Dark mode:** toggle it, and the map still shows the 8 divisions and the credit. Toggle it back.
10. **Screenshots** with `OOH_SHOTS=1`: desktop light, desktop dark and phone, using the `shot` helper pattern of `e2e/home-settings.spec.ts`.

- [ ] **Step 1: Write the spec.** Expected values come from his file through the readers, and the arithmetic is written in the test.
- [ ] **Step 2: Run it**

Run: `npx playwright test e2e/ooh-page.spec.ts --project=chromium`
Expected: all pass. With `OOH_SHOTS=1`, the screenshots are written to the temp folder.

- [ ] **Step 3: Run the full unit suite and the build**

Run: `npx vitest run && npx next build`
Expected: all pass, and the build succeeds.

- [ ] **Step 4: Commit**

```bash
git add e2e/ooh-page.spec.ts
git commit -m "test(ooh): slice A browser test with his master sheet and FY report

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## After the tasks (controller)

- Final whole-branch review (`spine-final-reviewer`), the review receipt, the release checks (`npm audit --omit=dev`; gitleaks if installed, or say it was not run).
- Merge `--no-ff` into main, and push main and the branch to `personal`.
- Tick tracker items p4-03, p4-04, p4-07, p4-10 and p4-11. p4-05 waits for slice B's photos: note "hover and click done; photo in slice B".
- Send Sadril the desktop and phone screenshots. Slice B (admin editing) needs its own plan, written from the same spec.
