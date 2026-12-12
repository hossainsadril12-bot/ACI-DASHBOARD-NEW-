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
/** The visible card: while a page streams in, Next can hold a hidden copy of its body, so the test id can be there twice. */
const oohCard = (page: Page) => page.getByTestId("home-ooh").filter({ visible: true });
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
/** 2.3's "Billboard cost FY" card: the figure and its unit, as ooh-page.spec.ts reads it. */
const fyCostCard = (page: Page) => page.getByTestId("ooh-kpi-fycost").filter({ visible: true }).locator(":scope > div > p > span").first();
/**
 * The page-appear motion (globals.css `page-enter`: up to 200 ms delay plus 240 ms) has finished. Until then a block
 * mid-fade sits below opacity 1, and `readability` leaves out text under an opacity below 1.
 */
const appeared = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => document.getAnimations().filter((a) => (a as CSSAnimation).animationName === "page-enter").length), {
      message: "the page-appear motion (page-enter) has finished on every block",
      timeout: 5_000,
    })
    .toBe(0);
const noSideScroll = async (page: Page, width: number, what: string) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth), what).toBeLessThanOrEqual(width);
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });

let admin: BrowserContext;
let viewer: BrowserContext;
let page: Page;
let jpeg: Buffer;
let photoId: string;
let beforeDelete: number;
/** The brand the pasted row carries: one on the e2e store's Brands list that belongs to a business (test 6). */
let pasteBrand: string;
/** The start guard passed (client files present, no OOH sites dataset): only then does afterAll seed his 40 sites. */
let started = false;

