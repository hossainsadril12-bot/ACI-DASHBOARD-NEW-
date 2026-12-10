import fs from "node:fs";
import { test, expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { clientFile, hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { seedDigitalIfMissing } from "./digital-seed";
import { OOH_MASTER, seedOohSites } from "./ooh-seed";
import { ready, readability, sitesRows, withE2eStore } from "./ooh-helpers";
import { readBilling } from "../src/lib/ingest/readers/billing";
import { readBillboard } from "../src/lib/ingest/readers/billboard";
import { readCalendar } from "../src/lib/ingest/readers/calendar";
import { readChannel } from "../src/lib/ingest/readers/channel";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { readAtl, atlBrands, readAtlTitle } from "../src/lib/ingest/readers/atl";
import { readFy } from "../src/lib/ingest/readers/fy";
import { applyCatalogChanges, getCatalog } from "../src/store/catalog";
import { BUSINESS_COOKIE } from "../src/lib/business-filter";
import { getActiveData, listActiveVersions, publishVersion } from "../src/store/datasets";

// Downloads part A, end to end on the e2e temp store with his Billboard master sheet: the Download menu on 2.3, the
// page as Excel and CSV (with the filters it is showing), and the Source Excel (his uploaded file, byte for byte), for
// the admin and for a signed-out viewer.
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const PAGE = "/ooh?fy=2027";
let viewer: BrowserContext;

test.beforeAll(async ({ browser }, testInfo) => {
  test.skip(!hasClientFiles, "client files not present");
  if (!(await withE2eStore((store) => getActiveData(store, "ooh-sites")))) await seedOohSites();
  viewer = await browser.newContext({ baseURL: testInfo.project.use.baseURL, storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 900 } });
});
test.afterAll(async () => { await viewer?.close(); });

/** Opens the menu: a click before the page has hydrated is lost, so it is repeated until the menu shows. */
async function openMenu(page: Page) {
  await expect(async () => {
    await page.getByTestId("download-menu").click({ timeout: 2_000 });
    await expect(page.getByRole("menu")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  return page.getByRole("menu");
}
/** The menu's box once it has stopped zooming in (opacity 1 and two equal reads in a row). */
async function stableBox(menu: Locator) {
  let last = "";
  await expect(async () => {
    const opacity = await menu.evaluate((el) => getComputedStyle(el).opacity);
    const b = await menu.boundingBox();
    const now = JSON.stringify(b);
    const same = now === last;
    last = now;
    expect(opacity === "1" && b !== null && same, `menu settled (opacity ${opacity})`).toBe(true);
  }).toPass({ timeout: 10_000, intervals: [150] });
  return (await menu.boundingBox())!;
}
async function download(page: Page, name: string | RegExp) {
  const menu = await openMenu(page);
  const [dl] = await Promise.all([page.waitForEvent("download"), menu.getByRole("menuitem", { name }).click()]);
  const bytes = fs.readFileSync((await dl.path())!);
  return { name: dl.suggestedFilename(), bytes };
}

for (const who of ["admin", "signed out"] as const) {
  test(`2.3 OOH Download menu as ${who}: Excel, CSV and Source Excel`, async ({ page: adminPage }) => {
    test.skip(!hasClientFiles, "client files not present");
    const page = who === "admin" ? adminPage : await viewer.newPage();
    await page.goto(PAGE);
    await ready(page);
    const rowCount = await sitesRows(page).count();
    expect(rowCount).toBe(40);

    const menu = await openMenu(page);
    await expect(menu.getByText("Source Excel", { exact: true })).toBeVisible();
    await expect(menu.getByText("This page as shown", { exact: true })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: OOH_MASTER })).toBeVisible();
    // Every piece of text in the menu is readable, and there is text to check (the menu has finished fading in).
    await expect.poll(async () => (await readability(menu)).texts.length).toBeGreaterThan(0);
    for (const t of (await readability(menu)).texts) expect(t.ratio, t.text).toBeGreaterThanOrEqual(4.5);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);

    // This page as shown, Excel: Summary first, the sites sheet with one row per site, the page's FY filter.
    const x = await download(page, "Excel (.xlsx)");
    expect(x.name).toMatch(/^MediaMind_OOH-Media-Performance_All_\d{4}-\d{2}-\d{2}\.xlsx$/);
    const wb = XLSX.read(x.bytes);
    expect(wb.SheetNames[0]).toBe("Summary");
    expect(wb.SheetNames).toContain("All billboard sites");
    expect(XLSX.utils.sheet_to_json(wb.Sheets["All billboard sites"]).length).toBe(rowCount);
    expect(XLSX.utils.sheet_to_csv(wb.Sheets.Summary)).toContain("FY 2027-28");

    // CSV: starts with the byte order mark and carries the same filters.
    const c = await download(page, "CSV (.csv)");
    expect(c.name).toMatch(/\.csv$/);
    expect([...c.bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(c.bytes.toString("utf8")).toContain("FY 2027-28");

    // Source Excel: his uploaded file, byte for byte.
    const s = await download(page, OOH_MASTER);
    expect(s.name).toBe(OOH_MASTER);
    expect(Buffer.compare(s.bytes, clientFile(OOH_MASTER))).toBe(0);
    if (who === "signed out") await page.close();
  });
}

// Home: the Download menu is in the header; the page as Excel has the OOH snapshot the page shows.
test("1 Home Download menu: Excel carries the page's OOH snapshot and the menu lists the Source Excel", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  await page.goto("/");
  await expect(page.getByTestId("home-ooh")).toBeVisible();
  const sites = Number((await page.getByTestId("home-ooh-figure").first().locator("dd").first().innerText()).replace(/\D/g, ""));
  expect(sites).toBe(40);
  const menu = await openMenu(page);
  await expect(menu.getByText("This page as shown", { exact: true })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: OOH_MASTER })).toBeVisible();
  await page.keyboard.press("Escape");
  const x = await download(page, "Excel (.xlsx)");
  expect(x.name).toMatch(/^MediaMind_Home_All_\d{4}-\d{2}-\d{2}\.xlsx$/);
  const wb = XLSX.read(x.bytes);
  expect(wb.SheetNames[0]).toBe("Summary");
  expect(wb.SheetNames).toContain("OOH snapshot");
  // Each Home snapshot table starts with a context row ("Shows" and the card's title and sub), then the figures.
  const snapshot = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets["OOH snapshot"]);
  expect(snapshot[0].Figure).toBe("Shows");
  expect(typeof snapshot[0].Count).toBe("string");
  expect(snapshot[1].Figure).toBe("Sites");
  expect(snapshot[1].Count).toBe(sites);
  const c = await download(page, "CSV (.csv)");
  expect([...c.bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
});

// 2.2 Digital: with Show all the page lists every Meta row; the download's Meta sheet has the same rows (plus the Total row).
test("2.2 Digital Download menu: the Meta sheet has every row the page shows with Show all", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(120_000);
  await seedDigitalIfMissing();
  await page.goto("/digital-performance?platform=Meta&all=1");
  await expect(page.getByTestId("dg-table")).toBeVisible();
  const rows = await page.getByTestId("dg-row").count();
  expect(rows).toBeGreaterThan(50); // positive control: the page would cut at 50 without Show all
  const menu = await openMenu(page);
  await expect(menu.getByText("Source Excel", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  const x = await download(page, "Excel (.xlsx)");
  expect(x.name).toMatch(/^MediaMind_Digital-Media-Performance_All_\d{4}-\d{2}-\d{2}\.xlsx$/);
  const wb = XLSX.read(x.bytes);
  expect(wb.SheetNames[0]).toBe("Summary");
  expect(wb.SheetNames).toContain("Meta");
  expect(wb.SheetNames).not.toContain("YouTube"); // the page was showing the Meta platform only
  expect(XLSX.utils.sheet_to_json(wb.Sheets.Meta).length).toBe(rows + 1); // every row, then the Total row
  expect(XLSX.utils.sheet_to_csv(wb.Sheets.Summary)).toContain("Platform: Meta");
  // Without Show all the page cuts at 50 rows, the download does not.
  await page.goto("/digital-performance?platform=Meta");
  await expect(page.getByTestId("dg-row")).toHaveCount(50);
  const y = await download(page, "Excel (.xlsx)");
  expect(XLSX.utils.sheet_to_json(XLSX.read(y.bytes).Sheets.Meta).length).toBe(rows + 1);
});

// His Channel Cost and Activity Calendar files, published straight into the e2e temp store when an earlier spec has not.
const CHANNEL_FILE = "Channel_Cost_26-27_Nov26_Updated_V5_11.11.26.xlsx";
const CALENDAR_FILE = "All_Activity_Calender_FY_26-27.xlsx";
const BILLING_FILE = "Dashboard_Media_Final_Fixed_26th_October_2026.xlsx";
const FY_FILE = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
const ATL_FILE = "12._2026_Dash_Board_-_Salt_-_Oct26.xlsx";
const BILLBOARD_FILE = "Billboard_Billing_Status_Updated_10th_Nov26.xlsx";
async function seedPublished(datasetKey: "channel" | "calendar" | "billing" | "billboard", file: string) {
  await withE2eStore(async (store) => {
    const bytes = clientFile(file);
    const book = openWorkbook(new Uint8Array(bytes), datasetKey === "billboard" ? { styles: true } : undefined);
    const read = { channel: readChannel, calendar: readCalendar, billing: readBilling, billboard: readBillboard }[datasetKey](book);
    // An earlier spec may have left a small test file in its place: only his own file (same label) is left alone.
    const have = await listActiveVersions(store);
    if (have.some((v) => v.datasetKey === datasetKey && v.label === read.label)) return;
    await publishVersion(store, { datasetKey, kind: datasetKey, label: read.label, source: "upload", summary: {}, data: read.data, file: { name: file, bytes } });
  });
}

// 4.1 Channel: the table has a row per channel; the download's sheet has the same rows (plus the Total row), and the rows filter follows.
test("4.1 Channel Download menu: the Excel sheet has every row the page shows, and follows the rows filter", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(120_000);
  await seedPublished("channel", CHANNEL_FILE);
  await page.goto("/channel/electronic");
  await expect(page.getByTestId("ch-table")).toBeVisible();
  const rows = await page.getByTestId("ch-row").count();
  expect(rows).toBeGreaterThan(5);
  const menu = await openMenu(page);
  await expect(menu.getByText("Source Excel", { exact: true })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: CHANNEL_FILE })).toBeVisible();
  await page.keyboard.press("Escape");
  const x = await download(page, "Excel (.xlsx)");
  expect(x.name).toMatch(/^MediaMind_Electronic-Media_All_\d{4}-\d{2}-\d{2}\.xlsx$/);
  const wb = XLSX.read(x.bytes);
  expect(wb.SheetNames[0]).toBe("Summary");
  expect(wb.SheetNames).toContain("Electronic Media");
  expect(XLSX.utils.sheet_to_json(wb.Sheets["Electronic Media"]).length).toBe(rows + 1);
  expect(XLSX.utils.sheet_to_csv(wb.Sheets.Summary)).toContain("Rows: All");
  await page.goto("/channel/electronic?rows=spend");
  await expect(page.getByTestId("ch-table")).toBeVisible();
  const spendRows = await page.getByTestId("ch-row").count();
  expect(spendRows).toBeLessThan(rows);
  const y = await download(page, "Excel (.xlsx)");
  const wb2 = XLSX.read(y.bytes);
  expect(XLSX.utils.sheet_to_json(wb2.Sheets["Electronic Media"]).length).toBe(spendRows + 1);
  expect(XLSX.utils.sheet_to_csv(wb2.Sheets.Summary)).toContain("Rows: With spend");
});

