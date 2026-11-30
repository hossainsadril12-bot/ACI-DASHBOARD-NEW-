import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect, type Browser, type Locator, type Page } from "@playwright/test";
import { clientFile, hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { atlBrands, readAtl, readAtlTitle } from "../src/lib/ingest/readers/atl";
import { readBillboard } from "../src/lib/ingest/readers/billboard";
import { readBilling } from "../src/lib/ingest/readers/billing";
import { readChannel } from "../src/lib/ingest/readers/channel";
import { readDigital } from "../src/lib/ingest/readers/digital";
import { readFy } from "../src/lib/ingest/readers/fy";
import { xstr } from "../src/lib/ingest/cells";
import { suggestOwnBrands } from "../src/lib/ingest/suggestions";
import { normName } from "../src/lib/names-normal";
import { NOTHING_YET } from "../src/app/(modules)/data-entry/cards-state";
import { PRD_SECTIONS } from "../src/components/shell/nav-items";
import {
  addAtlCategory, addBusinessesAsNew, card, chooseBusiness, escapeRegExp, fileOf, historyRows, openUpload, pickBusiness, publishBtn,
  ready, settled, uploadToCard,
} from "./helpers";

// Phase 3 walk (tracker p3-90): the Phase 3 user flow as the admin and a viewer use it, with his files in the store.
// The other specs check each page's details; this one checks the journey: Home, the Business filter, all four
// sections, the Columns menu, Manual Entry, the USD rate, dark mode, then a viewer, a phone and a tablet.
// Expected numbers are his workbook cells or plain sums over the readers' rows, worked out here, never by the pages'
// builders. The walk puts back what it changes: the FY edit (restored in Upload History), the USD rate, the theme,
// the Business filter and the 5.3 columns.
test.describe.configure({ mode: "serial" });
// A stuck step fails where it is instead of using up the whole test's time.
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const FY = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
const ATL = "atl/1._2026_Dash_Board_-_Savlon_Soap_-_Oct26.xlsx";
const CALENDAR = "All_Activity_Calender_FY_26-27.xlsx";
const CHANNEL = "Channel_Cost_26-27_Nov26_Updated_V5_11.11.26.xlsx";
const BILLING = "Dashboard_Media_Final_Fixed_26th_October_2026.xlsx";
const BILLBOARD = "Billboard_Billing_Status_Updated_10th_Nov26.xlsx";
const DIGITAL = [
  ["Toiletries_Business_Digital_Media_Data_FY_26-27.xlsx", "toiletries", "Toiletries"],
  ["Hygiene_Business.xlsx", "hygiene", "Hygiene"],
  ["Salt_Business.xlsx", "salt", "Salt"],
] as const;
/** The business the walk filters by. */
const HYGIENE = "Hygiene";
const TOILETRIES = "Toiletries";
const ALL = "All businesses";
/** The business for an ATL file that suggests none (his "Others"), as e2e/atl.spec.ts picks it. */
const OTHERS = "Others";
/** The cell the walk edits in Manual Entry: Savlon Soap's TV spend in Jul'26 (his FY file), plus one BDT Mn. */
const EDIT = { biz: TOILETRIES, brand: "Savlon Soap", med: "TV", month: 0, label: "Jul'26", add: 1 };
/**
 * A brand the walk does not edit that sits under Toiletries in his FY file, while an earlier spec (phase2c's calendar)
 * puts it on the list under another business: an FY save must leave it under Toiletries.
 */
const OTHER_BRAND = "Savlon Handwash";
const NEW_RATE = 110;

const sumOf = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : 0);
/** BDT Mn with 2 decimals and en-US grouping, written out here so the test does not lean on the page's helper. */
const mnFigure = (n: number) => { const t = n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return /^-[0.,]+$/.test(t) ? t.slice(1) : t; };
const mn = (n: number) => `${mnFigure(n)} BDT Mn`;
const whole = (n: number) => { const r = Math.round(n); return (r === 0 ? 0 : r).toLocaleString("en-US"); };
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
/** A figure as the page prints it ("1,234.56", "$1,234") back to a number. */
const parseFigure = (t: string) => Number(t.replace(/[^0-9.-]/g, ""));

// One screenshot per step for the client video, only with WALK_SHOTS=1, so normal runs write no files.
const SHOTS = process.env.WALK_SHOTS === "1" ? (process.env.WALK_SHOTS_DIR ?? path.join(os.tmpdir(), "walk-shots")) : null;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
};

/**
 * A test id on the page shown now. After a sidebar (client) navigation the router keeps the pages already visited in the
 * DOM, hidden, so the same test id can be there twice: only the visible one is the page in front of him.
 */
const tid = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true });

/**
 * The page's real content is in: `marker` is in the streamed body (the loading skeleton has the same h1, and while the
 * body sits in Next's hidden holder every box measures 0), no loading skeleton is left, and the top bar's corner is in.
 */
const contentIn = async (page: Page, marker: Locator, what: string) => {
  await expect(marker.first(), `${what}: its content`).toBeVisible();
  await expect(page.getByRole("status", { name: /^Loading/ }), `${what}: no loading skeleton`).toHaveCount(0);
  // One page in the DOM: after a client navigation the old body (or a hidden new one) can sit beside it for a moment.
  await expect(page.locator("main h1").filter({ visible: true }), `${what}: one page title`).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Sign out" }).or(page.getByRole("link", { name: "Login", exact: true })).first(), `${what}: the top bar's corner`).toBeVisible();
};
/** The page does not scroll sideways: the document is no wider than its viewport. */
const noSideScroll = async (page: Page, what: string) => {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw, `${what}: no page sideways scroll (scrollWidth ${sw}, clientWidth ${cw})`).toBeLessThanOrEqual(cw);
};

/** A StatCard's value (its second line: label, value, note). */
const statValue = (statCard: Locator) => statCard.locator("p").nth(1);

