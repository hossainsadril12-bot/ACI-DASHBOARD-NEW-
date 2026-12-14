import os from "node:os";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { clientFiles, hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { atlBrands, readAtl, readAtlTitle } from "../src/lib/ingest/readers/atl";
import { suggestAtlCategory, suggestOwnBrands } from "../src/lib/ingest/suggestions";
import { normName } from "../src/lib/names-normal";
import { formatMn } from "../src/lib/pages/fy-spend";
import { getCatalog } from "../src/store/catalog";
import { chooseBusiness, publishToAtl, XLSX_TYPE, listOptions, pickOption, escapeRegExp, pickValue } from "./helpers";
import { withE2eStore } from "./ooh-helpers";

// 2.1 ATL Media Performance, end to end with his 13 TV category files. Expected numbers are plain sums over the
// reader's rows (his workbook cells), never the page's builder.
test.describe.configure({ mode: "serial" });
// A stuck step fails where it is instead of using up the whole test's time.
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

/** The business for his files that suggest none (his "Others"): the admin's pick in the category decision. */
const OTHERS = "Others";
const sumOf = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
const whole = (n: number) => Math.round(n).toLocaleString("en-US");
const mn = (bdt: number) => formatMn(bdt / 1e6).replace(/ BDT Mn$/, "");

// Screenshots for the controller, only with ATL_SHOTS=1, so normal runs write no files.
const SHOTS = process.env.ATL_SHOTS === "1" ? (process.env.ATL_SHOTS_DIR ?? path.join(os.tmpdir(), "atl-shots")) : null;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
};

/** His 13 files as the reader reads them, with the category decision the dialog suggests (his title, business, our brands). */
function hisFiles() {
  return clientFiles().filter((f) => f.rel.startsWith("atl/")).map((f) => {
    const name = f.rel.slice("atl/".length);
    const wb = openWorkbook(new Uint8Array(f.bytes));
    const title = readAtlTitle(wb);
    const brands = atlBrands(wb);
    const ruled = suggestOwnBrands(title, brands);
    const own = ruled.length ? ruled : brands.filter((b) => normName(b) === normName(title));
    const business = suggestAtlCategory(title)?.business ?? OTHERS;
    const data = readAtl(wb, { fileName: name, atlCategory: { slug: "x", name: title, business, ownBrands: own } }).data;
    return { name, bytes: f.bytes, title, business, own: new Set(own.map(normName)), data, fileNo: Number(name.match(/^\s*(\d+)/)![1]) };
  });
}

