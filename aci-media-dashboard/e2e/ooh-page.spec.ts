import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { clientFile, hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { readOohSites, type OohSiteRow } from "../src/lib/ingest/readers/ooh-sites";
import { createBrand, getCatalog } from "../src/store/catalog";
import { openStore, STORE_FILE, toFileUrl } from "../src/store/client";
import { getActiveData } from "../src/store/datasets";
import { chooseBusiness } from "./helpers";
import { OOH_MASTER, seedOohSites } from "./ooh-seed";
import { isE2eTempStore } from "./temp-store";

// 2.3 OOH Media Performance (slice A, read-only), end to end as a viewer with his billboard master sheet. Slice A has no
// upload, so his sheet is published straight into the e2e temp store. Expected figures come from his sheet through the
// reader, with the arithmetic written out here (the PRD cost rule by hand, days by Date.UTC), never from the page builder.
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const PAGE = "/ooh";
const H1 = "2.3 OOH Media Performance";
const CREDIT = "Boundaries: BBS / OCHA via geoBoundaries (CC BY 4.0)";
const SL1 = "Trishal, Mymensingh";
/** The map's + / − step (ooh-map.tsx). */
const STEP = 1.5;
const DAY = 86_400_000;

const sumOf = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
/** BDT Mn with 2 decimals and en-US grouping, written out here so the test does not lean on the page's helper. */
const two = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Whole taka in en-IN grouping ("3,26,094"). */
const taka = (n: number) => Math.round(n).toLocaleString("en-IN");
/** A figure as the page prints it ("1,234.56") back to a number. */
const parseFigure = (t: string) => Number(t.replace(/[^0-9.-]/g, ""));

// --- His sheet, by hand -------------------------------------------------------------------------------------------
const isIso = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const utc = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
const costOf = (r: OohSiteRow) => (typeof r.cost === "number" && Number.isFinite(r.cost) ? r.cost : 0);
/** The part of a site's cost inside [from, to]: cost ÷ days × the days of its period inside, start and end both counted.
 *  No cost, no valid dates, or end before start: nothing. */
const shareIn = (r: OohSiteRow, from: string, to: string) => {
  if (!(costOf(r) > 0 && isIso(r.start) && isIso(r.end) && r.end >= r.start)) return 0;
  const days = (utc(r.end) - utc(r.start)) / DAY + 1;
  const lo = r.start > from ? r.start : from, hi = r.end < to ? r.end : to;
  return hi < lo ? 0 : (costOf(r) / days) * ((utc(hi) - utc(lo)) / DAY + 1);
};
/** FY 2026-27's twelve months, July to June, as [first day, last day]. */
const FY_MONTHS: [string, string][] = Array.from({ length: 12 }, (_, i) => {
  const y = 2026 + Math.floor((6 + i) / 12), m = ((6 + i) % 12) + 1;
  const mm = String(m).padStart(2, "0");
  return [`${y}-${mm}-01`, `${y}-${mm}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`];
});
/** On the map: a pin inside the Bangladesh box (lat 20.5–26.7, lng 88–92.8). */
const inBox = (r: OohSiteRow) =>
  typeof r.lat === "number" && typeof r.lng === "number" && r.lat >= 20.5 && r.lat <= 26.7 && r.lng >= 88 && r.lng <= 92.8;
/** A site's brand text in parts: split on "/" and line breaks. */
const parts = (brand: string) => brand.split(/[/\r\n]+/).map((s) => s.trim()).filter(Boolean);

function hisSheet() {
  const rows = readOohSites(openWorkbook(new Uint8Array(clientFile(OOH_MASTER)))).data;
  const sl1 = rows.find((r) => r.sl === 1)!;
  const months = FY_MONTHS.map(([from, to]) => sumOf(rows.map((r) => shareIn(r, from, to))) / 1e6);
  return {
    rows, sl1,
    pinned: rows.filter(inBox).length,
    contractMn: sumOf(rows.map(costOf)) / 1e6,
    fyMn: sumOf(rows.map((r) => shareIn(r, FY_MONTHS[0][0], FY_MONTHS[11][1]))) / 1e6,
    months,
  };
}
type His = ReturnType<typeof hisSheet>;

/** Opens the e2e temp store only (never a real data folder), runs `fn`, and closes it. */
async function withE2eStore<T>(fn: (store: Awaited<ReturnType<typeof openStore>>) => Promise<T>): Promise<T> {
  const dir = process.env.E2E_DATA_DIR;
  if (!isE2eTempStore(dir)) throw new Error("This spec reads only the e2e temp store.");
  const store = await openStore(toFileUrl(path.join(dir, STORE_FILE)));
  try {
    return await fn(store);
  } finally {
    store.$client.close();
  }
}

// --- Page helpers ---------------------------------------------------------------------------------------------------
// Screenshots for the controller, only with OOH_SHOTS=1, so normal runs write no files.
const SHOTS = process.env.OOH_SHOTS === "1" ? (process.env.OOH_SHOTS_DIR ?? path.join(os.tmpdir(), "ooh-shots")) : null;
/** The page is drawn: its title is shown and the web fonts are in, so widths and screenshots are final. */
const drawn = async (page: Page) => {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
};
/** The top-bar theme toggle: a blank box until the page has hydrated, then named for what it switches to. */
const themeToggle = (page: Page, name: "Dark mode" | "Light mode") => page.getByTestId("topbar-actions").getByRole("button", { name, exact: true });
/** The streamed body is in and, at desktop width, the page has hydrated (a click before that is lost). On a phone the
 *  toggle sits in the Menu drawer, and the phone checks click nothing. */
const ready = async (page: Page) => {
  await expect(page.getByTestId("ooh-sites-table")).toBeVisible();
  await expect(page.getByRole("status", { name: /^Loading/ })).toHaveCount(0);
  if ((page.viewportSize()?.width ?? 0) >= 768) await expect(themeToggle(page, "Dark mode").or(themeToggle(page, "Light mode"))).toBeVisible();
  await drawn(page);
};
/** A screenshot of the page's real content, once the body, the top bar's Login link and the fonts are in. */
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await ready(page);
  await expect(page.getByRole("link", { name: "Login", exact: true })).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
};
/** The page does not scroll sideways at 375px. */
const noSideScroll = async (page: Page, what: string) => {
  await ready(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth), what).toBeLessThanOrEqual(375);
};