// 3.1 Calendar: the Oct'26 sheet's Grand Total in the download is his answer key, 39.327 BDT Mn.
test("3.1 Calendar Download menu: the Oct'26 sheet's Grand Total is 39.327 BDT Mn", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(120_000);
  await seedPublished("calendar", CALENDAR_FILE);
  await page.goto("/calendar?view=sheet&sheet=2026-10");
  await expect(page.getByTestId("sheet-grand-total")).toBeVisible();
  const menu = await openMenu(page);
  await expect(menu.getByText("Source Excel", { exact: true })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: CALENDAR_FILE })).toBeVisible();
  await page.keyboard.press("Escape");
  const x = await download(page, "Excel (.xlsx)");
  expect(x.name).toMatch(/^MediaMind_Monthly-Activity-Calendar_All_\d{4}-\d{2}-\d{2}\.xlsx$/);
  const wb = XLSX.read(x.bytes);
  expect(wb.SheetNames[0]).toBe("Summary");
  expect(wb.SheetNames).toContain("Spend by month");
  expect(wb.SheetNames).toContain("Notes");
  const sheet = wb.SheetNames.find((n) => n.startsWith("Sheet Oct"))!;
  expect(sheet).toBeTruthy();
  const grand = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheet]).at(-1)!;
  expect(grand.Business).toBe("Grand Total");
  expect(grand["Total (BDT Mn)"] as number).toBeCloseTo(39.327, 3);
  expect(XLSX.utils.sheet_to_csv(wb.Sheets.Summary)).toContain("Sheet: Oct'26");
});