test.beforeAll(async ({ browser }, testInfo) => {
  test.skip(!hasClientFiles, "client files not present");
  expect(await activeSites(), "the walk starts with no OOH sites dataset (run it through its own project)").toBeNull();
  started = true;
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
    // His 40 sites with the seed's ids: the baseline the chromium project's OOH specs check for. Not when the start guard
    // refused the run: a store that already had OOH sites is left as it was.
    if (started) await seedOohSites();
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
  await expect(row.locator("td").nth(10)).toHaveText(taka(510000)); // 5,10,000
  expect(span(START, END)).toBe(51);
  await expect(row.locator("td").nth(11)).toHaveText(taka(((510000 / 51) * 365) / 12)); // 3,04,167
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

test("6. way 4, Paste from Excel: one row added, with a brand on the Brands list", async () => {
  // A brand the fresh-store specs put on the Brands list (phase2c-names adds "Savlon Handwash"), shown, of a shown
  // business, read from the e2e store's catalog: so test 10's Business filter has a site to narrow to. The walk adds no
  // brand itself (home-settings.spec.ts later uploads one and expects it new).
  const catalog = await withE2eStore((store) => getCatalog(store));
  const shownBiz = new Map(catalog.businesses.filter((b) => !b.hidden).map((b) => [b.slug, b.name]));
  const listed = catalog.brands.filter((b) => !b.hidden && shownBiz.has(b.businessSlug) && parts(b.name).length === 1)
    .sort((a, b) => Number(b.name === "Savlon Handwash") - Number(a.name === "Savlon Handwash"));
  expect(listed.length, `the e2e store's Brands list has a shown brand of a shown business (found ${catalog.brands.map((b) => b.name).join(", ") || "no brands"})`).toBeGreaterThan(0);
  pasteBrand = listed[0].name;

  await open(page);
  const dialog = await openDialog(page, toolbar(page).getByRole("button", { name: "Paste from Excel", exact: true }));
  const row = ["", PASTED, pasteBrand, "20x10 ft", START, END, "51,000", "E2E Vendor", "23.75", "90.4"];
  await dialog.getByLabel("Rows from Excel").fill(row.join("\t"));
  const preview = dialog.getByTestId("ooh-paste-preview");
  await expect(preview.getByRole("heading", { name: "1 row to add", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Add 1 site", exact: true }).click();
  await expect(toast(page, "Pasted 1 site")).toBeVisible();
  await expect.poll(() => kpiSites(page)).toBe(42);
  await expect(rowOf(page, PASTED)).toHaveCount(1);
  // Its Business cell names the brand's business (the catalog's, read above).
  await expect(rowOf(page, PASTED).locator("td").nth(7)).toHaveText(shownBiz.get(listed[0].businessSlug)!);
});

test("7. cost by day: the walk's site's FY cell and the FY cost card, worked out here", async () => {
  await open(page);
  const site = (await activeSites())!.data.find((s) => s.location === SITE)!;
  await expect(rowOf(page, SITE).locator("td").nth(12)).toHaveText(taka(10000 * inside(site, FY_LO, FY_HI)));
  const all = (await activeSites())!.data;
  const fyMn = mn2(all.reduce((t, s) => t + perDay(s) * inside(s, FY_LO, FY_HI), 0));
  await expect(fyCostCard(page)).toHaveText(`${fyMn} BDT Mn`);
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
  await expect(rowOf(page, SITE).locator("td").nth(10)).toHaveText(taka(612000));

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
  // The version before the delete is the one after the edit: the cost is 6,12,000, not the first 5,10,000.
  await expect(rowOf(page, SITE).locator("td").nth(10)).toHaveText(taka(612000));
  expect((await activeSites())!.data.find((s) => s.location === SITE)!.cost).toBe(612000);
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
  for (const [i, r] of want.rows.entries()) await expect(cells.nth(i).locator("td:not([data-slot=phone-more])")).toHaveText(r);
  if (want.more) await expect(oohCard(page).getByText(want.more, { exact: true })).toBeVisible();
  else await expect(oohCard(page).getByText(/more on the OOH page$/)).toHaveCount(0);
  await expect(oohCard(page).getByTestId("home-ooh-map").locator("[data-pin]")).toHaveCount(want.pinned);
  // Home and 2.3 agree: Sites and FY cost equal the 2.3 cards.
  await oohCard(page).getByTestId("home-ooh-map").click();
  await expect(page).toHaveURL(/\/ooh$/);
  await expect.poll(() => kpiSites(page)).toBe(sites.length);
  await expect(fyCostCard(page)).toHaveText(`${want.values[1]} BDT Mn`);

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
  // A real narrowing: test 6's pasted site carries a listed brand, so the business has sites, and not all of them.
  expect(pick.sites.length, `${pick.name} has billboard sites by the brand rule (test 6 pasted one with ${pasteBrand})`).toBeGreaterThan(0);
  expect(pick.sites.length, `${pick.name} narrows the list`).toBeLessThan(sites.length);
  const narrowed = homeByHand(pick.sites);
  await openHome(page);
  try {
    await chooseBusiness(page, pick.name);
    await expect.poll(() => homeValues(page)).toEqual(narrowed.values);
    // 2.3 under the same filter: its Sites and FY cost cards equal the same hand figures.
    await open(page);
    await expect.poll(() => kpiSites(page)).toBe(pick.sites.length);
    await expect(fyCostCard(page)).toHaveText(`${narrowed.values[1]} BDT Mn`);
  } finally {
    await openHome(page);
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
  const DARK = /(^|\s)dark(\s|$)/;
  /** The page is in the pass's theme: `html` has the dark class in a dark pass and lacks it in a light one. */
  const inTheme = (dark: boolean, what: string) => (dark ? expect(html, what).toHaveClass(DARK) : expect(html, what).not.toHaveClass(DARK));
  const setTheme = async (dark: boolean) => {
    const to = dark ? "Dark mode" : "Light mode";
    // Before the top bar has mounted neither toggle is there: wait for one, then a missing `to` means already in it.
    await expect(themeToggle(page, "Dark mode").or(themeToggle(page, "Light mode"))).toBeVisible();
    if (!(await themeToggle(page, to).isVisible())) return; // already in that theme
    await expect(async () => {
      await themeToggle(page, to).click({ timeout: 2_000 });
      if (dark) await expect(html).toHaveClass(DARK, { timeout: 2_000 });
      else await expect(html).not.toHaveClass(DARK, { timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
  };
  try {
    for (const dark of [false, true]) {
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await openHome(page);
        if (width >= 768) await setTheme(dark);
        const pass = `${width}, ${dark ? "dark" : "light"}`;
        await inTheme(dark, `Home at ${pass}`);
        await expect(oohCard(page)).toBeVisible();
        await noSideScroll(page, width, `Home at ${width}`);
        await appeared(page);
        const { texts } = await readability(oohCard(page));
        expect(texts.length, `the OOH card's text at ${pass}`).toBeGreaterThan(0);
        for (const t of texts) expect(t.ratio, `"${t.text}" (${t.tag}) at ${pass}`).toBeGreaterThanOrEqual(4.5);
        await shot(page, `home-${width}-${dark ? "dark" : "light"}`);
        await open(page);
        await inTheme(dark, `2.3 at ${pass}`);
        await noSideScroll(page, width, `2.3 at ${width}`);
        await shot(page, `ooh-${width}-${dark ? "dark" : "light"}`);
      }
    }
  } finally {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page);
    await setTheme(false);
    await expect(html).not.toHaveClass(DARK);
  }
});