test("his 13 TV files on 2.1: overview order, Savlon Soap's cells, row to detail, set total, focus, business filter, phone width", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(240_000);
  const his = hisFiles();
  expect(his).toHaveLength(13);

  // 1. Upload all 13 on the ATL card; first setup for the new categories (suggested business and our brands, Others
  //    where none), then Publish 13. Categories another spec set up already (atl-upload.spec's three) stay as they are.
  await publishToAtl(page, his.map((f) => ({ name: f.name, mimeType: XLSX_TYPE, buffer: f.bytes })), OTHERS, /^Published 13 files/);
  // Only the three categories atl-upload.spec sets up itself (files 10 Mustard Oil, 7 Freedom, 8 Diaper) may sit under a
  // different business than suggested: read those from the list. The other 10 keep the suggested business.
  const catalog = await withE2eStore(getCatalog);
  for (const f of his.filter((x) => [7, 8, 10].includes(x.fileNo))) {
    f.business = catalog.businesses.find((b) => b.slug === catalog.atlOf(f.title)?.businessSlug)?.name ?? f.business;
  }
  // The decided order: by business (the business list's order, A to Z), then the file's leading number.
  const order = [...his].sort((a, b) => a.business.localeCompare(b.business) || a.fileNo - b.fileNo).map((f) => f.title);

  // 2. The overview, every business: his 13 categories in the decided order. Rows are matched to categories through
  //    the detail's Category select (slug to name). Other specs' categories (Lux Soap) may be listed too.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/atl");
  await chooseBusiness(page, "All businesses");
  let soapSlug = "";
  try {
    await expect(page.getByTestId("atl-overview")).toBeVisible();
    const names = new Map(await listOptions(page, /^Category$/));
    const shown = async () => (await page.getByTestId("atl-overview-row").evaluateAll((rs) => rs.map((r) => r.getAttribute("data-slug")!))).map((s) => names.get(s) ?? s);
    const titles = new Set(order);
    expect((await shown()).filter((n) => titles.has(n))).toEqual(order);
    const slugOf = new Map([...names].map(([slug, name]) => [name, slug]));

    // 3. Savlon Soap in the latest month: our GRP and spend equal the sums of his cells for our rows.
    const soap = his.find((f) => f.fileNo === 1)!;
    const latest = Object.keys(soap.data.months).sort().pop()!;
    await expect(page.getByTestId("atl-overview").locator('input[name="month"]')).toHaveValue(latest);
    const rows = soap.data.months[latest];
    const ours = rows.filter((r) => soap.own.has(normName(r.b)));
    expect(ours.length, "Savlon Soap on air in its latest month").toBeGreaterThan(0);
    soapSlug = slugOf.get(soap.title)!;
    const row = page.locator(`[data-testid="atl-overview-row"][data-slug="${soapSlug}"]`);
    await expect(row.locator("td").nth(2), "GRP").toHaveText(whole(sumOf(ours.map((r) => r.grp))));
    await expect(row.locator("td").nth(3), "spend").toHaveText(mn(sumOf(ours.map((r) => r.sp))));
    await expect(row.locator("td:not([data-slot=phone-more])").last(), "category spend").toHaveText(mn(sumOf(rows.map((r) => r.sp))));

    // 4. A click anywhere on the row (here its SOV cell, not the name) opens the detail. No link is under the
    //    pointer there: the row's own click handler opens it. The mouse clicks the cell's middle as a person would.
    const cell = row.locator("td").nth(4);
    await cell.scrollIntoViewIfNeeded();
    const box = (await cell.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    expect(await page.evaluate(([px, py]) => {
      const el = document.elementFromPoint(px, py);
      return { inRow: !!el?.closest('[data-testid="atl-overview-row"]'), onLink: !!el?.closest("a") };
    }, [x, y])).toEqual({ inRow: true, onLink: false });
    await page.mouse.click(x, y);
    await expect(page).toHaveURL(new RegExp(`[?&]cat=${soapSlug}(&|#|$)`));
    const detail = page.getByTestId("atl-detail");
    await expect(detail.getByText(`${soap.title} · TV competitive monitoring`, { exact: true })).toBeVisible();
    await expect(row).toHaveAttribute("data-selected", "true");
    await expect(page.getByTestId("atl-card-grp")).toContainText(whole(sumOf(ours.map((r) => r.grp))));
    await expect(page.getByTestId("atl-card-spend")).toContainText(mn(sumOf(ours.map((r) => r.sp))));

    // 5. The competitive set: one row per brand on air, and its total spend is the sum of his spend cells that month.
    await expect(page.getByTestId("atl-set-row")).toHaveCount(rows.length);
    await expect(page.getByTestId("atl-set-total").locator("td").nth(3)).toHaveText(mn(sumOf(rows.map((r) => r.sp))));
    await expect(page.getByTestId("atl-grp-chart")).toBeVisible();
    await expect(page.getByTestId("atl-sov-chart")).toBeVisible();
    await expect(page.getByTestId("atl-ranking")).toBeVisible();
    // Each chart has a full-width row: at 1280px every shown month fits without scrolling (up to 16).
    const fits = (name: string) => page.getByRole("region", { name, exact: true }).evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(await fits("GRP by month"), "GRP columns fit at 1280px").toBe(true);
    expect(await fits("Share of voice by month"), "SOV plot fits at 1280px").toBe(true);
    await shot(page, "desktop-1280");

    // 6. Focus on the biggest competitor by GRP that month: the GRP card shows its row.
    const rival = rows.filter((r) => !soap.own.has(normName(r.b))).reduce((a, r) => (r.grp > a.grp ? r : a));
    await pickOption(page, "Focus brand", new RegExp(`^${escapeRegExp(rival.b)}$`));
    await detail.getByRole("button", { name: "Show detail", exact: true }).click();
    await expect(page).toHaveURL(/[?&]focus=/);
    await expect(page.getByTestId("atl-grp-chart")).toContainText(`${rival.b} · GRP by month`);
    await expect(page.getByTestId("atl-card-grp")).toContainText(whole(rival.grp));
    await expect(page.getByTestId("atl-card-spend")).toContainText(mn(rival.sp));

    // 7. An earlier month in the overview form: Savlon Soap's row shows that month's GRP and spend, plain sums of his rows.
    const prev = Object.keys(soap.data.months).sort()
      .filter((m) => m < latest && soap.data.months[m].some((r) => soap.own.has(normName(r.b)) && (r.grp > 0 || r.sp > 0))).pop()!;
    expect(prev, "an earlier month with Savlon Soap on air").toBeTruthy();
    const prevOurs = soap.data.months[prev].filter((r) => soap.own.has(normName(r.b)));
    const overview = page.getByTestId("atl-overview");
    await pickValue(page, "Overview month", prev);
    await overview.getByRole("button", { name: "Show month", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`[?&]month=${prev}(&|#|$)`));
    await expect(row.locator("td").nth(2), `GRP ${prev}`).toHaveText(whole(sumOf(prevOurs.map((r) => r.grp))));
    await expect(row.locator("td").nth(3), `spend ${prev}`).toHaveText(mn(sumOf(prevOurs.map((r) => r.sp))));

    // 8. The same earlier month in the detail form (cmonth), back on our brand: the GRP card shows that month's sum.
    await pickOption(page, "Focus brand", /\(ours\)$/); // "<category> (ours)"
    await pickValue(page, "Detail month", prev);
    await detail.getByRole("button", { name: "Show detail", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`[?&]cmonth=${prev}(&|#|$)`));
    await expect(page.getByTestId("atl-card-grp")).toHaveText(new RegExp(`^GRP${whole(sumOf(prevOurs.map((r) => r.grp)))}NGRP`));
    await expect(page.getByTestId("atl-grp-chart")).toContainText(`${soap.title} · GRP by month`);

    // 9. The Business filter narrows the overview to that business's categories (positive control: all of his before).
    const hygiene = his.filter((f) => f.business === "Hygiene").sort((a, b) => a.fileNo - b.fileNo).map((f) => f.title);
    expect(hygiene.length).toBeGreaterThan(0);
    await chooseBusiness(page, "Hygiene");
    await expect.poll(async () => (await shown()).filter((n) => titles.has(n))).toEqual(hygiene);
    expect((await shown()).every((n) => !titles.has(n) || hygiene.includes(n))).toBe(true);
  } finally {
    await chooseBusiness(page, "All businesses");
  }
  await expect.poll(async () => page.getByTestId("atl-overview-row").count()).toBeGreaterThanOrEqual(13);

  // 10. Phone width, on Savlon Soap's detail: the page does not scroll sideways; tables and charts scroll inside their cards.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/atl?cat=${soapSlug}`);
  await expect(page.getByTestId("atl-detail")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  // The GRP chart scrolls inside its card and opens on the newest month.
  await page.getByRole("region", { name: "GRP by month", exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByTestId("atl-grp-column").last(), "a phone opens the GRP chart on the newest month").toBeInViewport();
  await shot(page, "phone-375");
});
