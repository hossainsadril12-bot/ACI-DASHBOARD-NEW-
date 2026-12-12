import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { clientFile, hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { readDigital } from "../src/lib/ingest/readers/digital";
import { formatMn } from "../src/lib/pages/fy-spend";
import { cardValueFits, chooseBusiness, escapeRegExp, fileOf, pickBusiness, publishBtn, ready, settled, uploadToCard, pickOption } from "./helpers";

// 2.2 Digital Media Performance and 2.4 Influencer Campaign Performance, end to end with his 3 Digital files.
// Expected numbers are plain sums over the reader's rows (his workbook cells), never the page builders.
// (e2e/digital.spec.ts is the older /digital module's spec.)
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

/** His files, with the business each belongs to. */
const FILES = [
  ["Toiletries_Business_Digital_Media_Data_FY_26-27.xlsx", "toiletries", "Toiletries"],
  ["Hygiene_Business.xlsx", "hygiene", "Hygiene"],
  ["Salt_Business.xlsx", "salt", "Salt"],
] as const;
/** BDT per USD on a fresh store (no spec before this one sets it). */
const RATE = 123;

const sumOf = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
const usd = (n: number, d: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const count = (n: number) => n.toLocaleString("en-US");
/** His short count ("950", "1.2K", "3.4M", "1.05B"), written out here so the test does not lean on the page's helper. */
const shortCount = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : `${Math.round(n)}`);

// Screenshots for the controller, only with DG_SHOTS=1, so normal runs write no files.
const SHOTS = process.env.DG_SHOTS === "1" ? (process.env.DG_SHOTS_DIR ?? path.join(os.tmpdir(), "dg-shots")) : null;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
};

/** His 3 files as the reader reads them. */
function hisFiles() {
  return FILES.map(([file, slug, name]) => {
    const wb = openWorkbook(new Uint8Array(clientFile(file)));
    return { file, name, data: readDigital(wb, { fileName: file, business: { slug, name }, now: new Date() }).data };
  });
}

