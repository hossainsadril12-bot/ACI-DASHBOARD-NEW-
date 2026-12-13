import os from "node:os";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { hasClientFiles, clientFile } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { readChannel } from "../src/lib/ingest/readers/channel";
import { formatMn } from "../src/lib/pages/fy-spend";
import { fileOf, publishBtn, uploadToCard } from "./helpers";

// 4.1 to 4.3 Channel Wise Spend, end to end with his real Channel Cost file. Expected numbers are plain sums over the
// reader's rows (his workbook cells), never the page's builder.
test.describe.configure({ mode: "serial" });

const FILE = "Channel_Cost_26-27_Nov26_Updated_V5_11.11.26.xlsx";
const MONTHS = ["Jul'26", "Aug'26", "Sep'26", "Oct'26", "Nov'26", "Dec'26", "Jan'27", "Feb'27", "Mar'27", "Apr'27", "May'27", "Jun'27"];
const PAGES = [["elec", "/channel/electronic"], ["dig", "/channel/digital"], ["press", "/channel/press-radio"]] as const;
const sumOf = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
const whole = (n: number) => Math.round(n).toLocaleString("en-US");

// Screenshots for the controller, only with CH_SHOTS=1, so normal runs write no files.
const SHOTS = process.env.CH_SHOTS === "1" ? (process.env.CH_SHOTS_DIR ?? path.join(os.tmpdir(), "ch-shots")) : null;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
};

test("his real channel file on 4.1 to 4.3: cards, totals, blank months, rows filter, phone width", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(240_000);
  const data = readChannel(openWorkbook(new Uint8Array(clientFile(FILE)))).data;
  // Months reported across the whole file: the last month with any spend on any sheet (his sheets share the columns).
  const reportedOf = (key: "elec" | "dig" | "press") => {
    const rows = data[key].rows;
    let k = 0;
    for (let i = 0; i < 12; i++) if (rows.some((r) => r.m[i] !== 0)) k = i + 1;
    return k;
  };

  // 1. Upload through the channel card (the same file may already be in use: that only adds a warning).
  const dialog = await uploadToCard(page, "channel", [fileOf(FILE)]);
  await expect(dialog.getByTestId("preview-row").getByText("Ready", { exact: true })).toBeVisible();
  await publishBtn(page).click();
  await expect(page.getByText(/^Published 1 file/)).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 900 });
  for (const [key, url] of PAGES) {
    const rows = data[key].rows;
    const reported = reportedOf(key);
    expect(reported, key).toBeGreaterThan(0);
    expect(reported, key).toBeLessThan(12);
    const monthSums = MONTHS.map((_, i) => sumOf(rows.map((r) => r.m[i])));
    const fytd = sumOf(monthSums.slice(0, reported));
    await page.goto(url);
    await expect(page.getByTestId("ch-table")).toBeVisible();

    // 2. FY spend to date, and the last month card names the last reported month.
    await expect(page.getByTestId("ch-card-fytd")).toContainText("FY spend to date");
    await expect(page.getByTestId("ch-card-fytd")).toContainText(formatMn(fytd / 1e6));
    await expect(page.getByTestId("ch-card-last")).toContainText(`${MONTHS[reported - 1]} spend`);
    await expect(page.getByTestId("ch-card-last")).toContainText(formatMn(monthSums[reported - 1] / 1e6));

    // 3. Totals row: Total cell is the whole BDT sum; months after the last reported one are blank.
    const total = page.getByTestId("ch-total-row").locator("td:not([data-slot=phone-more])");
    await expect(total).toHaveCount(2 + 12 + 3);
    await expect(total.nth(2 + 12)).toHaveText(whole(fytd));
    for (let i = 0; i < 12; i++) {
      await expect(total.nth(2 + i), `${key} ${MONTHS[i]}`).toHaveText(i < reported ? whole(monthSums[i]) : "");
    }
    const first = page.getByTestId("ch-row").first().locator("td");
    for (let i = reported; i < 12; i++) await expect(first.nth(2 + i)).toHaveText("");
    await expect(first.nth(2 + reported - 1)).not.toHaveText("");

    // 3b. "With spend" counts the rows with any non-zero month; the top card names the row with the biggest month sum.
    const withSpendN = rows.filter((r) => r.m.some((x) => x !== 0)).length;
    await expect(page.getByTestId("ch-card-count")).toHaveText(new RegExp(`with spend\\s*${withSpendN}\\s*of ${rows.length} listed`));
    const top = rows.reduce((best, r) => (sumOf(r.m) > sumOf(best.m) ? r : best), rows[0]);
    await expect(page.getByTestId("ch-card-top").locator("[title]").first()).toHaveAttribute("title", top.n);
    await shot(page, `desktop-${key}`);
  }

  // 4. 4.1 only: "With spend" hides rows whose months are all zero.
  const elec = data.elec.rows;
  const withSpend = elec.filter((r) => r.m.some((x) => x !== 0)).length;
  expect(withSpend).toBeGreaterThan(0);
  await page.goto("/channel/electronic");
  await expect(page.getByTestId("ch-row")).toHaveCount(elec.length);
  await page.getByRole("navigation", { name: "Rows shown" }).getByRole("link", { name: /^With spend/ }).click();
  await expect(page).toHaveURL(/rows=spend/);
  await expect(page.getByTestId("ch-row")).toHaveCount(withSpend);
  const names = await page.getByTestId("ch-row").locator("td:nth-child(2)").allTextContents();
  expect(names).toEqual(elec.filter((r) => r.m.some((x) => x !== 0)).map((r) => r.n));
  // The grand total does not change when only zero rows are hidden.
  await expect(page.getByTestId("ch-total-row").locator("td").nth(2 + 12)).toHaveText(whole(sumOf(elec.map((r) => sumOf(r.m.slice(0, reportedOf("elec")))))));

  // 5. Phone width: the page does not scroll sideways.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/channel/electronic");
  await expect(page.getByTestId("ch-table")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await shot(page, "phone-elec");
});