// 5.3 Billing sheet: the page cuts at 100 lines; the download has every matched line (plus the totals row), all 22 headings,
// and every amount is a number in Excel.
test("5.3 Media Billing Data Sheet Download menu: every matched line, all 22 headings, money cells are numbers", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(180_000);
  await seedPublished("billing", BILLING_FILE);
  await page.goto("/billing/sheet?fy=all");
  const table = page.getByTestId("bs-table");
  await expect(table).toBeVisible();
  const caption = (await table.innerText()).match(/(\d+) of (\d+) lines shown/)!;
  const matched = Number(caption[2]);
  expect(Number(caption[1])).toBe(100); // positive control: the page cuts here
  expect(matched).toBeGreaterThan(100);
  const headings = (await table.locator("thead th").allInnerTexts()).map((h) => h.trim());
  expect(headings).toHaveLength(22);
  const menu = await openMenu(page);
  await expect(menu.getByRole("menuitem", { name: BILLING_FILE })).toBeVisible();
  await page.keyboard.press("Escape");
  const x = await download(page, "Excel (.xlsx)");
  expect(x.name).toMatch(/^MediaMind_Media-Billing-Data-Sheet_All_\d{4}-\d{2}-\d{2}\.xlsx$/);
  const wb = XLSX.read(x.bytes);
  expect(wb.SheetNames[0]).toBe("Summary");
  const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["Master sheet"], { header: 1 });
  expect(grid.length).toBe(1 + matched + 1); // heading, every line, the totals row
  expect((grid[0] as string[]).map((h) => h.replace(/ \(BDT\)$/, ""))).toEqual(headings);
  const money = (grid[0] as string[]).map((h, i) => (h.endsWith(" (BDT)") ? i : -1)).filter((i) => i >= 0);
  expect(money).toHaveLength(9);
  let numbers = 0;
  for (const row of grid.slice(1, -1) as unknown[][]) for (const i of money) {
    if (typeof row[i] === "number") numbers++;
    else expect(String(row[i] ?? ""), "a money cell is a number, his text, or empty").not.toMatch(/^[\d,.]+$/);
  }
  expect(numbers).toBeGreaterThan(3000);
  expect(XLSX.utils.sheet_to_csv(wb.Sheets.Summary)).toContain("All years");
});

