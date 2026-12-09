import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect, type Browser, type Locator, type Page } from "@playwright/test";
import { clientFile, hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { readDigital } from "../src/lib/ingest/readers/digital";
import { readFy } from "../src/lib/ingest/readers/fy";
import { addAtlCategory, addBusinessesAsNew, cardValueFits, chooseBusiness, escapeRegExp, fileOf, pickBusiness, publishBtn, ready, settled, uploadToCard, listOptions } from "./helpers";

// 1 Home, 7.2 Data Sources and USD rate and 7.3 My Access, end to end with his FY file, his first ATL file and his
// Toiletries Digital file. Expected numbers are his workbook cells or plain sums over the readers' rows, worked out here,
// never by the page builders. Other specs share the store, so the business filter and the USD rate are put back.
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const FY = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
/** His file 1: first in the 2.1 order of its business. */
const ATL = "atl/1._2026_Dash_Board_-_Savlon_Soap_-_Oct26.xlsx";
const DIGITAL = "Toiletries_Business_Digital_Media_Data_FY_26-27.xlsx";
const TOILETRIES = "Toiletries";
/** The business for an ATL file that suggests none (his "Others"), as e2e/atl.spec.ts picks it. */
const OTHERS = "Others";
const NEW_RATE = 110;

const sumOf = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
/** BDT Mn with 2 decimals and en-US grouping, written out here so the test does not lean on the page's helper. */
const mnFigure = (n: number) => { const t = n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return /^-[0.,]+$/.test(t) ? t.slice(1) : t; };
const mn = (n: number) => `${mnFigure(n)} BDT Mn`;
/** A figure as the page prints it ("1,234.56") back to a number. */
const parseFigure = (t: string) => Number(t.replace(/[^0-9.-]/g, ""));

// Screenshots for the controller, only with HS_SHOTS=1, so normal runs write no files.
const SHOTS = process.env.HS_SHOTS === "1" ? (process.env.HS_SHOTS_DIR ?? path.join(os.tmpdir(), "hs-shots")) : null;
/** The page is drawn: its title is shown and the web fonts are in, so widths and screenshots are final. */
const drawn = async (page: Page) => {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
};
/** A screenshot of the page's real content: `ready` are test ids in the streamed body (the loading skeleton has the same
 *  h1), and the top bar's corner (Sign out, or Login for a viewer) is in, so the shot never catches a fallback. */
const shot = async (page: Page, name: string, ready: string[]) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const id of ready) await expect(page.getByTestId(id), `${name}: ${id}`).toBeVisible();
  await expect(page.getByRole("status", { name: /^Loading/ }), `${name}: no loading fallback`).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign out" }).or(page.getByRole("link", { name: "Login", exact: true })).first()).toBeVisible();
  await drawn(page);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
};
/** The page does not scroll sideways at 375px. `ready`: a test id in the streamed body, so the body is in place (the
 *  loading fallback has the same h1 while the body is still in Next's hidden holder, where it measures 0 wide). */
const noSideScroll = async (page: Page, what: string, ready: string) => {
  await expect(page.getByTestId(ready)).toBeVisible();
  await drawn(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth), what).toBeLessThanOrEqual(375);
};

/** A snapshot figure (home-figure: dt, then the value dd): its number and unit on one line, inside its column. */
const figureOnOneLine = async (figure: Locator, what: string) => {
  const r = await figure.evaluate((el) => {
    const dd = el.querySelector(":scope > dd")!;
    const range = document.createRange();
    range.selectNodeContents(dd.firstChild!);
    const f = range.getBoundingClientRect();
    const u = dd.querySelector("span")!.getBoundingClientRect();
    return { fTop: f.top, fBottom: f.bottom, uTop: u.top, uBottom: u.bottom, right: Math.max(f.right, u.right), colRight: el.getBoundingClientRect().right };
  });
  expect(r.uTop, `${what}: the unit on the number's line`).toBeGreaterThanOrEqual(r.fTop - 1);
  expect(r.uBottom, `${what}: the unit on the number's line`).toBeLessThanOrEqual(r.fBottom + 1);
  expect(r.right, `${what}: inside its column`).toBeLessThanOrEqual(r.colRight + 0.5);
};