const mapSvg = (page: Page) => page.getByRole("group", { name: "Map of Bangladesh by division" });
const pinOf = (page: Page, location: string) => page.getByTestId("ooh-map").getByRole("button", { name: new RegExp(`^${location.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}, `) });
const divisionPath = (page: Page, name: string) => mapSvg(page).getByRole("button", { name: new RegExp(`^${name} division, `) });
const sitesRows = (page: Page) => page.getByTestId("ooh-sites-table").locator("tbody tr");
const kpiValue = (page: Page, id: string) => page.getByTestId(`ooh-kpi-${id}`).locator(":scope > div > p > span").first();
/** The zoom of the map's <g> ("translate(x y) scale(k)"). */
const mapView = async (page: Page) => {
  const t = (await mapSvg(page).locator(":scope > g").getAttribute("transform"))!;
  const m = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(t)!;
  return { x: Number(m[1]), y: Number(m[2]), k: Number(m[3]), t };
};
/** Two animation frames, so React has drawn what an event changed. */
const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
/** A point on screen where the element itself is hit (not a pin or another shape on top), inside the map. */
const pointOn = (el: Locator) => el.evaluate((node) => {
  const r = node.getBoundingClientRect();
  const s = node.closest("svg")!.getBoundingClientRect();
  for (let i = 1; i < 30; i++) for (let j = 1; j < 30; j++) {
    const x = r.left + (r.width * i) / 30, y = r.top + (r.height * j) / 30;
    if (x <= s.left || x >= s.right || y <= s.top || y >= s.bottom || x >= innerWidth || y >= innerHeight || x <= 0 || y <= 0) continue;
    if (document.elementFromPoint(x, y) === node) return { x, y };
  }
  return null;
});

let context: BrowserContext;
let page: Page;
let his: His;

test.beforeAll(async ({ browser }, testInfo) => {
  test.skip(!hasClientFiles, "client files not present");
  his = hisSheet();
  // Seed only once: a second run finds the active version and adds none.
  const active = await withE2eStore((store) => getActiveData(store, "ooh-sites"));
  if (!active) await seedOohSites();
  // A viewer: a new context with no sign-in.
  context = await browser.newContext({ baseURL: testInfo.project.use.baseURL, storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 900 } });
  page = await context.newPage();
});