// 5.4 OOH bills: the page cuts at 60 bills; the download has every bill the filters match (plus the total row), follows the
// status chip, and writes readable dates as dates.
test("5.4 OOH Media Bill Details Download menu: every bill, follows the status filter, dates are dates", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(180_000);
  await seedPublished("billboard", BILLBOARD_FILE);
  const matchedOf = async (url: string) => {
    await page.goto(url);
    const table = page.getByTestId("ob-table");
    await expect(table).toBeVisible();
    const m = (await table.innerText()).match(/(\d+) of (\d+) bills/)!;
    return { shown: Number(m[1]), matched: Number(m[2]) };
  };
  const all = await matchedOf("/billing/ooh?fy=all");
  expect(all.shown).toBe(60); // positive control: the page cuts here
  expect(all.matched).toBeGreaterThan(60);
  const menu = await openMenu(page);
  await expect(menu.getByRole("menuitem", { name: BILLBOARD_FILE })).toBeVisible();
  await page.keyboard.press("Escape");
  const x = await download(page, "Excel (.xlsx)");
  expect(x.name).toMatch(/^MediaMind_OOH-Media-Bill-Details_All_\d{4}-\d{2}-\d{2}\.xlsx$/);
  const wb = XLSX.read(x.bytes, { cellDates: true });
  expect(wb.SheetNames[0]).toBe("Summary");
  expect(wb.SheetNames).toEqual(expect.arrayContaining(["By status", "By vendor", "Bills"]));
  const bills = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets.Bills);
  expect(bills.length).toBe(all.matched + 1);
  expect(bills.slice(0, -1).some((b) => b["Start Date"] instanceof Date)).toBe(true);
  expect(bills.slice(0, -1).every((b) => typeof b["Bill Amount (BDT)"] === "number")).toBe(true);
  expect(XLSX.utils.sheet_to_csv(wb.Sheets.Summary)).toContain("Status: All");
  const open = await matchedOf("/billing/ooh?fy=all&status=open");
  expect(open.matched).toBeLessThan(all.matched);
  const y = await download(page, "Excel (.xlsx)");
  const wb2 = XLSX.read(y.bytes);
  expect(XLSX.utils.sheet_to_json(wb2.Sheets.Bills).length).toBe(open.matched + 1);
  expect(XLSX.utils.sheet_to_csv(wb2.Sheets.Summary)).toContain("Status: Not yet paid");
});