/** His FY file: the Final Report sheet's Grand Total cells and the reader's rows. */
function hisFy() {
  const wb = openWorkbook(new Uint8Array(clientFile(FY)));
  const rows = readFy(wb).data;
  const sheet = wb.sheet(wb.sheets.findIndex((s) => /final report/i.test(s.name) && s.visible))!;
  let gt = 0;
  for (let r = 1; r <= sheet.maxRow && !gt; r++) if (/^grand total$/i.test(String(sheet.v(r, 1) ?? "").trim())) gt = r;
  expect(gt, "his Grand Total row").toBeGreaterThan(0);
  const cell = (c: number) => { const x = sheet.v(gt, c); return typeof x === "number" ? x : 0; };
  let reported = 0;
  for (let i = 0; i < 12; i++) if (cell(3 + i) !== 0) reported = i + 1;
  const fytdOf = (m: string) => sumOf(rows.filter((r) => r.med === m).map((r) => sumOf(r.m.slice(0, reported).map((x) => x ?? 0))));
  return { fytd: cell(15), lastMonth: cell(2 + reported), reported, py: sumOf(rows.map((r) => r.py ?? 0)), tv: fytdOf("TV") };
}

/** The influencer posts of his Toiletries Digital file, as 2.4 picks them: Content Type mentions "influenc". */
function hisInfluencerUsd() {
  const wb = openWorkbook(new Uint8Array(clientFile(DIGITAL)));
  const dig = readDigital(wb, { fileName: DIGITAL, business: { slug: "toiletries", name: TOILETRIES }, now: new Date() }).data.dig;
  const inf = dig.filter((o) => /influenc/i.test(o.content ?? ""));
  return { count: inf.length, usd: sumOf(inf.map((o) => o.spend ?? 0)) };
}

/** Home's Digital snapshot for Toiletries from the reader's rows: the latest month's USD spend, and that month as
 *  "Oct'26", written out here. */
function hisLatestDigitalMonth() {
  const wb = openWorkbook(new Uint8Array(clientFile(DIGITAL)));
  const dig = readDigital(wb, { fileName: DIGITAL, business: { slug: "toiletries", name: TOILETRIES }, now: new Date() }).data.dig;
  const month = dig.map((o) => o.m).filter((m): m is string => !!m).sort().at(-1)!;
  const [y, mo] = month.split("-");
  const label = `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(mo) - 1]}'${y.slice(2)}`;
  return { label, usd: sumOf(dig.filter((o) => o.m === month).map((o) => o.spend ?? 0)) };
}

