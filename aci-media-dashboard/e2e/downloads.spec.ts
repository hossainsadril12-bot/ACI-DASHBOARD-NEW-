import fs from "node:fs";
import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import * as XLSX from "xlsx";
import { clientFile, hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { seedDigitalIfMissing } from "./digital-seed";
import { OOH_MASTER, seedOohSites } from "./ooh-seed";
import { ready, readability, sitesRows, withE2eStore } from "./ooh-helpers";
import { readCalendar } from "../src/lib/ingest/readers/calendar";
import { readChannel } from "../src/lib/ingest/readers/channel";
import { openWorkbook } from "../src/lib/ingest/workbook";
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
    // Every piece of text in the menu is readable.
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
  const first = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets["OOH snapshot"])[0];
  expect(first.Figure).toBe("Sites");
  expect(first.Count).toBe(sites);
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
async function seedPublished(datasetKey: "channel" | "calendar", file: string) {
  await withE2eStore(async (store) => {
    const bytes = clientFile(file);
    const read = (datasetKey === "channel" ? readChannel : readCalendar)(openWorkbook(new Uint8Array(bytes)));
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
    const box = (await menu.boundingBox())!;
    expect(box.x, "left edge on screen").toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, "right edge on screen").toBeLessThanOrEqual(375);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "no sideways page scroll").toBe(true);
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