test("Source Excel takes a key with a space, and refusals are plain 404s", async ({ request }) => {
  // A key with a space reaches the key check (a known family): no file yet, not "Not found."
  const spaced = await request.get(`/api/download/source/${encodeURIComponent("atl:No Such Category")}`);
  expect(spaced.status()).toBe(404);
  expect(await spaced.text()).toBe("No uploaded file for this data yet.");
  // Not decoded twice: "%2525" is the key "atl:100%25" (valid shape, no file), never "atl:100%".
  const pct = await request.get(`/api/download/source/${encodeURIComponent("atl:100%25")}`);
  expect(pct.status()).toBe(404);
  expect(await pct.text()).toBe("No uploaded file for this data yet.");
  const traversal = await request.get("/api/download/source/..%2Fetc");
  expect(traversal.status()).toBe(404);
  expect(await traversal.text()).toBe("Not found.");
  const unknown = await request.get("/api/download/nope/xlsx");
  expect(unknown.status()).toBe(404);
  expect(await unknown.text()).toBe("Not found.");
});

// The menu on a phone, in light and in dark: it stays on screen, the page does not scroll sideways, and the group labels
// (and the note under an edited source, when there is one) are readable against the menu's own background.
for (const theme of ["light", "dark"] as const) {
  test(`2.3 OOH Download menu at 375 px in ${theme}: on screen, no sideways scroll, readable`, async ({ page }) => {
    test.skip(!hasClientFiles, "client files not present");
    await page.setViewportSize({ width: 375, height: 800 });
    await page.addInitScript((t) => localStorage.setItem("aci-theme", t), theme);
    await page.goto(PAGE);
    await ready(page);
    await expect(page.locator("html")).toHaveClass(theme === "dark" ? /(^|\s)dark(\s|$)/ : /^((?!\bdark\b).)*$/);
    const menu = await openMenu(page);
    await expect(menu.getByText("This page as shown", { exact: true })).toBeVisible();
    const box = await stableBox(menu);
    expect(box.x, "left edge on screen").toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, "right edge on screen").toBeLessThanOrEqual(375);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "no sideways page scroll").toBe(true);
    // The menu fades in: measure once its labels are fully opaque (text under an opacity below 1 is left out of the measure).
    await expect.poll(async () => (await readability(menu)).texts.some((t) => t.text.startsWith("Source Excel"))).toBe(true);
    const texts = (await readability(menu)).texts;
    const wanted = ["Source Excel", "This page as shown"];
    if (await menu.getByText("Last uploaded file.", { exact: false }).count()) wanted.push("Last uploaded file.");
    for (const w of wanted) {
      const hit = texts.filter((t) => t.text.startsWith(w));
      expect(hit.length, `${w} is measured`).toBeGreaterThan(0);
      for (const t of hit) expect(t.ratio, `${theme}: ${t.text}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const t of texts) expect(t.ratio, `${theme}: ${t.text}`).toBeGreaterThanOrEqual(4.5);
  });
}

// ---- The walk: every one of the 14 report pages, as admin, signed out, on a phone, in light and in dark. ----

type WalkPage = { id: string; url: string; files: (string | RegExp)[] };
const WALK: WalkPage[] = [
  { id: "home", url: "/", files: [OOH_MASTER] },
  { id: "atl", url: "/atl", files: [/^[^(]+\.xlsx$/] },
  { id: "digital-performance", url: "/digital-performance", files: [] },
  { id: "ooh", url: "/ooh", files: [OOH_MASTER] },
  { id: "influencer", url: "/influencer", files: [] },
  { id: "calendar", url: "/calendar", files: [CALENDAR_FILE] },
  { id: "fy-spend", url: "/fy-spend", files: [FY_FILE] },
  { id: "channel-electronic", url: "/channel/electronic", files: [CHANNEL_FILE] },
  { id: "channel-digital", url: "/channel/digital", files: [CHANNEL_FILE] },
  { id: "channel-press-radio", url: "/channel/press-radio", files: [CHANNEL_FILE] },
  { id: "billing-overview", url: "/billing/overview", files: [BILLING_FILE] },
  { id: "billing-vendors", url: "/billing/vendors", files: [BILLING_FILE] },
  { id: "billing-sheet", url: "/billing/sheet", files: [BILLING_FILE] },
  { id: "billing-ooh", url: "/billing/ooh", files: [BILLBOARD_FILE] },
];

/** His FY file and one ATL file, published straight into the e2e temp store when an earlier spec has not. */
async function seedWalkData() {
  await seedDigitalIfMissing();
  await seedPublished("channel", CHANNEL_FILE);
  await seedPublished("calendar", CALENDAR_FILE);
  await seedPublished("billing", BILLING_FILE);
  await seedPublished("billboard", BILLBOARD_FILE);
  await withE2eStore(async (store) => {
    const have = await listActiveVersions(store);
    if (!have.some((v) => v.datasetKey === "fy")) {
      const bytes = clientFile(FY_FILE);
      const read = readFy(openWorkbook(new Uint8Array(bytes)));
      await publishVersion(store, { datasetKey: "fy", kind: "fy", label: read.label, source: "upload", summary: {}, data: read.data, file: { name: FY_FILE, bytes } });
    }
    if (!have.some((v) => v.datasetKey.startsWith("atl:"))) {
      const bytes = clientFile(`atl/${ATL_FILE}`);
      const wb = openWorkbook(new Uint8Array(bytes));
      const title = readAtlTitle(wb);
      const brands = atlBrands(wb);
      let cat = await getCatalog(store);
      if (!cat.businesses.length) {
        await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addBusiness" as const, name: "Salt" }]));
        cat = await getCatalog(store);
      }
      const biz = cat.businesses.find((b) => b.slug === "salt") ?? cat.businesses[0];
      await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addAtl" as const, name: title, businessSlug: biz.slug, ownBrands: brands.slice(0, 1) }]));
      const slug = (await getCatalog(store)).atlOf(title)!.slug;
      const read = readAtl(wb, { fileName: ATL_FILE, atlCategory: { slug, name: title, business: biz.slug, ownBrands: brands.slice(0, 1) } });
      await publishVersion(store, { datasetKey: read.datasetKey, kind: "atl", label: read.label, source: "upload", summary: {}, data: read.data, file: { name: ATL_FILE, bytes } });
    }
  });
}

const h1Of = async (page: Page) => (await page.locator("h1").first().innerText()).trim().replace(/^\d+(\.\d+)?\s+/, ""); // the section number is not in the file title
async function loaded(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator("h1").first()).toBeVisible();
  // While the page streams in, a hidden copy of the button can exist for a moment: wait for the one.
  await expect(page.getByTestId("download-menu"), url).toHaveCount(1, { timeout: 30_000 });
  await expect(page.getByTestId("download-menu").filter({ visible: true }), url).toHaveCount(1, { timeout: 30_000 });
}

test.describe("walk", () => {
  test.beforeAll(async () => {
    test.skip(!hasClientFiles, "client files not present");
    test.setTimeout(300_000);
    await seedWalkData();
  });

  for (const p of WALK) {
    test(`walk ${p.id}: menu, Excel and CSV parse, Summary title is the page heading`, async ({ page }) => {
      test.skip(!hasClientFiles, "client files not present");
      test.setTimeout(180_000);
      await loaded(page, p.url);
      const title = await h1Of(page);
      const menu = await openMenu(page);
      await expect(menu.getByText("This page as shown", { exact: true })).toBeVisible();
      for (const f of p.files) await expect(menu.getByRole("menuitem", { name: f }).first()).toBeVisible();
      await page.keyboard.press("Escape");
      const x = await download(page, "Excel (.xlsx)");
      expect(x.name).toMatch(/^MediaMind_[A-Za-z0-9-]+_[A-Za-z0-9-]+_\d{4}-\d{2}-\d{2}\.xlsx$/);
      const wb = XLSX.read(x.bytes);
      expect(wb.SheetNames[0]).toBe("Summary");
      expect(wb.SheetNames.length, "Summary and at least one table").toBeGreaterThan(1);
      expect(wb.Sheets.Summary.A1.v).toBe(title);
      const c = await download(page, "CSV (.csv)");
      expect([...c.bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      expect(c.bytes.toString("utf8").replace(/^﻿/, "").split("\r\n")[0]).toBe(title);
      expect(c.bytes.toString("utf8")).not.toContain("—");
    });
  }

  test("an empty page has no Download menu: ATL for a business with no ATL category", async ({ page, context, baseURL }) => {
    test.skip(!hasClientFiles, "client files not present");
    // Positive control: with All businesses the same page has data and the menu.
    await loaded(page, "/atl");
    const empty = await withE2eStore(async (store) => {
      const cat = await getCatalog(store);
      const withAtl = new Set(cat.atl.map((a) => a.businessSlug));
      const free = cat.businesses.find((b) => !withAtl.has(b.slug));
      if (free) return { slug: free.slug, name: free.name };
      await store.transaction((tx) => applyCatalogChanges(tx, [{ op: "addBusiness" as const, name: "Download Walk Empty" }]));
      const made = (await getCatalog(store)).businessOf("Download Walk Empty")!;
      return { slug: made.slug, name: made.name };
    });
    await context.addCookies([{ name: BUSINESS_COOKIE, value: empty.slug, url: baseURL! }]);
    await page.goto("/atl");
    await expect(page.locator("h1").first()).toBeVisible();
    // The page's own empty state for this business: proves the cookie took effect and the page has finished streaming.
    await expect(page.getByText(`No ATL data for ${empty.name} yet.`)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("download-menu")).toHaveCount(0);
    await context.clearCookies({ name: BUSINESS_COOKIE });
  });

  test("signed out: every page has the same menu, and Source Excel works", async () => {
    test.skip(!hasClientFiles, "client files not present");
    test.setTimeout(400_000);
    const page = await viewer.newPage();
    try {
      for (const p of WALK) {
        await loaded(page, p.url);
        const menu = await openMenu(page);
        await expect(menu.getByText("This page as shown", { exact: true }), p.id).toBeVisible();
        for (const f of p.files) await expect(menu.getByRole("menuitem", { name: f }).first(), p.id).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("menu")).toHaveCount(0);
      }
      await loaded(page, "/fy-spend");
      const s = await download(page, FY_FILE);
      expect(s.name).toBe(FY_FILE);
      expect(Buffer.compare(s.bytes, clientFile(FY_FILE))).toBe(0);
      await loaded(page, "/channel/electronic");
      const x = await download(page, "Excel (.xlsx)");
      expect(XLSX.read(x.bytes).SheetNames[0]).toBe("Summary");
    } finally {
      await page.close();
    }
  });

  // ---- PDF: one page per section, signed out. ----
  /** pdfkit 0.21 writes the info title as an indirect object: "/Title 14 0 R" and "14 0 obj (Home) endobj". */
  const pdfTitle = (b: Buffer) => {
    const t = b.toString("latin1");
    const ref = t.match(/\/Title (\d+) 0 R/);
    return ref ? t.match(new RegExp(`\\n${ref[1]} 0 obj\\n\\((.*)\\)\\nendobj`))?.[1] : undefined;
  };
  const PDF_PAGES = ["home", "atl", "digital-performance", "ooh", "calendar", "fy-spend", "channel-electronic", "billing-sheet", "billing-ooh"];
  test("PDF on one page per section, signed out: item after CSV, file name, %PDF- and the title", async () => {
    test.skip(!hasClientFiles, "client files not present");
    test.setTimeout(400_000);
    const page = await viewer.newPage();
    try {
      for (const id of PDF_PAGES) {
        const p = WALK.find((w) => w.id === id)!;
        await loaded(page, p.url);
        const title = await h1Of(page);
        const menu = await openMenu(page);
        const names = (await menu.getByRole("menuitem").allInnerTexts()).map((n) => n.trim());
        const csv = names.findIndex((n) => n.startsWith("CSV (.csv)"));
        expect(csv, `${id} has CSV`).toBeGreaterThanOrEqual(0);
        expect(names[csv + 1], `${id} PDF is right after CSV`).toMatch(/^PDF \(\.pdf\)/);
        await page.keyboard.press("Escape");
        const f = await download(page, "PDF (.pdf)");
        expect(f.name, id).toMatch(/^MediaMind_[A-Za-z0-9-]+_All_\d{4}-\d{2}-\d{2}\.pdf$/);
        expect(f.name, id).toContain(`MediaMind_${title.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "")}_`);
        expect(f.bytes.subarray(0, 5).toString("latin1"), id).toBe("%PDF-");
        expect(pdfTitle(f.bytes), `${id} info title is the page heading`).toBe(title);
      }
    } finally {
      await page.close();
    }
  });

  test("PDF with the Business filter on one business carries it in the file name", async ({ page, context, baseURL }) => {
    test.skip(!hasClientFiles, "client files not present");
    test.setTimeout(180_000);
    await loaded(page, "/atl");
    const own = await withE2eStore(async (store) => {
      const cat = await getCatalog(store);
      const a = cat.atl[0];
      return cat.businesses.find((b) => b.slug === a.businessSlug)!;
    });
    await context.addCookies([{ name: BUSINESS_COOKIE, value: own.slug, url: baseURL! }]);
    try {
      await loaded(page, "/atl");
      const f = await download(page, "PDF (.pdf)");
      const word = own.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
      expect(f.name).toMatch(new RegExp(`^MediaMind_[A-Za-z0-9-]+_${word}_\\d{4}-\\d{2}-\\d{2}\\.pdf$`));
      expect(f.name).not.toContain("_All_"); // positive control: unfiltered it says All
      expect(f.bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    } finally {
      await context.clearCookies({ name: BUSINESS_COOKIE });
    }
  });

  // ---- PowerPoint: one page per section, signed out. ----
  const pptxTitle = async (b: Buffer) => {
    const zip = await JSZip.loadAsync(b);
    const core = await zip.file("docProps/core.xml")!.async("string");
    return /<dc:title>([^<]*)<\/dc:title>/.exec(core)?.[1] ?? "";
  };
  const PPTX_PAGES = ["home", "atl", "digital-performance", "ooh", "calendar", "fy-spend", "channel-electronic", "billing-sheet", "billing-ooh"];
  test("PowerPoint on one page per section, signed out: item after PDF, file name, zip and the title", async () => {
    test.skip(!hasClientFiles, "client files not present");
    test.setTimeout(400_000);
    const page = await viewer.newPage();
    try {
      for (const id of PPTX_PAGES) {
        const p = WALK.find((w) => w.id === id)!;
        await loaded(page, p.url);
        const title = await h1Of(page);
        const menu = await openMenu(page);
        const names = (await menu.getByRole("menuitem").allInnerTexts()).map((n) => n.trim());
        const pdf = names.findIndex((n) => n.startsWith("PDF (.pdf)"));
        expect(pdf, `${id} has PDF`).toBeGreaterThanOrEqual(0);
        expect(names[pdf + 1], `${id} PowerPoint is right after PDF`).toMatch(/^PowerPoint \(\.pptx\)/);
        await page.keyboard.press("Escape");
        const f = await download(page, "PowerPoint (.pptx)");
        expect(f.name, id).toMatch(/^MediaMind_[A-Za-z0-9-]+_All_\d{4}-\d{2}-\d{2}\.pptx$/);
        expect(f.name, id).toContain(`MediaMind_${title.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "")}_`);
        expect(f.bytes.subarray(0, 2).toString("latin1"), id).toBe("PK");
        expect(await pptxTitle(f.bytes), `${id} core title is the page heading`).toBe(title);
      }
    } finally {
      await page.close();
    }
  });

  test("PowerPoint with the Business filter on one business carries it in the file name", async ({ page, context, baseURL }) => {
    test.skip(!hasClientFiles, "client files not present");
    test.setTimeout(180_000);
    await loaded(page, "/atl");
    const own = await withE2eStore(async (store) => {
      const cat = await getCatalog(store);
      const a = cat.atl[0];
      return cat.businesses.find((b) => b.slug === a.businessSlug)!;
    });
    await context.addCookies([{ name: BUSINESS_COOKIE, value: own.slug, url: baseURL! }]);
    try {
      await loaded(page, "/atl");
      const f = await download(page, "PowerPoint (.pptx)");
      const word = own.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
      expect(f.name).toMatch(new RegExp(`^MediaMind_[A-Za-z0-9-]+_${word}_\\d{4}-\\d{2}-\\d{2}\\.pptx$`));
      expect(f.name).not.toContain("_All_"); // positive control: unfiltered it says All
      expect(f.bytes.subarray(0, 2).toString("latin1")).toBe("PK");
    } finally {
      await context.clearCookies({ name: BUSINESS_COOKIE });
    }
  });

  for (const theme of ["light", "dark"] as const) {
    test(`Download menu at 375 px in ${theme}: four items inside the viewport`, async ({ page }) => {
      test.skip(!hasClientFiles, "client files not present");
      await page.setViewportSize({ width: 375, height: 800 });
      await page.addInitScript((t) => localStorage.setItem("aci-theme", t), theme);
      await loaded(page, "/");
      const menu = await openMenu(page);
      for (const n of ["Excel (.xlsx)", "CSV (.csv)", "PDF (.pdf)", "PowerPoint (.pptx)"]) await expect(menu.getByRole("menuitem", { name: n })).toBeVisible();
      const box = await stableBox(menu);
      expect(box.x, "left edge").toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, "right edge").toBeLessThanOrEqual(375);
      for (const n of ["Excel (.xlsx)", "CSV (.csv)", "PDF (.pdf)", "PowerPoint (.pptx)"]) {
        const b = (await menu.getByRole("menuitem", { name: n }).boundingBox())!;
        expect(b.x, n).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width, n).toBeLessThanOrEqual(375);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    });
  }

  for (const theme of ["light", "dark"] as const) {
    test(`all 14 pages at 375 px in ${theme}: menu on screen, no sideways scroll`, async ({ page }) => {
      test.skip(!hasClientFiles, "client files not present");
      test.setTimeout(400_000);
      await page.setViewportSize({ width: 375, height: 800 });
      await page.addInitScript((t) => localStorage.setItem("aci-theme", t), theme);
      for (const p of WALK) {
        await loaded(page, p.url);
        await expect(page.locator("html"), p.id).toHaveClass(theme === "dark" ? /(^|\s)dark(\s|$)/ : /^((?!\bdark\b).)*$/);
        const menu = await openMenu(page);
        await expect(menu.getByText("This page as shown", { exact: true })).toBeVisible();
        const box = await stableBox(menu);
        expect(box.x, `${p.id} left edge`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${p.id} right edge`).toBeLessThanOrEqual(375);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${p.id} no sideways scroll`).toBeLessThanOrEqual(375);
        await page.keyboard.press("Escape");
      }
    });
  }
});