/** Saves a rate on 7.2 and waits for the line under the field. A click (or Enter) before hydration is lost, so it retries. */
const saveRate = async (page: Page, rate: string, expected: string, how: "click" | "enter" = "click") => {
  const form = page.getByTestId("ds-rate-form");
  await expect(async () => {
    await form.getByLabel("BDT per 1 USD").fill(rate);
    if (how === "enter") await form.getByLabel("BDT per 1 USD").press("Enter");
    else await form.getByRole("button", { name: "Save rate" }).click();
    await expect(form.getByText(expected)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
};

/** A 7.2 row's text takes the row's free width: the lines under the name run from the name's left edge to the row's
 *  right edge, and the tag and link sit inside the row (at the right on a wide row). */
const rowUsesWidth = async (page: Page, key: string, what: string, pinnedRight: boolean) => {
  // Visible: the streamed body is out of Next's hidden holder, where every box measures 0.
  await expect(page.getByTestId(`ds-row-${key}`)).toBeVisible();
  const r = await page.getByTestId(`ds-row-${key}`).evaluate((li) => {
    const box = (el: Element | null) => el!.getBoundingClientRect();
    const row = box(li), name = box(li.querySelector('[data-part="name"]')), detail = box(li.querySelector('[data-part="detail"]'));
    const actions = box(li.querySelector('[data-part="actions"]'));
    return { rowRight: row.right, nameLeft: name.left, detailLeft: detail.left, detailRight: detail.right, actionsRight: actions.right, actionsLeft: actions.left, rowLeft: row.left };
  });
  expect(r.rowRight - r.rowLeft, `${what}: the row is drawn`).toBeGreaterThan(250);
  expect(r.detailLeft, `${what}: the lines start under the name`).toBeCloseTo(r.nameLeft, 0);
  expect(r.detailRight, `${what}: the lines run to the row's right edge`).toBeGreaterThanOrEqual(r.rowRight - 1);
  expect(r.actionsRight, `${what}: tag and link inside the row`).toBeLessThanOrEqual(r.rowRight + 0.5);
  expect(r.actionsLeft, `${what}: tag and link inside the row`).toBeGreaterThanOrEqual(r.rowLeft - 0.5);
  if (pinnedRight) expect(r.actionsRight, `${what}: tag and link at the right`).toBeGreaterThanOrEqual(r.rowRight - 1);
};

test("his files on Home: cards match 3.2 and his cells, the ATL snapshot names 2.1's first category, phone width", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(300_000);
  const his = hisFy();
  expect(his.reported).toBeGreaterThan(0);
  expect(his.reported).toBeLessThan(12);

  // 1. Upload his FY file, his first ATL file and his Toiletries Digital file.
  let dialog = await uploadToCard(page, "fy", [fileOf(FY)]);
  await addBusinessesAsNew(page, dialog.getByTestId("preview-row"));
  await publishBtn(page).click();
  await expect(page.getByText(/^Published 1 file: FY spend/)).toBeVisible({ timeout: 60_000 });

  dialog = await uploadToCard(page, "atl", [fileOf(ATL)]);
  await addAtlCategory(page, dialog.getByTestId("preview-row"), OTHERS);
  await expect(publishBtn(page)).toBeEnabled();
  await publishBtn(page).click();
  await expect(page.getByText(/^Published 1 file/)).toBeVisible({ timeout: 60_000 });

  dialog = await uploadToCard(page, "digital", [fileOf(DIGITAL)]);
  const row = dialog.getByTestId("preview-row");
  const ask = row.getByText("Needs a business");
  await expect(ready(row).or(ask).first()).toBeVisible({ timeout: 30_000 });
  if (await ask.isVisible()) {
    await settled(page);
    await pickBusiness(page, `Business for ${DIGITAL}`, `New business name for ${DIGITAL}`, TOILETRIES);
  }
  await expect(ready(row)).toBeVisible({ timeout: 30_000 });
  await settled(page);
  await publishBtn(page).click();
  await expect(page.getByText(new RegExp(`^Published 1 file: Digital, ${TOILETRIES}`))).toBeVisible({ timeout: 60_000 });

  await page.setViewportSize({ width: 1280, height: 900 });
  try {
    // 2. 3.2 under All businesses: its Grand total row and its TV card.
    await page.goto("/fy-spend");
    await chooseBusiness(page, "All businesses");
    const grand = page.getByTestId("fy-grand-total").locator("td");
    await expect(grand.nth(13)).toHaveText(mnFigure(his.fytd));
    const fyTotal = (await grand.nth(13).textContent())!.trim();
    const fyMonth = (await grand.nth(his.reported).textContent())!.trim();
    const fyLast = (await grand.nth(14).textContent())!.trim();
    const fyCard = async (m: string) => (await page.getByTestId(`fy-card-${m}`).textContent())!.match(/([\d,]+\.\d{2}) BDT Mn/)![1];
    const fyTv = await fyCard("TV");
    // 3.2's Digital, Print and OOH cards as shares of its Grand total, and its last reported month's heading.
    const fyShares: string[] = [];
    for (const m of ["Digital", "Print", "OOH"]) fyShares.push(`${m} ${Math.round((parseFigure(await fyCard(m)) / parseFigure(fyTotal)) * 100)}%`);
    const fyMonthLabel = (await page.getByTestId("fy-table").locator("thead th").nth(his.reported).textContent())!.trim();
    expect(fyMonthLabel, "3.2's last reported month heading").toMatch(/^\w{3}'\d{2}$/);

    // 3. Home: the cards equal 3.2's Grand total and cards, and his cells.
    await page.goto("/");
    const cardOf = (id: string) => page.getByTestId(`home-card-${id}`);
    await expect(cardOf("spend")).toContainText(`Spend to date${fyTotal} BDT Mn`);
    await expect(cardOf("spend")).toContainText(mn(his.fytd));
    await expect(cardOf("spend")).toContainText(`${his.reported} of 12 months of FY 2026-27`);
    await expect(cardOf("month")).toContainText(new RegExp(`^\\w{3}'\\d{2} spend${escapeRegExp(fyMonth)} BDT Mn`));
    await expect(cardOf("month").locator("p").first(), "the month card names 3.2's last reported month").toHaveText(`${fyMonthLabel} spend`);
    await expect(cardOf("month")).toContainText(mn(his.lastMonth));
    await expect(cardOf("lastfy")).toContainText(`FY 2025-26 full year${fyLast} BDT Mn`);
    await expect(cardOf("lastfy")).toContainText(mn(his.py));
    const tvShare = Math.round((parseFigure(fyTv) / parseFigure(fyTotal)) * 100);
    expect(tvShare, "his cells give the same TV share").toBe(Math.round((his.tv / his.fytd) * 100));
    await expect(cardOf("tv")).toContainText(`TV share of spend${tvShare}%`);
    await expect(cardOf("tv"), "the TV card's other shares are 3.2's cards over its Grand total").toContainText(fyShares.join(" · "));
    for (const id of ["home-chart-monthly", "home-bars", "home-brands"]) await expect(page.getByTestId(id), id).toBeVisible();
    await expect(page.getByTestId("home-column")).toHaveCount(his.reported);
    // At 1280 each card's figure and "BDT Mn" sit on one line inside the card, and the Digital snapshot's Spend too.
    await expect(page.getByTestId("home-digital").getByTestId("home-figure").first()).toContainText(/^Spend[\d,.]+ BDT Mn$/);
    await drawn(page);
    for (const id of ["spend", "month", "lastfy", "tv"]) await cardValueFits(cardOf(id), `home-card-${id} at 1280`, { oneLine: true });
    await figureOnOneLine(page.getByTestId("home-digital").getByTestId("home-figure").first(), "Digital snapshot Spend at 1280");
    await shot(page, "desktop-home", ["home-card-spend", "home-digital", "home-brands"]);
    // His figures are under 1,000 Mn; 5.1's size (1,814.46) is drawn at the same size here (the card is over 10rem).
    for (const id of ["spend", "lastfy"]) await cardValueFits(cardOf(id), `home-card-${id} at 1280`, { oneLine: true, figure: "1,814.46" });

    // 4. The ATL snapshot names 2.1's first category: the first overview row, which is the detail 2.1 opens on.
    await page.goto("/atl");
    await expect(page.getByTestId("atl-overview")).toBeVisible();
    const firstSlug = await page.getByTestId("atl-overview-row").first().getAttribute("data-slug");
    const name = (await listOptions(page, /^Category$/)).find(([value]) => value === firstSlug)?.[1];
    expect(name, "2.1's first category").toBeTruthy();
    await expect(page.getByTestId("atl-detail")).toHaveAttribute("aria-label", `${name!.trim()} · TV competitive monitoring`);
    await page.goto("/");
    const title = (id: string) => page.getByTestId(id).locator('[data-slot="card-title"]');
    await expect(title("home-atl")).toHaveText(new RegExp(`^ATL snapshot · ${escapeRegExp(name!.trim())}(, \\w{3}'\\d{2})?$`));
    await expect(title("home-digital")).toHaveText(/^Digital snapshot · .+, \w{3}'\d{2}$/);

    // 5. 7.2 names Home among what the ATL, Digital and FY files feed, and shows his FY file.
    await page.goto("/settings");
    for (const k of ["atl", "digital", "fy"]) await expect(page.getByTestId(`ds-row-${k}`), k).toContainText("1 Home");
    await expect(page.getByTestId("ds-row-fy")).toContainText(`Now showing: ${FY}`);
    // Several ATL files are active (the 6.4 spec's Lux Soap and his file): the row counts them and names the latest,
    // his file, uploaded last.
    const atlLoaded = (await page.getByTestId("ds-row-atl").getByText(/^\d+ categor(?:y|ies) loaded$/).textContent())!;
    const atlCount = Number(atlLoaded.match(/^\d+/)![0]);
    expect(atlCount, "more than one ATL file is active").toBeGreaterThan(1);
    await expect(page.getByTestId("ds-row-atl")).toContainText(`Now showing: ${atlCount} files, latest ${path.basename(ATL)} · `);
    await drawn(page);
    for (const k of ["atl", "digital", "fy", "billing", "billboard"]) await rowUsesWidth(page, k, `7.2 ${k} at 1280`, true);
    await shot(page, "desktop-7.2",["ds-row-atl", "ds-row-billboard", "ds-rate", "ds-rate-form"]);
    await page.goto("/settings/access");
    await expect(page.getByTestId("ma-role").getByText("Admin", { exact: true })).toBeVisible();
    await shot(page, "desktop-7.3", ["ma-role", "ma-sections"]);

    // 6. Phone width with his data: no page scrolls sideways and no Home card value is wider than its card.
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await noSideScroll(page, "Home", "home-brands");
    // Each value fits inside its card's padding; `figure` first puts another figure in its place.
    const valueFits = (id: string, figure?: string) =>
      cardValueFits(cardOf(id), `home-card-${id} at 375${figure ? ` with ${figure}` : ""}`, { oneLine: false, figure });
    for (const id of ["spend", "month", "lastfy", "tv"]) await valueFits(id);
    await shot(page, "phone-home", ["home-card-spend", "home-brands"]);
    // His figures are under 1,000 Mn; a later month's file, or 5.1's size (1,814.46), must still fit (on a phone both
    // are drawn at the smaller size, so the swapped-in figure shows what the page would draw).
    for (const id of ["spend", "lastfy"]) await valueFits(id, "1,814.46");
    await noSideScroll(page, "Home with a 4-figure value", "home-brands");
    await shot(page, "phone-home-4-figures", ["home-card-spend", "home-brands"]);
    await page.goto("/settings");
    await noSideScroll(page, "7.2", "ds-rate-form");
    for (const k of ["atl", "digital", "fy", "billing", "billboard"]) await rowUsesWidth(page, k, `7.2 ${k} at 375`, false);
    await shot(page, "phone-7.2", ["ds-row-atl", "ds-rate-form"]);
    await page.goto("/settings/access");
    await noSideScroll(page, "7.3", "ma-sections");
    await shot(page, "phone-7.3", ["ma-role", "ma-sections"]);
  } finally {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/fy-spend");
    await chooseBusiness(page, "All businesses");
  }
});

/** The rate read before the rate test changed it; null until then, and again once it is put back. */
let rateAtStart: string | null = null;

/** Puts the rate back even when the rate test timed out or its page died before its `finally` could: a fresh admin
 *  context, so nothing of the failed page is reused. Other specs share the store and expect their own rate. */
test.afterAll(async ({ browser }, testInfo) => {
  if (rateAtStart === null) return;
  await restoreRate(browser, testInfo.project.use.baseURL!, testInfo.project.use.storageState as string, rateAtStart);
  rateAtStart = null;
});

const restoreRate = async (browser: Browser, baseURL: string, storageState: string, rate: string) => {
  const context = await browser.newContext({ baseURL, storageState });
  try {
    const page = await context.newPage();
    await page.goto("/settings");
    await expect(page.getByTestId("ds-rate")).toHaveText(/^BDT [\d.]+ per USD$/);
    if ((await page.getByTestId("ds-rate").textContent()) !== `BDT ${rate} per USD`) {
      await saveRate(page, rate, `Saved. Digital spend now uses BDT ${rate} per USD.`);
    }
    await page.reload();
    await expect(page.getByTestId("ds-rate")).toHaveText(`BDT ${rate} per USD`);
  } finally {
    await context.close();
  }
};

test("the admin sets the USD rate on 7.2: 2.4 Spend follows it; an out-of-range rate is refused; the rate is put back", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(180_000);
  const inf = hisInfluencerUsd();
  expect(inf.count, "his Toiletries file has influencer posts").toBeGreaterThan(0);
  expect(inf.usd).toBeGreaterThan(0);
  const latest = hisLatestDigitalMonth();
  expect(latest.usd, "his latest Digital month has spend").toBeGreaterThan(0);

  await page.goto("/settings");
  const before = await page.getByTestId("ds-rate-form").getByLabel("BDT per 1 USD").inputValue();
  expect(Number(before)).toBeGreaterThan(50);
  // Positive control: the new rate is a change, so the 2.4 figure must move.
  expect(Number(before)).not.toBe(NEW_RATE);
  rateAtStart = before;
  try {
    // 1. Out of range: refused, the field keeps what he typed and keeps the keyboard focus, and the rate shown stays.
    // Each value on a fresh load, so the refusal on screen is that value's own. "50" is sent with Enter.
    const field = page.getByTestId("ds-rate-form").getByLabel("BDT per 1 USD");
    for (const [bad, how] of [["500", "click"], ["50", "enter"]] as const) {
      await page.goto("/settings");
      await expect(page.locator("#usd-rate-note"), `${bad}: no message before the save`).toHaveText("");
      await saveRate(page, bad, "Enter a rate between 50 and 500.", how);
      await expect(field).toHaveValue(bad);
      if (how === "enter") await expect(field, "the field keeps the focus after a refusal").toBeFocused();
      await expect(page.getByTestId("ds-rate")).toHaveText(`BDT ${before} per USD`);
    }

    // 2. 2.4 for Toiletries at the stored rate.
    await page.goto("/influencer");
    await chooseBusiness(page, TOILETRIES);
    const spend = page.getByTestId("inf-card-spend");
    await expect(spend).toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(mn((inf.usd * Number(before)) / 1e6))}`));

    // 3. The admin saves 110: 2.4 Spend is his USD sum × 110 ÷ 1e6, and Home's digital snapshot names the rate.
    await page.goto("/settings");
    await saveRate(page, String(NEW_RATE), `Saved. Digital spend now uses BDT ${NEW_RATE} per USD.`);
    await page.reload();
    await expect(page.getByTestId("ds-rate")).toHaveText(`BDT ${NEW_RATE} per USD`);
    await page.goto("/influencer");
    await expect(page.getByText(`(at BDT ${NEW_RATE} per USD)`, { exact: false })).toBeVisible();
    await expect(spend).toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(mn((inf.usd * NEW_RATE) / 1e6))}\\s*${inf.count.toLocaleString("en-US")} influencer posts boosted$`));
    await shot(page, "desktop-2.4-rate-110", ["inf-card-spend", "inf-table"]);
    await page.goto("/");
    await chooseBusiness(page, TOILETRIES);
    const digital = page.getByTestId("home-digital");
    await expect(digital.locator('[data-slot="card-title"]')).toHaveText(`Digital snapshot · ${TOILETRIES}, ${latest.label}`);
    await expect(digital).toContainText(`(at BDT ${NEW_RATE} per USD)`);
    // Home's Spend: his latest month's USD sum × 110 ÷ 1e6, from the reader's rows.
    await expect(digital.getByTestId("home-figure").first()).toHaveText(new RegExp(`^Spend${escapeRegExp(mnFigure((latest.usd * NEW_RATE) / 1e6))}\\s*BDT Mn$`));
  } finally {
    await page.goto("/settings");
    await saveRate(page, before, `Saved. Digital spend now uses BDT ${before} per USD.`);
    await page.goto("/fy-spend");
    await chooseBusiness(page, "All businesses");
  }
  await page.goto("/settings");
  await expect(page.getByTestId("ds-rate")).toHaveText(`BDT ${before} per USD`);
  rateAtStart = null;
});