/** The shared Business filter shows `name` as the current choice (buttons when there are few, else the dropdown). */
const businessShown = async (page: Page, name: string) => {
  const buttons = page.getByRole("group", { name: "Business" });
  if (await buttons.count()) return expect(buttons.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
  return expect(page.getByRole("button", { name: `Business: ${name}` })).toBeVisible();
};

const mainNav = (page: Page) => page.getByRole("navigation", { name: "Main" });
/** Opens a page from the sidebar: opens its group when it is closed (a click before hydration is lost, so it retries). */
const viaSidebar = async (page: Page, group: string | null, label: string) => {
  const link = mainNav(page).getByRole("link", { name: label, exact: true });
  if (group) {
    await expect(async () => {
      if (!(await link.isVisible())) await mainNav(page).getByRole("button", { name: new RegExp(`${escapeRegExp(group)}$`) }).click();
      await expect(link).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
  }
  const href = (await link.getAttribute("href"))!;
  await link.click();
  await expect(page, `${label}: its address`).toHaveURL((url) => (href === "/" ? url.pathname === "/" : `${url.pathname}${url.search}`.startsWith(href)));
  await expect(link, `${label}: the sidebar marks it`).toHaveAttribute("aria-current", "page");
};

/** Clicks the theme toggle in the top bar until the <html> class follows (a click before hydration is lost). */
const DARK_CLASS = /(^|\s)dark(\s|$)/;
const toggleTheme = async (page: Page, to: "dark" | "light") => {
  const name = to === "dark" ? "Dark mode" : "Light mode";
  await expect(async () => {
    await tid(page, "topbar-actions").getByRole("button", { name, exact: true }).click();
    if (to === "dark") await expect(page.locator("html")).toHaveClass(DARK_CLASS, { timeout: 2_000 });
    else await expect(page.locator("html")).not.toHaveClass(DARK_CLASS, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
};
const resetTheme = async (page: Page) => {
  if (page.isClosed() || !page.url().startsWith("http")) return;
  await page.evaluate(() => localStorage.removeItem("aci-theme")).catch(() => undefined);
};

// ---- His files, read here: the oracles ----

/** His FY file: the Final Report sheet's Grand Total cells, and the reader's rows. */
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
  const fytdOf = (keep: (r: (typeof rows)[number]) => boolean) => sumOf(rows.filter(keep).map((r) => sumOf(r.m.slice(0, reported).map((x) => x ?? 0))));
  const edited = rows.find((r) => r.biz === EDIT.biz && r.b === EDIT.brand && r.med === EDIT.med);
  expect(edited, "his Savlon Soap TV row").toBeTruthy();
  // Positive control for the group check: his file has this brand under Toiletries.
  expect(rows.some((r) => r.biz === TOILETRIES && r.b === OTHER_BRAND), `his file has ${OTHER_BRAND} under ${TOILETRIES}`).toBe(true);
  return {
    fytd: cell(15), reported, tv: fytdOf((r) => r.med === "TV"), hygiene: fytdOf((r) => r.biz === HYGIENE), toiletries: fytdOf((r) => r.biz === TOILETRIES),
    editCell: edited!.m[EDIT.month] ?? 0,
  };
}

/** His Savlon Soap ATL file: our brands (as the dialog suggests them) and the reader's rows by month. */
function hisSavlon() {
  const wb = openWorkbook(new Uint8Array(clientFile(ATL)));
  const title = readAtlTitle(wb);
  const own = new Set(suggestOwnBrands(title, atlBrands(wb)).map(normName));
  const data = readAtl(wb, { fileName: path.basename(ATL), atlCategory: { slug: "x", name: title, business: TOILETRIES, ownBrands: [...own] } }).data;
  // The latest month with our brands on air, and the one before it: the month the walk switches the detail to.
  const onAir = Object.keys(data.months).sort().filter((m) => data.months[m].some((r) => own.has(normName(r.b)) && (r.grp > 0 || r.sp > 0)));
  const prev = onAir.at(-2)!;
  const ours = data.months[prev].filter((r) => own.has(normName(r.b)));
  return { title, prev, prevGrp: sumOf(ours.map((r) => r.grp)) };
}

/** His three Digital files as the reader reads them: every ad, and the influencer posts 2.4 picks (Content Type mentions "influenc"). */
function hisDigital() {
  const ads = DIGITAL.flatMap(([file, slug, name]) =>
    readDigital(openWorkbook(new Uint8Array(clientFile(file))), { fileName: file, business: { slug, name }, now: new Date() }).data.dig.map((o) => ({ ...o, biz: name })));
  const inf = ads.filter((o) => /influenc/i.test(o.content ?? ""));
  const hygiene = ads.filter((o) => o.biz === HYGIENE);
  // Home's Digital snapshot for Toiletries: its latest month's USD spend, and that month as "Oct'26".
  const toiletries = ads.filter((o) => o.biz === TOILETRIES);
  const month = toiletries.map((o) => o.m).filter((m): m is string => !!m).sort().at(-1)!;
  const [y, mo] = month.split("-");
  const label = `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(mo) - 1]}'${y.slice(2)}`;
  return {
    hygieneUsd: sumOf(hygiene.map((o) => o.spend ?? 0)), hygieneAds: hygiene.length,
    infUsd: sumOf(inf.map((o) => o.spend ?? 0)), infPosts: inf.length,
    latest: { label, usd: sumOf(toiletries.filter((o) => o.m === month).map((o) => o.spend ?? 0)) },
  };
}

/** His calendar file: the Oct'26 sheet's Grand Total cell (the Total column). */
function hisCalendarOct() {
  const wb = openWorkbook(new Uint8Array(clientFile(CALENDAR)));
  const ws = wb.visibleSheets().find((s) => s.name.trim() === "Oct'26")!;
  expect(ws, "his Oct'26 sheet").toBeTruthy();
  let hr = 0;
  for (let r = 1; r <= 8 && !hr; r++) if (/^business$/i.test(xstr(ws.v(r, 1))) && /^brand$/i.test(xstr(ws.v(r, 2)))) hr = r;
  let total = 0;
  for (let c = 3; c <= 12 && !total; c++) {
    if (![hr, hr + 1].some((r) => xstr(ws.v(r, c)).toLowerCase() === "total")) continue;
    for (let r = hr + 2; r <= ws.maxRow; r++) if (/^grand total$/i.test(xstr(ws.v(r, 1)))) { total = num(ws.v(r, c)); break; }
  }
  expect(total, "his Oct'26 Grand Total").toBeGreaterThan(0);
  return total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
}

/** His Channel Cost file: each sheet's FY to date, summed over the months reported anywhere in the file. */
function hisChannel() {
  const data = readChannel(openWorkbook(new Uint8Array(clientFile(CHANNEL)))).data;
  const fytd = (key: "elec" | "dig" | "press") => {
    const rows = data[key].rows;
    let k = 0;
    for (let i = 0; i < 12; i++) if (rows.some((r) => r.m[i] !== 0)) k = i + 1;
    return sumOf(rows.map((r) => sumOf(r.m.slice(0, k))));
  };
  return { elec: fytd("elec"), dig: fytd("dig"), press: fytd("press") };
}

/** His billing file: the reader's lines (PO amount is column 9, month 4, vendor 0) and his billboard bills. */
function hisBilling() {
  const bl = readBilling(openWorkbook(new Uint8Array(clientFile(BILLING)))).data.bl;
  const text = (v: unknown) => (v == null ? "" : String(v));
  const fyOf = (m: string) => (Number(m.slice(5, 7)) >= 7 ? Number(m.slice(0, 4)) : Number(m.slice(0, 4)) - 1);
  const newestFy = Math.max(...bl.flatMap((l) => (typeof l[4] === "string" && l[4] ? [fyOf(l[4])] : [])));
  const inFy = bl.filter((l) => typeof l[4] === "string" && l[4] && fyOf(l[4]) === newestFy);
  const bills = readBillboard(openWorkbook(new Uint8Array(clientFile(BILLBOARD)), { styles: true })).data.rows;
  return {
    poAll: sumOf(bl.map((l) => num(l[9]))), poNewest: sumOf(inFy.map((l) => num(l[9]))),
    vendorPo: (vendor: string) => sumOf(inFy.filter((l) => text(l[0]) === vendor).map((l) => num(l[9]))),
    openBills: bills.filter((b) => b.status !== "Payment Done").length,
  };
}

// ---- Setup: his files in the store ----

/** Publishes the open dialog's files and waits for the toast. */
const publish = async (page: Page, toast: RegExp) => {
  await expect(publishBtn(page)).toBeEnabled();
  await publishBtn(page).click();
  await expect(page.getByText(toast)).toBeVisible({ timeout: 120_000 });
};

/**
 * Puts his files in the store where a card does not show them in use yet (earlier specs upload most of them; a run of
 * this spec alone starts from the temp store's test files). The same file again would only add a warning.
 */
const hisFilesInStore = async (page: Page, atlTitle: string) => {
  for (const [id, file, decide] of [["fy", FY, "new"], ["calendar", CALENDAR, "new"], ["channel", CHANNEL, "ready"], ["billing", BILLING, "new"], ["billboard", BILLBOARD, "new"]] as const) {
    await openUpload(page);
    await expect(card(page, id), `${id}: the card is drawn`).toContainText("In use: ");
    if ((await card(page, id).textContent())!.includes(`In use: ${file} · `)) continue;
    const dialog = await uploadToCard(page, id, [fileOf(file)]);
    const row = dialog.getByTestId("preview-row");
    if (decide === "new") await addBusinessesAsNew(page, row);
    else await expect(ready(row)).toBeVisible({ timeout: 30_000 });
    await publish(page, /^Published 1 file/);
  }
  // His Digital files: each business with its own card has its Digital data in use.
  for (const [file, slug, name] of DIGITAL) {
    await openUpload(page);
    if (await card(page, `digital:${slug}`).count()) continue;
    const dialog = await uploadToCard(page, "digital", [fileOf(file)]);
    const row = dialog.getByTestId("preview-row");
    const ask = row.getByText("Needs a business");
    await expect(ready(row).or(ask).first()).toBeVisible({ timeout: 30_000 });
    if (await ask.isVisible()) {
      await settled(page);
      await pickBusiness(page, `Business for ${file}`, `New business name for ${file}`, name);
    }
    await expect(ready(row)).toBeVisible({ timeout: 30_000 });
    await settled(page);
    await publish(page, new RegExp(`^Published 1 file: Digital, ${name}`));
  }
  // His Savlon Soap ATL category (2.1 lists every category in use; other specs add theirs).
  await page.goto("/atl");
  await chooseBusiness(page, ALL);
  await contentIn(page, tid(page, "atl-overview").or(page.getByText("No data yet", { exact: true })), "2.1");
  if (!(await tid(page, "atl-detail").locator(`select[name="cat"] option`, { hasText: new RegExp(`^${escapeRegExp(atlTitle)}$`) }).count())) {
    const dialog = await uploadToCard(page, "atl", [fileOf(ATL)]);
    await addAtlCategory(page, dialog.getByTestId("preview-row"), OTHERS);
    await publish(page, /^Published 1 file/);
  }
  await openUpload(page);
  for (const id of ["atl", "fy", "calendar", "channel", "billing", "billboard"]) await expect(card(page, id), `${id} is in use`).not.toContainText(`In use: ${NOTHING_YET}`);
};

// ---- The FY edit: 3.2's groups, and putting the file back in Upload History ----

/** An Upload History row's When, Type, What, File and Rows cells: enough to find the same version again. */
const HISTORY_KEY_CELLS = 5;
/** Upload History's rows as their cells' text (When, Type, What, File, Rows, Status, actions). */
const historyTexts = (rows: Locator) =>
  rows.evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll("td")].map((td) => (td.textContent ?? "").trim())));

/**
 * Restores the FY version that was in use, found by its own cells, never by its place in the list (a save that never
 * published adds no row, so "one row down" would be an older version). Does nothing when it is still in use.
 */
const restoreFyInUse = async (page: Page, was: { index: number; cells: string[] }) => {
  const rows = await historyRows(page);
  await expect(rows.first()).toBeVisible();
  const texts = await historyTexts(rows);
  const same = (t: string[]) => JSON.stringify(t.slice(0, HISTORY_KEY_CELLS)) === JSON.stringify(was.cells);
  // Newer versions only push it down, so the first match at or below its old place is the one.
  const at = texts.findIndex((t, i) => i >= was.index && same(t));
  expect(at, "the FY version that was in use is still in Upload History").toBeGreaterThanOrEqual(0);
  if (texts[at][5] === "In use") return;
  const row = rows.nth(at);
  const accept = (d: { accept: () => Promise<void> }) => d.accept();
  page.on("dialog", accept);
  try {
    await expect(async () => {
      if (!(await row.getByText("In use", { exact: true }).count())) await row.getByRole("button", { name: "Restore" }).click();
      await expect(row).toContainText("In use", { timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
  } finally {
    page.off("dialog", accept);
  }
  expect(JSON.stringify((await historyTexts(rows))[at].slice(0, HISTORY_KEY_CELLS)), "the row restored is the one that was in use").toBe(JSON.stringify(was.cells));
};

/** 3.2's table as its rows' first cells: each business's brand lines, then "<business> total"; "Grand total" last. */
const fyFirstCells = (page: Page) =>
  tid(page, "fy-table").locator("tbody tr").evaluateAll((trs) => trs.map((tr) => (tr.querySelector("td")?.textContent ?? "").trim()));
/** The business whose group on 3.2 holds `brand`'s line, or null when no group does. */
const fyGroupOf = async (page: Page, brand: string): Promise<string | null> => {
  const cells = await fyFirstCells(page);
  let start = 0;
  for (let i = 0; i < cells.length; i++) {
    const total = /^(.*) total$/.exec(cells[i]);
    if (!total || cells[i] === "Grand total") continue;
    if (cells.slice(start, i).includes(brand)) return total[1];
    start = i + 1;
  }
  return null;
};
/** A business's total row on 3.2: its FY to date cell (the name, then 12 months). */
const fyGroupFytd = (page: Page, business: string) =>
  tid(page, "fy-table").locator("tbody tr").filter({ has: page.locator("td:first-child", { hasText: new RegExp(`^${escapeRegExp(business)} total$`) }) }).locator("td").nth(13);

// ---- The USD rate: put back even when the walk dies ----

/** Saves a rate on 7.2 and waits for the line under the field. A click before hydration is lost, so it retries. */
const saveRate = async (page: Page, rate: string) => {
  const form = tid(page, "ds-rate-form");
  await expect(async () => {
    await form.getByLabel("BDT per 1 USD").fill(rate);
    await form.getByRole("button", { name: "Save rate" }).click();
    await expect(form.getByText(`Saved. Digital spend now uses BDT ${rate} per USD.`)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
};
/** The rate read before the walk changed it; null until then, and again once it is put back. */
let rateAtStart: string | null = null;
const restoreRate = async (browser: Browser, baseURL: string, storageState: string, rate: string) => {
  const context = await browser.newContext({ baseURL, storageState });
  try {
    const page = await context.newPage();
    await page.goto("/settings");
    await expect(tid(page, "ds-rate")).toHaveText(/^BDT [\d.]+ per USD$/);
    if ((await tid(page, "ds-rate").textContent()) !== `BDT ${rate} per USD`) await saveRate(page, rate);
    await page.reload();
    await expect(tid(page, "ds-rate")).toHaveText(`BDT ${rate} per USD`);
  } finally {
    await context.close();
  }
};
/** A fresh admin context, so nothing of a failed page is reused. Other specs share the store and expect their own rate. */
test.afterAll(async ({ browser }, testInfo) => {
  if (rateAtStart === null) return;
  await restoreRate(browser, testInfo.project.use.baseURL!, testInfo.project.use.storageState as string, rateAtStart);
  rateAtStart = null;
});

test("the admin walks Phase 3: Home, the Business filter, sections 2 to 5, Manual Entry, the USD rate, dark mode, Data updated", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(900_000);
  const fy = hisFy();
  const atl = hisSavlon();
  const dig = hisDigital();
  const calOct = hisCalendarOct();
  const ch = hisChannel();
  const bill = hisBilling();
  // Positive controls: each narrower figure is a real, smaller part of the whole.
  expect(fy.reported).toBeGreaterThan(0);
  expect(fy.hygiene).toBeGreaterThan(0);
  expect(fy.hygiene).toBeLessThan(fy.fytd);
  expect(fy.editCell, "the edited cell is reported spend").toBeGreaterThan(0);
  expect(dig.infPosts, "his files have influencer posts").toBeGreaterThan(0);
  expect(dig.hygieneUsd).toBeGreaterThan(0);
  expect(bill.poNewest).toBeLessThan(bill.poAll);

  await page.setViewportSize({ width: 1280, height: 900 });
  await test.step("0. His files are in the store (published on any card that does not show them in use yet)", () => hisFilesInStore(page, atl.title));
  // Every step starts from All businesses; the filter is put back to it at the end whatever happens.
  await page.goto("/");
  await chooseBusiness(page, ALL);
  const cardOf = (id: string) => tid(page, `home-card-${id}`);
  const grandFytd = () => tid(page, "fy-grand-total").locator("td").nth(13);
  /** The In use FY row in Upload History: where it was in the list and its When, Type, What, File and Rows cells. */
  const undo: { fyInUse: { index: number; cells: string[] } | null; fyRestored: boolean } = { fyInUse: null, fyRestored: true };
  /** True once every step passed: then a cleanup error fails the test; before that it must not hide the step's error. */
  let walked = false;

  try {
    await test.step("1. Home: the cards are shown, Spend to date is 3.2's Grand total, and the ATL snapshot opens 2.1", async () => {
      await page.goto("/fy-spend");
      await contentIn(page, tid(page, "fy-table"), "3.2");
      await expect(grandFytd(), "3.2's Grand total is his cell").toHaveText(mnFigure(fy.fytd));
      const fyTotal = (await grandFytd().textContent())!.trim();
      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home");
      for (const id of ["spend", "month", "lastfy", "tv"]) await expect(cardOf(id), id).toBeVisible();
      await expect(cardOf("spend")).toContainText(`Spend to date${fyTotal} BDT Mn`);
      await expect(tid(page, "home-atl")).toBeVisible();
      await expect(tid(page, "home-digital")).toBeVisible();
      await shot(page, "01-home");
      await tid(page, "home-atl").getByRole("link", { name: "Open ATL Media Performance" }).click();
      await expect(page).toHaveURL(/\/atl(\?|$)/);
      await contentIn(page, tid(page, "atl-overview"), "2.1 from Home");
      await expect(page.getByRole("heading", { name: "2.1 ATL Media Performance" })).toBeVisible();
    });

    await test.step("2. Business filter: Hygiene on Home is remembered on 3.2 and 2.2, the figures change, then back to All", async () => {
      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home");
      await expect(cardOf("spend")).toContainText(mn(fy.fytd));
      await chooseBusiness(page, HYGIENE);
      await businessShown(page, HYGIENE);
      await expect(cardOf("spend"), "Home narrows to Hygiene's FY to date").toContainText(`Spend to date${mn(fy.hygiene)}`);
      await shot(page, "02-home-hygiene");

      await viaSidebar(page, "Media Spend", "FY Media Spend");
      await contentIn(page, tid(page, "fy-table"), "3.2 Hygiene");
      await businessShown(page, HYGIENE);
      await expect(grandFytd(), "3.2's Grand total is Hygiene's sum of his rows").toHaveText(mnFigure(fy.hygiene));

      await viaSidebar(page, "Campaign Performance", "Digital Media Performance");
      await contentIn(page, tid(page, "dg-card-spend"), "2.2 Hygiene");
      await businessShown(page, HYGIENE);
      const spend = tid(page, "dg-card-spend");
      await expect(spend, "2.2's Spend is the sum of his Hygiene file").toHaveText(
        new RegExp(`^Spend\\s*${escapeRegExp(usd(dig.hygieneUsd))}\\s*${dig.hygieneAds.toLocaleString("en-US")} ads / placements$`));
      await shot(page, "02-digital-hygiene");

      await chooseBusiness(page, ALL);
      await businessShown(page, ALL);
      await expect.poll(async () => parseFigure((await statValue(spend).textContent())!), "All businesses is more than Hygiene").toBeGreaterThan(Math.round(dig.hygieneUsd));
    });

    await test.step("3. Campaign Performance: a 2.1 category detail and an earlier month, 2.2 Platform Meta, 2.4 influencer posts", async () => {
      await viaSidebar(page, "Campaign Performance", "ATL Media Performance");
      await contentIn(page, tid(page, "atl-overview"), "2.1");
      const slug = await tid(page, "atl-detail").locator(`select[name="cat"] option`, { hasText: new RegExp(`^${escapeRegExp(atl.title)}$`) }).getAttribute("value");
      const row = page.locator(`[data-testid="atl-overview-row"][data-slug="${slug}"]`).filter({ visible: true });
      await row.locator("td").first().click();
      await expect(page).toHaveURL(new RegExp(`[?&]cat=${slug}(&|#|$)`));
      const detail = tid(page, "atl-detail");
      await expect(detail.getByText(`${atl.title} · TV competitive monitoring`, { exact: true })).toBeVisible();
      await detail.getByLabel("Detail month").selectOption(atl.prev);
      await detail.getByRole("button", { name: "Show detail", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`[?&]cmonth=${atl.prev}(&|#|$)`));
      await expect(tid(page, "atl-card-grp"), "the GRP card is our brands' GRP that month in his file")
        .toHaveText(new RegExp(`^GRP${whole(atl.prevGrp)}NGRP`));
      await shot(page, "03-atl-detail");

      await viaSidebar(page, "Campaign Performance", "Digital Media Performance");
      await contentIn(page, tid(page, "dg-card-spend"), "2.2");
      const allSpend = parseFigure((await statValue(tid(page, "dg-card-spend")).textContent())!);
      const form = page.locator('form[action="/digital-performance"]').filter({ visible: true });
      await form.getByLabel("Platform").selectOption("Meta");
      await form.getByRole("button", { name: "Show", exact: true }).click();
      await expect(page).toHaveURL(/[?&]platform=Meta(&|#|$)/);
      await expect(tid(page, "dg-table")).toHaveAttribute("data-platform", "Meta");
      // Meta alone is less than every platform, and the Spend card is the Meta table's Total spend.
      const metaTotal = parseFigure((await tid(page, "dg-total-row").locator("td").last().textContent())!);
      expect(metaTotal).toBeGreaterThan(0);
      expect(metaTotal).toBeLessThan(allSpend);
      await expect(statValue(tid(page, "dg-card-spend")), "Meta's Spend card").toHaveText(usd(metaTotal));
      await shot(page, "03-digital-meta");

      await viaSidebar(page, "Campaign Performance", "Influencer Campaign Performance");
      await contentIn(page, tid(page, "inf-card-spend"), "2.4");
      await expect(tid(page, "inf-card-spend")).toContainText(`${dig.infPosts.toLocaleString("en-US")} influencer posts boosted`);
      await expect(tid(page, "inf-table").getByTestId("inf-row"), "one row per influencer post in his files").toHaveCount(dig.infPosts);
      await shot(page, "03-influencer");
    });

    await test.step("4. Media Spend: 3.1 Gantt then Sheet view, 3.2 Media TV", async () => {
      await viaSidebar(page, "Media Spend", "Monthly Activity Calendar");
      await contentIn(page, tid(page, "calendar-gantt"), "3.1 Gantt");
      await expect(tid(page, "gantt-brand-row").first()).toBeVisible();
      await shot(page, "04-calendar-gantt");
      await page.getByRole("navigation", { name: "Calendar view" }).getByRole("link", { name: "Sheet view" }).click();
      await expect(page).toHaveURL(/[?&]view=sheet\b/);
      await page.getByRole("navigation", { name: "Sheet month" }).getByRole("link", { name: "Oct'26", exact: true }).click();
      await expect(page).toHaveURL(/[?&]sheet=2026-10\b/);
      await expect(tid(page, "sheet-grand-total").locator("td").last(), "Oct'26 Grand Total is his cell").toHaveText(calOct);
      await shot(page, "04-calendar-sheet");

      await viaSidebar(page, "Media Spend", "FY Media Spend");
      await contentIn(page, tid(page, "fy-table"), "3.2");
      await page.getByRole("navigation", { name: "Media" }).getByRole("link", { name: "TV", exact: true }).click();
      await expect(page).toHaveURL(/[?&]media=TV\b/);
      await expect(page.getByText("Brand × month spend · TV").filter({ visible: true })).toBeVisible();
      await expect(grandFytd(), "TV's FY to date is the sum of his TV rows").toHaveText(mnFigure(fy.tv));
      await shot(page, "04-fy-tv");
    });

    await test.step("5. Channel Wise: 4.1, 4.2 and 4.3 each show their totals", async () => {
      for (const [label, key] of [["Electronic Media", "elec"], ["Digital Media", "dig"], ["Press & Radio", "press"]] as const) {
        await viaSidebar(page, "Channel Wise Spend", label);
        await contentIn(page, tid(page, "ch-table"), label);
        await expect(tid(page, "ch-card-fytd"), `${label}: FY spend to date`).toContainText(mn(ch[key] / 1e6));
        await expect(tid(page, "ch-total-row").locator("td").nth(2 + 12), `${label}: the Total is the sum of his rows`).toHaveText(whole(ch[key]));
        await shot(page, `05-channel-${key}`);
      }
    });

    await test.step("6. Billing: 5.1 FY picker, 5.2 a vendor's statement, 5.3 Columns hides Remarks, 5.4 Not yet paid", async () => {
      await viaSidebar(page, "Billing & Statement", "Billing Overview");
      await contentIn(page, tid(page, "bo-card-po"), "5.1");
      await expect(tid(page, "bo-card-po"), "the newest FY's PO value").toContainText(mn(bill.poNewest / 1e6));
      await page.locator('select[name="fy"]').filter({ visible: true }).selectOption("all");
      await page.getByRole("button", { name: "Show", exact: true }).click();
      await expect(page).toHaveURL(/[?&]fy=all\b/);
      await expect(tid(page, "bo-card-po"), "All years: every line's PO value").toContainText(mn(bill.poAll / 1e6));
      await shot(page, "06-billing-overview");

      await viaSidebar(page, "Billing & Statement", "Vendor Statement");
      await contentIn(page, tid(page, "vs-vendors"), "5.2");
      // A vendor other than the one open: the second row of All vendors.
      const other = tid(page, "vs-vendor-row").nth(1);
      const vendor = (await other.getByRole("link").textContent())!.trim();
      expect(vendor.length).toBeGreaterThan(0);
      await other.getByRole("link").click();
      await expect(page).toHaveURL(/[?&]vendor=/);
      await expect(tid(page, "vs-statement")).toContainText(`${vendor} · statement · FY `);
      await expect(tid(page, "vs-total-row").locator("td").nth(1), "its Total PO is the sum of his lines").toHaveText(whole(bill.vendorPo(vendor)));
      await shot(page, "06-vendor-statement");

      await viaSidebar(page, "Billing & Statement", "Media Billing Data Sheet");
      await contentIn(page, tid(page, "bs-table"), "5.3");
      const remarks = () => tid(page, "bs-table").getByRole("columnheader", { name: "Remarks", exact: true });
      const flipRemarks = async () => {
        await expect(async () => {
          await tid(page, "bs-columns").click();
          await expect(page.getByRole("menuitemcheckbox", { name: "Remarks", exact: true })).toBeVisible({ timeout: 2_000 });
        }).toPass({ timeout: 30_000 });
        await page.getByRole("menuitemcheckbox", { name: "Remarks", exact: true }).click();
        await page.keyboard.press("Escape");
      };
      await expect(remarks(), "Remarks shows before").toBeVisible();
      await flipRemarks();
      await expect(remarks()).toBeHidden();
      await page.reload();
      await contentIn(page, tid(page, "bs-table"), "5.3 reloaded");
      await expect(tid(page, "bs-table").getByRole("columnheader", { name: "Location", exact: true })).toBeVisible();
      await expect(remarks(), "still hidden after a reload").toBeHidden();
      await shot(page, "06-sheet-no-remarks");
      await flipRemarks();
      await expect(remarks(), "Remarks is back on").toBeVisible();

      await viaSidebar(page, "Billing & Statement", "OOH Media Bill Details");
      await contentIn(page, tid(page, "ob-table"), "5.4");
      await page.locator('select[name="fy"]').filter({ visible: true }).selectOption("all");
      await page.getByRole("button", { name: "Show", exact: true }).click();
      await expect(page).toHaveURL(/[?&]fy=all\b/);
      const ooh = tid(page, "ob-table");
      await ooh.getByRole("link", { name: "Not yet paid", exact: true }).click();
      await expect(page).toHaveURL(/[?&]status=open/);
      await expect(tid(page, "ob-table").getByRole("link", { name: "Not yet paid", exact: true })).toHaveAttribute("aria-current", "page");
      await expect(tid(page, "ob-table"), "his bills not yet paid").toContainText(`${Math.min(bill.openBills, 60)} of ${bill.openBills} bills`);
      await shot(page, "06-ooh-not-yet-paid");
    });

    await test.step("7. Manual Entry: Savlon Soap's TV Jul'26 plus 1 shows on 3.2 and Home; Upload History restores the file", async () => {
      // The FY version in use now, to restore after the edit.
      const rows = await historyRows(page);
      await expect(rows.first()).toBeVisible();
      const texts = await historyTexts(rows);
      const index = texts.findIndex((t) => t[1] === "FY spend" && t[5] === "In use");
      expect(index, "an FY version is in use").toBeGreaterThanOrEqual(0);
      expect(texts[index][3], "his FY file is the one in use").toBe(FY);
      const wasInUse = { index, cells: texts[index].slice(0, HISTORY_KEY_CELLS) };
      undo.fyInUse = wasInUse;

      await page.goto("/fy-spend");
      await contentIn(page, tid(page, "fy-table"), "3.2 before");
      await expect(grandFytd()).toHaveText(mnFigure(fy.fytd));
      // Positive controls: 3.2 groups his file's rows by their own business.
      await expect(fyGroupFytd(page, TOILETRIES), "3.2's Toiletries total is the sum of his Toiletries rows").toHaveText(mnFigure(fy.toiletries));
      expect(await fyGroupOf(page, OTHER_BRAND), `${OTHER_BRAND} is under ${TOILETRIES} before the edit`).toBe(TOILETRIES);

      await viaSidebar(page, "Data Entry", "Manual Entry");
      const section = tid(page, "manual-fy");
      await expect(async () => {
        await page.getByRole("group", { name: "Manual Entry sections" }).getByRole("button", { name: "FY media spend", exact: true }).click();
        await expect(section).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      await expect(async () => {
        await section.getByLabel("FY brand").selectOption({ label: EDIT.brand });
        await expect(section.getByText(`FY media spend · ${EDIT.brand}`, { exact: true })).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      const q1 = section.getByRole("group", { name: "Quarter" }).getByRole("button", { name: "Q1 Jul–Sep", exact: true });
      await expect(async () => {
        await q1.click();
        await expect(q1).toHaveAttribute("aria-pressed", "true", { timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      const box = section.getByLabel(`${EDIT.med} ${EDIT.label}`, { exact: true });
      expect(Number(await box.inputValue()), "the box holds his cell").toBeCloseTo(fy.editCell, 6);
      const changed = String(Math.round((fy.editCell + EDIT.add) * 1e6) / 1e6);
      await box.fill(changed);
      await expect(section.getByText("Unsaved changes")).toBeVisible();
      await shot(page, "07-manual-entry");
      undo.fyRestored = false;
      await section.getByRole("button", { name: "Save & publish" }).click();
      await expect(section.getByText("All saved")).toBeVisible({ timeout: 30_000 });

      // 3.2 and Home: the old figure plus the change.
      await viaSidebar(page, "Media Spend", "FY Media Spend");
      await contentIn(page, tid(page, "fy-table"), "3.2 after the edit");
      await expect(grandFytd(), "3.2's Grand total is his cell plus the change").toHaveText(mnFigure(fy.fytd + EDIT.add));
      // The save moves no row to another business: only the edited group grows, and the other brands stay where they were.
      await expect(fyGroupFytd(page, TOILETRIES), "3.2's Toiletries total is his Toiletries rows plus the change").toHaveText(mnFigure(fy.toiletries + EDIT.add));
      expect(await fyGroupOf(page, OTHER_BRAND), `${OTHER_BRAND} is still under ${TOILETRIES}`).toBe(TOILETRIES);
      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home after the edit");
      await expect(cardOf("spend"), "Home's Spend to date follows").toContainText(`Spend to date${mn(fy.fytd + EDIT.add)}`);
      await shot(page, "07-home-after-edit");

      // Undo: the Manual edit is in use on top; restore the upload that was in use, found by its cells.
      const after = await historyRows(page);
      await expect(after.first()).toContainText("Manual edit");
      await expect(after.first()).toContainText("In use");
      await restoreFyInUse(page, wasInUse);
      undo.fyRestored = true;
      await page.goto("/fy-spend");
      await contentIn(page, tid(page, "fy-table"), "3.2 restored");
      await expect(grandFytd(), "3.2 is back to his cell").toHaveText(mnFigure(fy.fytd));
      await page.goto("/");
      await contentIn(page, cardOf("spend"), "Home restored");
      await expect(cardOf("spend")).toContainText(`Spend to date${mn(fy.fytd)}`);
    });

    await test.step("8. USD rate: 110 on 7.2; 2.4 Spend and Home's Digital snapshot recalculate", async () => {
      await viaSidebar(page, "Settings", "Data Sources and USD rate");
      await contentIn(page, tid(page, "ds-rate-form"), "7.2");
      const before = await tid(page, "ds-rate-form").getByLabel("BDT per 1 USD").inputValue();
      expect(Number(before)).toBeGreaterThan(50);
      // Positive control: the new rate is a change, so the figures must move.
      expect(Number(before)).not.toBe(NEW_RATE);
      rateAtStart = before;
      try {
        await page.goto("/influencer");
        await contentIn(page, tid(page, "inf-card-spend"), "2.4 at the stored rate");
        await expect(tid(page, "inf-card-spend")).toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(mn((dig.infUsd * Number(before)) / 1e6))}`));

        await page.goto("/settings");
        await saveRate(page, String(NEW_RATE));
        await page.reload();
        await expect(tid(page, "ds-rate")).toHaveText(`BDT ${NEW_RATE} per USD`);
        await shot(page, "08-rate-110");

        await viaSidebar(page, "Campaign Performance", "Influencer Campaign Performance");
        await contentIn(page, tid(page, "inf-card-spend"), "2.4 at 110");
        await expect(page.getByText(`(at BDT ${NEW_RATE} per USD)`, { exact: false }).filter({ visible: true })).toBeVisible();
        await expect(tid(page, "inf-card-spend"), "his influencer USD × 110 ÷ 1e6")
          .toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(mn((dig.infUsd * NEW_RATE) / 1e6))}\\s*${dig.infPosts.toLocaleString("en-US")} influencer posts boosted$`));
        await shot(page, "08-influencer-110");

        await viaSidebar(page, null, "Home");
        await chooseBusiness(page, TOILETRIES);
        const digital = tid(page, "home-digital");
        await expect(digital.locator('[data-slot="card-title"]')).toHaveText(`Digital snapshot · ${TOILETRIES}, ${dig.latest.label}`);
        await expect(digital).toContainText(`(at BDT ${NEW_RATE} per USD)`);
        await expect(digital.getByTestId("home-figure").first(), "his latest month's USD × 110 ÷ 1e6")
          .toHaveText(new RegExp(`^Spend${escapeRegExp(mnFigure((dig.latest.usd * NEW_RATE) / 1e6))}\\s*BDT Mn$`));
        await shot(page, "08-home-digital-110");
        await chooseBusiness(page, ALL);
      } finally {
        await page.goto("/settings");
        await saveRate(page, before);
      }
      await page.reload();
      await expect(tid(page, "ds-rate")).toHaveText(`BDT ${before} per USD`);
      rateAtStart = null;
    });

    await test.step("9. Dark mode: the toggle, Home to 5.4 to 7.3 in dark, then back to light", async () => {
      await page.goto("/");
      await contentIn(page, cardOf("spend"), "Home light");
      await expect(page.locator("html")).not.toHaveClass(DARK_CLASS);
      await toggleTheme(page, "dark");
      await shot(page, "09-home-dark");
      await viaSidebar(page, "Billing & Statement", "OOH Media Bill Details");
      await contentIn(page, tid(page, "ob-table"), "5.4 dark");
      await expect(page.locator("html")).toHaveClass(DARK_CLASS);
      await shot(page, "09-ooh-dark");
      await viaSidebar(page, "Settings", "My Access");
      await contentIn(page, tid(page, "ma-sections"), "7.3 dark");
      await expect(page.locator("html")).toHaveClass(DARK_CLASS);
      await expect(tid(page, "ma-role").getByText("Admin", { exact: true })).toBeVisible();
      await shot(page, "09-access-dark");
      await toggleTheme(page, "light");
      await page.reload();
      await expect(page.locator("html"), "light stays after a reload").not.toHaveClass(DARK_CLASS);
    });

    await test.step("10. The sidebar's Data updated line names each file", async () => {
      await page.goto("/");
      await contentIn(page, cardOf("spend"), "Home");
      const line = tid(page, "data-updated");
      await expect(line).toBeVisible();
      await expect(line).toHaveText(/^Data updated: /);
      const day = String.raw`\d{1,2} [A-Z][a-z]{2} \d{4}`;
      for (const name of ["ATL", "activity calendar", "FY spend", "channel cost", "billing", "OOH bills", "digital"]) {
        await expect(line, name).toHaveText(new RegExp(`(: | · )${escapeRegExp(name)} ${day}( · |$)`));
      }
      await shot(page, "10-data-updated");
    });
    walked = true;
  } finally {
    // The store, the rate, the theme and the filter as they were found (the rate also in afterAll). After a failed
    // step a cleanup error is only logged, so the step's own error is the one reported; after a clean walk it fails.
    const cleanup = (what: string, p: Promise<unknown>) =>
      walked ? p : p.catch((e: unknown) => console.warn(`walk cleanup (${what}) failed after a failed step:`, e instanceof Error ? e.message : e));
    if (!undo.fyRestored && undo.fyInUse) await cleanup("restore the FY file", restoreFyInUse(page, undo.fyInUse));
    await resetTheme(page);
    await cleanup("open 3.2", page.goto("/fy-spend"));
    await cleanup("All businesses", chooseBusiness(page, ALL));
  }
});

test.describe("viewer", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a viewer opens Home, 2.1 and 5.4, sees no upload link, no sidebar actions, no upload on 6.1 and no rate form, and 7.3 says Viewer", async ({ page }) => {
    test.skip(!hasClientFiles, "client files not present");
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const [label, group, marker] of [["Home", null, "home-card-spend"], ["ATL Media Performance", "Campaign Performance", "atl-overview"], ["OOH Media Bill Details", "Billing & Statement", "ob-table"]] as const) {
      if (group === null) await page.goto("/");
      else await viaSidebar(page, group, label);
      await contentIn(page, tid(page, marker), `viewer ${label}`);
      await expect(page.getByRole("link", { name: "Login", exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "Upload it" }), `${label}: no upload link`).toHaveCount(0);
      await expect(page.locator('main a[href^="/data-entry"]'), `${label}: no link to an upload card`).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Quick actions" }), `${label}: no Quick actions`).toHaveCount(0);
      await shot(page, `viewer-${label.toLowerCase().replace(/\W+/g, "-")}`);
    }
    // The sidebar: no actions. No Quick actions, and its only buttons open and close the registry's page groups.
    const sidebar = page.locator("aside").filter({ visible: true });
    await expect(sidebar.getByRole("button", { name: "Quick actions" }), "sidebar: no Quick actions").toHaveCount(0);
    const groups = PRD_SECTIONS.filter((s) => s.pages.length > 1);
    const buttons = sidebar.getByRole("button");
    await expect(buttons, "sidebar: one button per page group, nothing else").toHaveCount(groups.length);
    const buttonNames = await buttons.evaluateAll((bs) => bs.map((b) => (b.textContent ?? "").trim()));
    groups.forEach((s, i) => expect(buttonNames[i], `sidebar button ${i + 1}`).toMatch(new RegExp(`${escapeRegExp(s.label)}$`)));
    // Data Entry: a viewer opens its pages to read (page spec G11), so its links are there; 6.1 has no upload action.
    const dataEntry = PRD_SECTIONS.find((s) => s.label === "Data Entry")!;
    await viaSidebar(page, dataEntry.label, dataEntry.pages[0].label);
    for (const p of dataEntry.pages) await expect(mainNav(page).getByRole("link", { name: p.label, exact: true }), `sidebar: ${p.code} ${p.label}`).toBeVisible();
    const note = page.getByText("Only the admin can upload. Sign in to upload.", { exact: true });
    await contentIn(page, note, "viewer 6.1");
    await expect(page.getByRole("button", { name: "Upload Excel" }), "6.1: no Upload Excel").toHaveCount(0);
    await expect(page.locator('input[type="file"]'), "6.1: no file input").toHaveCount(0);
    await expect(buttons, "sidebar on 6.1: still only the group buttons").toHaveCount(groups.length);
    await shot(page, "viewer-upload-data");
    await viaSidebar(page, "Settings", "Data Sources and USD rate");
    await contentIn(page, tid(page, "ds-rate"), "viewer 7.2");
    await expect(tid(page, "ds-rate")).toHaveText(/^BDT [\d.]+ per USD$/);
    await expect(tid(page, "ds-rate-form"), "no rate form").toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save rate" })).toHaveCount(0);
    await viaSidebar(page, "Settings", "My Access");
    await contentIn(page, tid(page, "ma-sections"), "viewer 7.3");
    await expect(tid(page, "ma-role").getByText("Viewer", { exact: true })).toBeVisible();
    await shot(page, "viewer-access");
  });
});

test("on a phone the Menu opens 5.2 with no sideways scroll; at 768 and 1024 no page scrolls sideways in either theme", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(240_000);
  try {
    // Phone, 375 x 812: the Menu drawer, its Billing group, then Vendor Statement.
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await contentIn(page, tid(page, "home-card-spend"), "phone Home");
    await noSideScroll(page, "phone Home");
    const drawer = page.getByRole("dialog", { name: "Menu" });
    // A click before the page hydrates opens nothing: retry until the drawer is open.
    await expect(async () => {
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await expect(drawer).toBeVisible({ timeout: 1_500 });
    }).toPass({ timeout: 30_000 });
    const link = drawer.getByRole("link", { name: "Vendor Statement", exact: true });
    await drawer.getByRole("button", { name: /Billing & Statement$/ }).click();
    await expect(link).toBeVisible();
    await shot(page, "phone-menu");
    await link.click();
    await expect(page).toHaveURL(/\/billing\/vendors/);
    await expect(drawer, "the drawer closes on navigation").toBeHidden();
    await contentIn(page, tid(page, "vs-statement"), "phone 5.2");
    await noSideScroll(page, "phone 5.2");
    await shot(page, "phone-vendor-statement");

    // Tablet, both ways round, in light and dark: the pages beside the sidebar do not scroll sideways.
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((t) => localStorage.setItem("aci-theme", t), theme);
      for (const [width, height] of [[768, 1024], [1024, 768]] as const) {
        await page.setViewportSize({ width, height });
        for (const [url, marker] of [["/", "home-card-spend"], ["/fy-spend", "fy-table"], ["/billing/vendors", "vs-statement"], ["/billing/sheet", "bs-table"], ["/settings", "ds-rate-form"]] as const) {
          const what = `${url} ${theme} ${width}x${height}`;
          await page.goto(url);
          await contentIn(page, tid(page, marker), what);
          if (theme === "dark") await expect(page.locator("html"), what).toHaveClass(DARK_CLASS);
          else await expect(page.locator("html"), what).not.toHaveClass(DARK_CLASS);
          await noSideScroll(page, what);
        }
        await shot(page, `tablet-${theme}-${width}`);
      }
    }
  } finally {
    await page.setViewportSize({ width: 1280, height: 900 });
    await resetTheme(page);
  }
});