test.afterAll(async () => {
  await context?.close();
});

test("a viewer sees his 40 sites: KPI, division total, the sites table with SL 1, and no edit controls", async () => {
  expect(his.rows).toHaveLength(40);
  expect(his.sl1.location).toBe(SL1);
  expect(his.sl1.cost).toBe(326094);
  await page.goto(PAGE);
  await ready(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(H1);

  await expect(kpiValue(page, "sites")).toHaveText("40");
  await expect(page.getByTestId("ooh-kpi-sites")).toContainText(`${his.pinned} on the map`);
  expect(his.pinned).toBeGreaterThan(0);
  await expect(page.getByTestId("ooh-division-table").locator("tfoot td").nth(1)).toHaveText("40");

  await expect(sitesRows(page)).toHaveCount(40);
  const first = sitesRows(page).first();
  await expect(first.locator("td").first()).toHaveText("1");
  await expect(first.getByRole("button", { name: SL1, exact: true })).toBeVisible();
  await expect(first.locator("td").nth(3)).toHaveText("Mymensingh");
  await expect(first.locator("td").nth(10)).toHaveText(taka(his.sl1.cost as number));
  await expect(first.locator("td").nth(10)).toHaveText("3,26,094");

  for (const name of ["Upload master sheet", "Add billboard", "Edit"]) {
    await expect(page.getByRole("button", { name, exact: true }), name).toHaveCount(0);
  }
  await expect(page.getByRole("button", { name: /^(Upload master sheet|Add billboard|Edit)\b/ })).toHaveCount(0);
  await shot(page, "desktop-light");
});

test("the division Total's Contract (Mn) is the sum of his amounts", async () => {
  await expect(page.getByTestId("ooh-division-table").locator("tfoot td").nth(3)).toHaveText(two(his.contractMn));
});

test("FY 2026-27 cost by month: each column and the business Total follow the cost rule by hand", async () => {
  await page.goto(`${PAGE}?fy=2026`);
  await ready(page);
  const card = page.getByTestId("ooh-cost-month");
  await expect(card).toContainText("FY 2026-27");
  // Each column's read-out ends "total X BDT Mn".
  const readOuts = await page.getByTestId("ooh-cost-chart-column").locator(".sr-only").allTextContents();
  expect(readOuts).toHaveLength(12);
  const columns = readOuts.map((t) => parseFigure(/total ([\d,.]+) BDT Mn$/.exec(t.trim())![1]));
  columns.forEach((c, i) => expect(c, readOuts[i]).toBeCloseTo(Number(two(his.months[i]).replace(/,/g, "")), 2));
  const totalCell = page.getByTestId("ooh-cost-business").locator("tfoot td").nth(1);
  await expect(totalCell).toHaveText(two(his.fyMn));
  expect(his.fyMn).toBeGreaterThan(0);
  // The columns add up to the Total (each column rounded to 2 decimals on its own).
  expect(Math.abs(sumOf(columns) - parseFigure((await totalCell.textContent())!))).toBeLessThanOrEqual(0.005 * 12 + 1e-9);
  expect(Math.abs(sumOf(his.months) - his.fyMn)).toBeLessThan(1e-9);
  await expect(kpiValue(page, "fycost")).toHaveText(`${two(his.fyMn)} BDT Mn`);
});

test("the map: SL 1's pin tooltip and pop-up, a division filter and Reset, zoom", async () => {
  await page.goto(PAGE);
  await ready(page);
  await mapSvg(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
  const pin = pinOf(page, SL1);
  await expect(pin).toHaveCount(1);
  const tooltip = page.getByRole("tooltip");
  await expect(async () => {
    await page.mouse.move(0, 0);
    await pin.hover();
    await expect(tooltip).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(tooltip).toContainText(SL1);
  await expect(tooltip).toContainText("Sadaf Ad");
  expect(his.sl1.vendor).toContain("Sadaf Ad");
  await expect(tooltip).toContainText(`BDT ${taka(his.sl1.cost as number)}`);
  await expect(tooltip).toContainText("BDT 3,26,094");

  await pin.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(SL1);
  await expect(dialog).toContainText("No billboard photo yet");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // An assistive-technology click (detail 0, no pointer events) opens the pin too.
  await pin.dispatchEvent("click", { detail: 0 });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Mymensingh, clicked on the map where nothing lies on top of it.
  const mym = divisionPath(page, "Mymensingh");
  const n = Number(/, (\d+) sites?$/.exec((await mym.getAttribute("aria-label"))!)![1]);
  expect(n).toBeGreaterThan(0);
  await page.mouse.move(0, 0);
  const at = await pointOn(mym);
  expect(at, "a free point on Mymensingh").not.toBeNull();
  await page.mouse.click(at!.x, at!.y);
  await expect(mym).toHaveAttribute("aria-pressed", "true");
  for (const p of await mapSvg(page).locator("path[data-division]").all()) {
    const name = (await p.getAttribute("data-division"))!;
    await expect(p, name).toHaveAttribute("opacity", name === "Mymensingh" ? "1" : "0.3");
  }
  const pins = page.getByTestId("ooh-pin");
  await expect(pins).toHaveCount(n);
  expect(n).toBeLessThan(his.pinned);
  await expect(pin).toHaveCount(1);
  // Every pin shown lies in no other division's outline.
  const outside = await mapSvg(page).evaluate((el) => {
    const svg = el as unknown as SVGSVGElement;
    const others = [...svg.querySelectorAll<SVGPathElement>("path[data-division]")].filter((p) => p.dataset.division !== "Mymensingh");
    return [...svg.querySelectorAll<SVGGElement>("[data-testid=ooh-pin]")].flatMap((g) => {
      const m = /translate\(([-\d.e]+) ([-\d.e]+)\)/.exec(g.getAttribute("transform")!)!;
      const pt = { x: Number(m[1]), y: Number(m[2]) };
      return others.filter((p) => p.isPointInFill(pt)).map((p) => `${g.getAttribute("aria-label")} in ${p.dataset.division}`);
    });
  });
  expect(outside).toEqual([]);

  await page.getByRole("button", { name: "Reset map" }).click();
  await expect(pins).toHaveCount(his.pinned);
  for (const p of await mapSvg(page).locator("path[data-division]").all()) await expect(p).toHaveAttribute("opacity", "1");
  expect((await mapView(page)).k).toBe(1);

  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(async () => (await mapView(page)).k).toBeCloseTo(STEP ** 2, 6);
});

test("a mouse press on a division does not pan the map; keyboard focus pans its label into view", async () => {
  // Known start: reset, then three zoom steps (does not depend on the previous test's zoom).
  await page.getByRole("button", { name: "Reset map" }).click();
  await expect.poll(async () => (await mapView(page)).k).toBe(1);
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(async () => (await mapView(page)).k).toBeCloseTo(STEP ** 3, 6);
  await page.mouse.move(0, 0);
  // A division whose label (the map pans to it on focus) is off the map, with a free point of its own on the map.
  const target = await mapSvg(page).evaluate((el) => {
    const svg = el as unknown as SVGSVGElement;
    const m = svg.getScreenCTM()!, vb = svg.viewBox.baseVal;
    const tl = new DOMPoint(vb.x, vb.y).matrixTransform(m), br = new DOMPoint(vb.x + vb.width, vb.y + vb.height).matrixTransform(m);
    const paths = [...svg.querySelectorAll<SVGPathElement>("path[data-division]")];
    const labels = [...svg.querySelectorAll<SVGCircleElement>("g.pointer-events-none > circle")];
    for (const [i, p] of paths.entries()) {
      const c = labels[i].getBoundingClientRect();
      const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
      if (cx > tl.x + 32 && cx < br.x - 32 && cy > tl.y + 32 && cy < br.y - 32) continue; // its label is in view
      const r = p.getBoundingClientRect();
      for (let a = 1; a < 30; a++) for (let b = 1; b < 30; b++) {
        const x = r.left + (r.width * a) / 30, y = r.top + (r.height * b) / 30;
        if (x <= tl.x + 4 || x >= br.x - 4 || y <= tl.y + 4 || y >= br.y - 4 || x >= innerWidth || y >= innerHeight) continue;
        if (document.elementFromPoint(x, y) === p) return { name: p.dataset.division!, x, y };
      }
    }
    return null;
  });
  expect(target, "a division with its label off the map").not.toBeNull();
  const division = divisionPath(page, target!.name);
  const labelIn = () => mapSvg(page).evaluate((el, name) => {
    const svg = el as unknown as SVGSVGElement;
    const m = svg.getScreenCTM()!, vb = svg.viewBox.baseVal;
    const tl = new DOMPoint(vb.x, vb.y).matrixTransform(m), br = new DOMPoint(vb.x + vb.width, vb.y + vb.height).matrixTransform(m);
    const paths = [...svg.querySelectorAll<SVGPathElement>("path[data-division]")];
    const c = svg.querySelectorAll<SVGCircleElement>("g.pointer-events-none > circle")[paths.findIndex((p) => p.dataset.division === name)].getBoundingClientRect();
    const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    return cx >= tl.x && cx <= br.x && cy >= tl.y && cy <= br.y;
  }, target!.name);
  expect(await labelIn()).toBe(false);

  const before = await mapView(page);
  await page.mouse.move(target!.x, target!.y);
  await page.mouse.down();
  await frames(page);
  // The press focused the division (by mouse), and the map stayed where it was.
  await expect(division).toBeFocused();
  expect(await division.evaluate((el) => el.matches(":focus-visible"))).toBe(false);
  expect((await mapView(page)).t).toBe(before.t);
  // The drag that follows pans from there, without a select.
  await page.mouse.move(target!.x + 60, target!.y + 40, { steps: 6 });
  await page.mouse.up();
  const dragged = await mapView(page);
  expect(dragged.k).toBe(before.k);
  expect(dragged.x).toBeGreaterThan(before.x);
  await expect(division).toHaveAttribute("aria-pressed", "false");

  // Positive control: the same division by keyboard pans its label into view.
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(division).toBeFocused();
  expect(await division.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
  await expect.poll(labelIn).toBe(true);

  await page.getByRole("button", { name: "Reset map" }).click();
  await expect.poll(async () => (await mapView(page)).k).toBe(1);
});

test("a Location in the sites table scrolls to the map and focuses that pin", async () => {
  await page.goto(PAGE);
  await ready(page);
  const link = page.getByTestId("ooh-sites-table").getByRole("button", { name: SL1, exact: true });
  await link.scrollIntoViewIfNeeded();
  const mapTop = () => page.getByTestId("ooh-map").evaluate((el) => el.getBoundingClientRect().top);
  expect(await mapTop(), "the map card's top is above the screen").toBeLessThan(-100);
  await link.click();
  // The map card scrolls to the top of the screen (it keeps a 16px scroll margin).
  await expect.poll(mapTop).toBeGreaterThanOrEqual(0);
  await expect.poll(mapTop).toBeLessThan(40);
  await expect(page.getByTestId("ooh-map")).toBeInViewport();
  await expect(pinOf(page, SL1)).toBeFocused();
});

test("the Business filter shows only that business's sites, by the brand rule worked out here", async () => {
  const counts = await withE2eStore(async (store) => {
    let catalog = await getCatalog(store);
    // A full run has his brands by now (home-settings publishes his Savlon Soap ATL file under Toiletries). Run on its
    // own, after only the fresh-store specs, no brand of his is known yet: add that same one, as that upload would.
    if (!his.rows.some((r) => parts(r.brand).some((p) => catalog.brandOf(p)))) {
      const toiletries = catalog.businessOf("Toiletries");
      expect(toiletries, "the Toiletries business from the fresh-store specs").not.toBeNull();
      // Safe without cleanup: e2e temp store only, and later specs create this same brand.
      await createBrand(store, toiletries!.slug, "Savlon Soap");
      catalog = await getCatalog(store);
    }
    const bizOf = (brand: string) => {
      for (const p of parts(brand)) {
        const b = catalog.brandOf(p);
        if (b && catalog.businesses.some((x) => x.slug === b.businessSlug)) return b.businessSlug;
      }
      return null;
    };
    return catalog.businesses.filter((b) => !b.hidden)
      .map((b) => ({ name: b.name, sites: his.rows.filter((r) => bizOf(r.brand) === b.slug).length }))
      .sort((a, b) => b.sites - a.sites);
  });
  const pick = counts[0];
  expect(pick?.sites ?? 0, `a business with sites among ${JSON.stringify(counts)}`).toBeGreaterThan(0);
  await page.goto(PAGE);
  await ready(page);
  try {
    await chooseBusiness(page, pick.name);
    await expect(kpiValue(page, "sites")).toHaveText(String(pick.sites));
    await expect(sitesRows(page)).toHaveCount(pick.sites);
    await expect(page.getByTestId("ooh-division-table").locator("tfoot td").nth(1)).toHaveText(String(pick.sites));
  } finally {
    await chooseBusiness(page, "All businesses");
    await expect(kpiValue(page, "sites")).toHaveText("40");
  }
});

// Since the mobile makeover (12 Dec) a phone shows the sites as cards: the region keeps its sideways scroll box, but a
// card fits it, so there is nothing to scroll (spec: docs/spine/specs/2026-12-12-mobile-makeover-design.md, decision 6).
test("phone, 375 px: no sideways page scroll; the sites are cards that fit their region", async () => {
  await page.setViewportSize({ width: 375, height: 812 });
  try {
    await page.goto(PAGE);
    await noSideScroll(page, "2.3 at 375");
    const region = page.getByRole("region", { name: "All billboard sites" });
    await expect(region.locator("table")).toHaveAttribute("data-phone-table", "");
    await expect(region.locator("tbody tr").first()).toHaveCSS("display", "grid");
    const r = await region.evaluate((el) => {
      el.scrollLeft = 120;
      return { scroll: el.scrollWidth, client: el.clientWidth, left: el.scrollLeft, overflow: getComputedStyle(el).overflowX, tab: el.tabIndex };
    });
    expect(r.scroll).toBeLessThanOrEqual(r.client);
    expect(r.left).toBe(0);
    expect(r.overflow).toBe("auto");
    expect(r.tab).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await shot(page, "phone");
  } finally {
    await page.setViewportSize({ width: 1280, height: 900 });
  }
});

test("dark mode: the map keeps its 8 divisions and the credit", async () => {
  await page.goto(PAGE);
  await ready(page);
  const html = page.locator("html");
  try {
    await expect(async () => {
      await themeToggle(page, "Dark mode").click({ timeout: 2_000 });
      await expect(html).toHaveClass(/(^|\s)dark(\s|$)/, { timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    const divisions = mapSvg(page).getByRole("button", { name: / division, \d+ sites?$/ });
    await expect(divisions).toHaveCount(8);
    for (const d of await divisions.all()) await expect(d).toBeVisible();
    await expect(page.getByText(CREDIT, { exact: true })).toBeVisible();
    await shot(page, "desktop-dark");
  } finally {
    if (await themeToggle(page, "Light mode").isVisible()) await themeToggle(page, "Light mode").click();
    await expect(html).not.toHaveClass(/(^|\s)dark(\s|$)/);
  }
});

test("Columns button: common columns by default, ticks kept after a reload, and back to the default", async () => {
  const KEY = "aci-ooh-sites-columns";
  const DEFAULT = ["Photo", "Location", "Division", "Brand", "Business", "Status", "Contract cost (BDT)", "FY 2026-27 (BDT)", "Map pin"];
  const heads = async () => (await page.getByTestId("ooh-sites-table").locator("thead th").filter({ visible: true }).allInnerTexts()).map((t) => t.trim()).filter(Boolean);
  const head = (name: string) => page.getByTestId("ooh-sites-table").locator("thead th").filter({ hasText: new RegExp(`^${name}$`) });
  const tick = async (name: string) => {
    await page.getByTestId("ooh-columns").click();
    await page.getByRole("menuitemcheckbox", { name, exact: true }).click();
    await page.keyboard.press("Escape");
  };
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(PAGE);
  await page.evaluate((k) => localStorage.removeItem(k), KEY);
  await page.reload();
  await ready(page);
  try {
    await expect.poll(heads).toEqual(DEFAULT);
    await tick("Brand");
    await tick("Vendor");
    await expect(head("Brand")).toBeHidden();
    await expect(head("Vendor")).toBeVisible();
    await page.reload();
    await ready(page);
    await expect(head("Brand")).toBeHidden();
    await expect(head("Vendor")).toBeVisible();
    await page.getByTestId("ooh-columns").click();
    await page.getByRole("menuitem", { name: "Show default columns", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect.poll(heads).toEqual(DEFAULT);
  } finally {
    await page.evaluate((k) => localStorage.removeItem(k), KEY);
  }
});