test.describe("viewer", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("sees no rate field on 7.2 and Viewer on 7.3, and no page scrolls sideways at 375px", async ({ page }) => {
    test.skip(!hasClientFiles, "client files not present");
    await page.goto("/settings");
    await expect(page.getByTestId("ds-rate")).toHaveText(/^BDT [\d.]+ per USD$/);
    await expect(page.getByTestId("ds-rate-form")).toHaveCount(0);
    await expect(page.locator('input[name="rate"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save rate" })).toHaveCount(0);
    // Not even in the streamed HTML a signed-out request gets: the server never renders the form for a viewer.
    const html = await (await page.request.get("/settings")).text();
    expect(html, "the page itself was served").toContain("7.2 Data Sources");
    expect(html).not.toContain("BDT per 1 USD");
    await shot(page, "viewer-7.2", ["ds-row-atl", "ds-rate"]);
    await page.goto("/settings/access");
    await expect(page.getByTestId("ma-role").getByText("Viewer", { exact: true })).toBeVisible();
    await page.goto("/");
    await expect(page.getByTestId("home-card-spend")).toBeVisible();
    await expect(page.getByRole("link", { name: "Upload it" })).toHaveCount(0);

    await page.setViewportSize({ width: 375, height: 812 });
    for (const [url, ready] of [["/", "home-brands"], ["/settings", "ds-rate"], ["/settings/access", "ma-sections"]] as const) {
      await page.goto(url);
      await noSideScroll(page, url, ready);
    }
    await shot(page, "viewer-phone-7.3", ["ma-role", "ma-sections"]);
  });
});