test("his 3 Digital files on 2.2 and 2.4: spend, Meta filter and total, show all, influencer posts, business filter, phone width", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(240_000);
  const his = hisFiles();
  const ads = his.flatMap((f) => f.data.dig.map((o) => ({ ...o, biz: f.name })));
  const spendOf = (xs: { spend?: number }[]) => sumOf(xs.map((o) => o.spend ?? 0));
  const meta = ads.filter((o) => o.p === "Meta");
  const metaRows = sumOf(his.map((f) => f.data.raw.Meta.length));
  const salt = ads.filter((o) => o.biz === "Salt");
  // Positive controls: each narrower set is a real, smaller part of the whole.
  expect(meta.length).toBeGreaterThan(0);
  expect(salt.length).toBeGreaterThan(0);
  expect(spendOf(meta)).toBeLessThan(spendOf(ads));
  expect(spendOf(salt)).toBeLessThan(spendOf(ads));
  expect(metaRows, "more Meta rows than one page, so Show all has work to do").toBeGreaterThan(50);

  // 1. Upload each file on the Digital card (one file per business); pick its business when the dialog asks.
  for (const f of his) {
    const dialog = await uploadToCard(page, "digital", [fileOf(f.file)]);
    const row = dialog.getByTestId("preview-row");
    const ask = row.getByText("Needs a business");
    await expect(ready(row).or(ask).first()).toBeVisible({ timeout: 30_000 });
    if (await ask.isVisible()) {
      await settled(page);
      await pickBusiness(page, `Business for ${f.file}`, `New business name for ${f.file}`, f.name);
    }
    await expect(row.getByText(new RegExp(`^Digital, ${f.name}, `))).toBeVisible();
    await expect(ready(row)).toBeVisible({ timeout: 30_000 });
    await settled(page);
    await expect(publishBtn(page)).toBeEnabled();
    await publishBtn(page).click();
    await expect(page.getByText(new RegExp(`^Published 1 file: Digital, ${f.name}`))).toBeVisible({ timeout: 60_000 });
  }

  // 2. 2.2, every business and platform: the Spend card is the sum over his 3 files, on every ad.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/digital-performance");
  await chooseBusiness(page, "All businesses");
  const spendCard = page.getByTestId("dg-card-spend");
  // The subline names the 3 businesses in view (in the store's dataset order).
  const sub = page.getByText(/^(.+) business · Meta \(Facebook, Instagram\), YouTube and TikTok · spend in USD$/);
  await expect(sub).toBeVisible();
  const named = (await sub.textContent())!.replace(/ business · .*$/, "").split(/, | and /);
  expect(named.sort()).toEqual(his.map((f) => f.name).sort());
  await expect(spendCard).toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(usd(spendOf(ads), 0))}\\s*${count(ads.length)} ads / placements$`));
  // The Impressions card is the short count of the plain sum of his impressions over the 3 files.
  const imp = sumOf(ads.map((o) => o.imp ?? 0));
  expect(imp, "his files have impressions").toBeGreaterThan(0);
  await expect(page.getByTestId("dg-card-imp")).toHaveText(new RegExp(`^Impressions\\s*${escapeRegExp(shortCount(imp))}\\s*CPM `));
  for (const id of ["reach", "views", "clicks"]) await expect(page.getByTestId(`dg-card-${id}`)).toBeVisible();
  await expect(page.getByTestId("dg-chart-monthly")).toBeVisible();
  await expect(page.getByTestId("dg-bars")).toBeVisible();
  await shot(page, "desktop-dg-all");

  // 3. Platform Meta, chosen in the form: the Spend card narrows to the Meta sum, and the Meta table's Total spend is it.
  const form = page.locator('form[action="/digital-performance"]');
  await pickOption(page, "Platform", /^Meta$/);
  await form.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page).toHaveURL(/[?&]platform=Meta(&|#|$)/);
  await expect(spendCard).toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(usd(spendOf(meta), 0))}\\s*${count(meta.length)} ads / placements$`));
  const table = page.getByTestId("dg-table");
  await expect(table).toHaveAttribute("data-platform", "Meta");
  await expect(page.getByTestId("dg-total-row").locator("td:not([data-slot=phone-more])").last()).toHaveText(usd(spendOf(meta), 2));
  await expect(page.getByTestId("dg-row")).toHaveCount(50);
  await shot(page, "desktop-dg-meta");

  // 4. Show all: every Meta row of his 3 files.
  const showAll = page.getByTestId("dg-show-all");
  await expect(showAll).toHaveText(`Show all ${count(metaRows)} rows`);
  await showAll.click();
  await expect(page).toHaveURL(/[?&]all=1(&|#|$)/);
  await expect(page.getByTestId("dg-row")).toHaveCount(metaRows);
  await expect(showAll).toHaveText("Show first 50");

  // 5. 2.4: every row whose Content Type mentions "influenc", sorted by spend; the Spend card is their USD sum at the rate.
  const inf = ads.filter((o) => /influenc/i.test(o.content ?? ""));
  expect(inf.length).toBeGreaterThan(0);
  const infMn = (usdSpend: number) => formatMn((usdSpend * RATE) / 1e6);
  await page.goto("/influencer");
  await expect(page.getByText(`(at BDT ${RATE} per USD)`, { exact: false })).toBeVisible();
  await expect(page.getByTestId("inf-card-spend")).toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(infMn(spendOf(inf)))}\\s*${count(inf.length)} influencer posts boosted$`));
  for (const id of ["views", "imp", "eng", "clicks"]) await expect(page.getByTestId(`inf-card-${id}`)).toBeVisible();
  await expect(page.getByTestId("inf-chart-monthly")).toBeVisible();
  await expect(page.getByTestId("inf-bars")).toBeVisible();
  const infRows = page.getByTestId("inf-table").getByTestId("inf-row");
  await expect(infRows).toHaveCount(inf.length);
  const sorted = inf.map((o) => o.spend ?? 0).sort((a, b) => b - a).map((s) => infMn(s).replace(/ BDT Mn$/, ""));
  expect(await infRows.locator("td:nth-child(5)").allTextContents()).toEqual(sorted);
  // Five cards to a row at 1280: Spend's figure and "BDT Mn" on one line inside the card. (The size for a longer figure
  // is picked when the page is drawn, so a swapped-in figure would not show it; stat-card.test.tsx covers the rule, and
  // 5.1 checks a real 4-figure value.)
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await cardValueFits(page.getByTestId("inf-card-spend"), "inf-card-spend at 1280", { oneLine: true });
  await shot(page, "desktop-inf");

  // 6.The Business filter on Salt: 2.2 shows only Salt (positive control: all 3 businesses above).
  await page.goto("/digital-performance");
  try {
    await chooseBusiness(page, "Salt");
    await expect(page.getByText("Salt business · Meta (Facebook, Instagram), YouTube and TikTok · spend in USD", { exact: true })).toBeVisible();
    await expect(spendCard).toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(usd(spendOf(salt), 0))}\\s*${count(salt.length)} ads / placements$`));
    await expect(page.getByTestId("dg-bars")).toContainText("Spend by brand");
    await shot(page, "desktop-dg-salt");
  } finally {
    await chooseBusiness(page, "All businesses");
  }
  await expect(spendCard).toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(usd(spendOf(ads), 0))}\\s*${count(ads.length)} ads / placements$`));

  // 7. Phone width: neither page scrolls sideways.
  await page.setViewportSize({ width: 375, height: 812 });
  for (const [url, id, name] of [["/digital-performance", "dg-table", "phone-dg"], ["/influencer", "inf-table", "phone-inf"]] as const) {
    await page.goto(url);
    await expect(page.getByTestId(id)).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => document.documentElement.scrollWidth), url).toBeLessThanOrEqual(375);
    await shot(page, name);
  }
  // 2.4 Spend fits its card on a phone, figure and "BDT Mn" on one line.
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await cardValueFits(page.getByTestId("inf-card-spend"), "inf-card-spend at 375", { oneLine: true });
});
