import path from "node:path";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { clientFile, hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { atlBrands, readAtl, readAtlTitle } from "../src/lib/ingest/readers/atl";
import { readBillboard } from "../src/lib/ingest/readers/billboard";
import { readBilling } from "../src/lib/ingest/readers/billing";
import { readChannel } from "../src/lib/ingest/readers/channel";
import { readDigital } from "../src/lib/ingest/readers/digital";
import { readFy } from "../src/lib/ingest/readers/fy";
import { xstr } from "../src/lib/ingest/cells";
import { suggestAtlCategory, suggestOwnBrands } from "../src/lib/ingest/suggestions";
import { normName } from "../src/lib/names-normal";
import { E2E_ADMIN } from "../e2e/admin-credentials";
import {
  addAtlCategory, addBusinessesAsNew, card, chooseBusiness, escapeRegExp, fileOf, historyRows, pickBusiness, publishBtn, ready,
  settled, uploadToCard, XLSX_TYPE,
} from "../e2e/helpers";

// Phase 3 live demo (npm run demo:phase3): the whole Phase 3 walk from an EMPTY store, slowly, with a caption at every
// step so Sadril (and the client, on video) can follow it. Same checks as e2e/phase3-walk.spec.ts, in the order a new
// admin meets them: empty pages, sign in, each of his files uploaded on its card, every page, then a viewer.
// Expected numbers are his workbook cells or plain sums over the readers' rows, worked out here, never by the pages'
// builders. The store is a fresh temp folder each run (playwright.demo3.config.ts), so nothing is put back.

/** Seconds each caption stays before the next action (DEMO_PACE, default 3). */
const PACE = Math.max(0, Number(process.env.DEMO_PACE ?? 3) || 0) * 1000;
const STEPS = 16;

const FY = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
const CALENDAR = "All_Activity_Calender_FY_26-27.xlsx";
const CHANNEL = "Channel_Cost_26-27_Nov26_Updated_V5_11.11.26.xlsx";
const BILLING = "Dashboard_Media_Final_Fixed_26th_October_2026.xlsx";
const BILLBOARD = "Billboard_Billing_Status_Updated_10th_Nov26.xlsx";
/** His ATL files 1, 2, 7 and 12. */
const ATL_FILES = [
  "atl/1._2026_Dash_Board_-_Savlon_Soap_-_Oct26.xlsx",
  "atl/2._2026_Dash_Board_-_Septex_-_Oct26.xlsx",
  "atl/7._2026_Dash_Board_-_Freedom-_Oct26.xlsx",
  "atl/12._2026_Dash_Board_-_Salt_-_Oct26.xlsx",
];
const DIGITAL = [
  ["Toiletries_Business_Digital_Media_Data_FY_26-27.xlsx", "toiletries", "Toiletries"],
  ["Hygiene_Business.xlsx", "hygiene", "Hygiene"],
  ["Salt_Business.xlsx", "salt", "Salt"],
] as const;
const HYGIENE = "Hygiene";
const TOILETRIES = "Toiletries";
const ALL = "All businesses";
/** The business for an ATL file that suggests none (his "Others"), as e2e/atl.spec.ts picks it. */
const OTHERS = "Others";
/** The cell Manual Entry edits: Savlon Soap's TV spend in Jul'26 (his FY file), plus one BDT Mn. */
const EDIT = { biz: TOILETRIES, brand: "Savlon Soap", med: "TV", month: 0, label: "Jul'26", add: 1 };
/** BDT per USD on a fresh store, and the rate the demo tries. */
const START_RATE = "123";
const NEW_RATE = 110;
const FY_MONTHS = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun"];
const DATA_SOURCES = ["atl", "digital", "fy", "channel", "billing", "calendar", "billboard"];

const sumOf = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : 0);
/** BDT Mn with 2 decimals and en-US grouping, written out here so the demo does not lean on the page's helper. */
const mnFigure = (n: number) => { const t = n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return /^-[0.,]+$/.test(t) ? t.slice(1) : t; };
const mn = (n: number) => `${mnFigure(n)} BDT Mn`;
const whole = (n: number) => { const r = Math.round(n); return (r === 0 ? 0 : r).toLocaleString("en-US"); };
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const count = (n: number) => n.toLocaleString("en-US");
const parseFigure = (t: string) => Number(t.replace(/[^0-9.-]/g, ""));

// ---- Captions ----

/**
 * Keeps the caption pill on every document of the tab: the text lives in sessionStorage, and a timer puts the pill back
 * after a reload, a full navigation or a client navigation that re-renders the body. pointer-events:none, so a click
 * under it reaches the page; at the bottom centre, so it never hides the top bar.
 */
function captionKeeper() {
  const paint = () => {
    let text: string | null = null;
    let bad = false;
    try {
      text = sessionStorage.getItem("demo-caption");
      bad = sessionStorage.getItem("demo-caption-bad") === "1";
    } catch {
      return;
    }
    if (!text || !document.body) return;
    let el = document.getElementById("demo-caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "demo-caption";
      el.setAttribute("aria-hidden", "true");
      el.setAttribute("style", "position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:2147483647;color:#fff;padding:10px 18px;border-radius:999px;font:600 15px/1.35 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);pointer-events:none;max-width:min(90vw,1100px);width:max-content;text-align:center");
      document.body.appendChild(el);
    }
    if (el.textContent !== text) el.textContent = text;
    el.style.background = bad ? "#c0262d" : "#5b4fe9";
  };
  setInterval(paint, 200);
  document.addEventListener("DOMContentLoaded", paint);
}

let stepNo = 0;
const label = (text: string) => `Step ${stepNo} of ${STEPS} · ${text}`;

/** Writes the caption into the tab (retried: a navigation can replace the document mid-call). */
const paintCaption = async (page: Page, text: string, bad: boolean) => {
  await expect(async () => {
    await page.evaluate(([t, b]) => {
      sessionStorage.setItem("demo-caption", t);
      sessionStorage.setItem("demo-caption-bad", b ? "1" : "0");
      const el = document.getElementById("demo-caption");
      if (el) { el.textContent = t; el.style.background = b ? "#c0262d" : "#5b4fe9"; }
    }, [text, bad] as const);
  }).toPass({ timeout: 15_000 });
};

/** Shows what is happening now and what to look for, prints it, and leaves it up for DEMO_PACE seconds. */
async function caption(page: Page, text: string) {
  const t = label(text);
  console.log(`▶ ${t}`);
  await paintCaption(page, t, false);
  // The pill is on screen with this text, in the bottom half, so it never covers the top bar.
  const pill = page.locator("#demo-caption");
  await expect(pill).toHaveText(t);
  await expect(pill).toBeInViewport();
  const box = (await pill.boundingBox())!;
  expect(box.y, "the caption sits below the top bar").toBeGreaterThan(page.viewportSize()!.height / 2);
  if (PACE) await page.waitForTimeout(PACE);
}

/** A walk step: sets the counter for its captions. */
const step = (page: Page, n: number, title: string, body: () => Promise<void>) =>
  test.step(`${n}. ${title}`, async () => {
    stepNo = n;
    await caption(page, title);
    await body();
  });

/** "Expected 129.96 here, saw 128.96" from a failed expect, or its first line. */
const failText = (e: unknown) => {
  const msg = (e instanceof Error ? e.message : String(e)).replace(/\u001b\[[0-9;]*m/g, "");
  const lines = msg.split("\n").map((l) => l.trim()).filter(Boolean);
  const exp = lines.find((l) => /^Expected( string| pattern| value)?:/.test(l))?.replace(/^Expected[^:]*:\s*/, "");
  const got = lines.find((l) => /^Received( string| value)?:/.test(l))?.replace(/^Received[^:]*:\s*/, "");
  const what = lines[0].length > 160 ? `${lines[0].slice(0, 160)}…` : lines[0];
  return exp ? `${what} · Expected ${exp} here, saw ${got ?? "nothing"}` : what;
};

// ---- Page helpers (as in e2e/phase3-walk.spec.ts) ----

/** A test id on the page shown now (the router keeps visited pages in the DOM, hidden). */
const tid = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true });
const visibleText = (page: Page, text: string | RegExp) => page.getByText(text, typeof text === "string" ? { exact: true } : undefined).filter({ visible: true });

/** The page's real content is in: the marker, no loading skeleton, one page title, and the top bar's corner. */
const contentIn = async (page: Page, marker: Locator, what: string) => {
  await expect(marker.first(), `${what}: its content`).toBeVisible();
  await expect(page.getByRole("status", { name: /^Loading/ }), `${what}: no loading skeleton`).toHaveCount(0);
  await expect(page.locator("main h1").filter({ visible: true }), `${what}: one page title`).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Sign out" }).or(page.getByRole("link", { name: "Login", exact: true })).first(), `${what}: the top bar's corner`).toBeVisible();
};
const noSideScroll = async (page: Page, what: string) => {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw, `${what}: no page sideways scroll (scrollWidth ${sw}, clientWidth ${cw})`).toBeLessThanOrEqual(cw);
};
const statValue = (statCard: Locator) => statCard.locator("p").nth(1);
const businessShown = async (page: Page, name: string) => {
  const buttons = page.getByRole("group", { name: "Business" });
  if (await buttons.count()) return expect(buttons.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
  return expect(page.getByRole("button", { name: `Business: ${name}` })).toBeVisible();
};
const mainNav = (page: Page) => page.getByRole("navigation", { name: "Main" });
/** Opens a page from the sidebar, opening its group first (a click before hydration is lost, so it retries). */
const viaSidebar = async (page: Page, group: string | null, name: string) => {
  const link = mainNav(page).getByRole("link", { name, exact: true });
  if (group) {
    await expect(async () => {
      if (!(await link.isVisible())) await mainNav(page).getByRole("button", { name: new RegExp(`${escapeRegExp(group)}$`) }).click();
      await expect(link).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
  }
  const href = (await link.getAttribute("href"))!;
  await link.click();
  await expect(page, `${name}: its address`).toHaveURL((url) => (href === "/" ? url.pathname === "/" : `${url.pathname}${url.search}`.startsWith(href)));
  await expect(link, `${name}: the sidebar marks it`).toHaveAttribute("aria-current", "page");
};
const DARK_CLASS = /(^|\s)dark(\s|$)/;
const toggleTheme = async (page: Page, to: "dark" | "light") => {
  const name = to === "dark" ? "Dark mode" : "Light mode";
  await expect(async () => {
    await tid(page, "topbar-actions").getByRole("button", { name, exact: true }).click();
    if (to === "dark") await expect(page.locator("html")).toHaveClass(DARK_CLASS, { timeout: 2_000 });
    else await expect(page.locator("html")).not.toHaveClass(DARK_CLASS, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
};
const saveRate = async (page: Page, rate: string) => {
  const form = tid(page, "ds-rate-form");
  await expect(async () => {
    await form.getByLabel("BDT per 1 USD").fill(rate);
    await form.getByRole("button", { name: "Save rate" }).click();
    await expect(form.getByText(`Saved. Digital spend now uses BDT ${rate} per USD.`)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
};
/** Publishes the open dialog's files and waits for the toast. */
const publish = async (page: Page, toast: RegExp) => {
  await expect(publishBtn(page)).toBeEnabled();
  await publishBtn(page).click();
  await expect(page.getByText(toast).first()).toBeVisible({ timeout: 120_000 });
};

/** Upload History's rows as their cells' text (When, Type, What, File, Rows, Status, actions). */
const HISTORY_KEY_CELLS = 5;
const historyTexts = (rows: Locator) =>
  rows.evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll("td")].map((td) => (td.textContent ?? "").trim())));
/** Restores the FY version that was in use, found by its own cells, never by its place in the list. */
const restoreFyInUse = async (page: Page, was: { index: number; cells: string[] }) => {
  const rows = await historyRows(page);
  await expect(rows.first()).toBeVisible();
  const texts = await historyTexts(rows);
  const same = (t: string[]) => JSON.stringify(t.slice(0, HISTORY_KEY_CELLS)) === JSON.stringify(was.cells);
  const at = texts.findIndex((t, i) => i >= was.index && same(t));
  expect(at, "the FY version that was in use is still in Upload History").toBeGreaterThanOrEqual(0);
  const row = rows.nth(at);
  await caption(page, "6.3 Upload History: Restore the uploaded FY file (the Manual edit sits on top)");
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
};
const fyFirstCells = (page: Page) =>
  tid(page, "fy-table").locator("tbody tr").evaluateAll((trs) => trs.map((tr) => (tr.querySelector("td")?.textContent ?? "").trim()));
const fyGroupFytd = (page: Page, business: string) =>
  tid(page, "fy-table").locator("tbody tr").filter({ has: page.locator("td:first-child", { hasText: new RegExp(`^${escapeRegExp(business)} total$`) }) }).locator("td").nth(13);

// ---- His files, read here: the oracles ----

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
  return {
    fytd: cell(15), month: cell(3 + reported - 1), reported, hygiene: fytdOf((r) => r.biz === HYGIENE), toiletries: fytdOf((r) => r.biz === TOILETRIES),
    editCell: edited!.m[EDIT.month] ?? 0,
  };
}

/** His four ATL files: titles, the business each goes under, and Savlon Soap's month before its latest on air. */
function hisAtl() {
  const files = ATL_FILES.map((rel) => {
    const wb = openWorkbook(new Uint8Array(clientFile(rel)));
    const title = readAtlTitle(wb);
    const business = suggestAtlCategory(title)?.business ?? OTHERS;
    return { rel, name: path.basename(rel), wb, title, business, fileNo: Number(path.basename(rel).match(/^\s*(\d+)/)![1]) };
  });
  // The decided order: by business (A to Z), then the file's leading number.
  const order = [...files].sort((a, b) => a.business.localeCompare(b.business) || a.fileNo - b.fileNo).map((f) => f.title);
  const soap = files[0];
  const own = new Set(suggestOwnBrands(soap.title, atlBrands(soap.wb)).map(normName));
  const data = readAtl(soap.wb, { fileName: soap.name, atlCategory: { slug: "x", name: soap.title, business: soap.business, ownBrands: [...own] } }).data;
  const onAir = Object.keys(data.months).sort().filter((m) => data.months[m].some((r) => own.has(normName(r.b)) && (r.grp > 0 || r.sp > 0)));
  const prev = onAir.at(-2)!;
  const prevGrp = sumOf(data.months[prev].filter((r) => own.has(normName(r.b))).map((r) => r.grp));
  return { files, order, soapTitle: soap.title, prev, prevGrp };
}

function hisDigital() {
  const books = DIGITAL.map(([file, slug, name]) => readDigital(openWorkbook(new Uint8Array(clientFile(file))), { fileName: file, business: { slug, name }, now: new Date() }).data);
  const ads = books.flatMap((d, i) => d.dig.map((o) => ({ ...o, biz: DIGITAL[i][2] as string })));
  const inf = ads.filter((o) => /influenc/i.test(o.content ?? ""));
  const hygiene = ads.filter((o) => o.biz === HYGIENE);
  const toiletries = ads.filter((o) => o.biz === TOILETRIES);
  const month = toiletries.map((o) => o.m).filter((m): m is string => !!m).sort().at(-1)!;
  const [y, mo] = month.split("-");
  const monthLabel = `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(mo) - 1]}'${y.slice(2)}`;
  return {
    allUsd: sumOf(ads.map((o) => o.spend ?? 0)), ads: ads.length, metaRows: sumOf(books.map((d) => d.raw.Meta.length)),
    hygieneUsd: sumOf(hygiene.map((o) => o.spend ?? 0)), hygieneAds: hygiene.length,
    infUsd: sumOf(inf.map((o) => o.spend ?? 0)), infPosts: inf.length,
    latest: { label: monthLabel, usd: sumOf(toiletries.filter((o) => o.m === month).map((o) => o.spend ?? 0)) },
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
  return { total, sheetText: total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 3 }) };
}

function hisChannel() {
  const data = readChannel(openWorkbook(new Uint8Array(clientFile(CHANNEL)))).data;
  const fytd = (key: "elec" | "dig" | "press") => {
    const rows = data[key].rows;
    let k = 0;
    for (let i = 0; i < 12; i++) if (rows.some((r) => r.m[i] !== 0)) k = i + 1;
    return sumOf(rows.map((r) => sumOf(r.m.slice(0, k))));
  };
  const elec = data.elec.rows;
  return { elec: fytd("elec"), dig: fytd("dig"), press: fytd("press"), elecRows: elec.length, elecWithSpend: elec.filter((r) => r.m.some((x) => x !== 0)).length };
}

function hisBilling() {
  const bl = readBilling(openWorkbook(new Uint8Array(clientFile(BILLING)))).data.bl;
  const text = (v: unknown) => (v == null ? "" : String(v));
  const fyOf = (m: string) => (Number(m.slice(5, 7)) >= 7 ? Number(m.slice(0, 4)) : Number(m.slice(0, 4)) - 1);
  const newestFy = Math.max(...bl.flatMap((l) => (typeof l[4] === "string" && l[4] ? [fyOf(l[4])] : [])));
  const inFy = bl.filter((l) => typeof l[4] === "string" && l[4] && fyOf(l[4]) === newestFy);
  const bills = readBillboard(openWorkbook(new Uint8Array(clientFile(BILLBOARD)), { styles: true })).data.rows;
  return {
    poAll: sumOf(bl.map((l) => num(l[9]))),
    vendorPo: (vendor: string) => sumOf(inFy.filter((l) => text(l[0]) === vendor).map((l) => num(l[9]))),
    bills: bills.length, openBills: bills.filter((b) => b.status !== "Payment Done").length,
  };
}

// ---- The walk ----

test.use({ storageState: { cookies: [], origins: [] } });

test("Phase 3 live demo: from an empty store, every Phase 3 page, as the admin and then a viewer", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  const fy = hisFy();
  const atl = hisAtl();
  const dig = hisDigital();
  const cal = hisCalendarOct();
  const ch = hisChannel();
  const bill = hisBilling();
  // Positive controls: each narrower figure is a real, smaller part of the whole.
  expect(fy.reported).toBeGreaterThan(0);
  expect(fy.hygiene).toBeGreaterThan(0);
  expect(fy.hygiene).toBeLessThan(fy.fytd);
  expect(fy.editCell, "the edited cell is reported spend").toBeGreaterThan(0);
  expect(dig.metaRows, "more Meta rows than one page, so Show all has work to do").toBeGreaterThan(50);
  expect(ch.elecWithSpend).toBeLessThan(ch.elecRows);

  await page.context().addInitScript(captionKeeper);
  await page.setViewportSize({ width: 1440, height: 900 });
  const cardOf = (id: string) => tid(page, `home-card-${id}`);
  const grandFytd = () => tid(page, "fy-grand-total").locator("td").nth(13);
  const monthLabel = `${FY_MONTHS[fy.reported - 1]}'`;

  try {
    await page.goto("/");
    await step(page, 1, "Empty store, signed out: what a viewer sees before any file is uploaded", async () => {
      await contentIn(page, visibleText(page, "No data yet"), "Home empty");
      await expect(visibleText(page, "This page needs the CB Media Spent Report file.")).toBeVisible();
      await expect(visibleText(page, "Not uploaded yet. The admin uploads it in Data Entry.")).toBeVisible();
      await expect(page.getByRole("link", { name: "Upload it" })).toHaveCount(0);
      await caption(page, "Home with no data: it asks for the CB Media Spent Report, and a viewer gets no upload link");
      for (const [group, name, code, needs] of [
        ["Campaign Performance", "ATL Media Performance", "2.1", "This page needs the ATL (TV) category file."],
        ["Media Spend", "Monthly Activity Calendar", "3.1", "This page needs the All Activity Calendar file."],
        ["Billing & Statement", "OOH Media Bill Details", "5.4", "This page needs the Billboard Billing Status file."],
      ] as const) {
        await viaSidebar(page, group, name);
        await contentIn(page, visibleText(page, needs), `${code} empty`);
        await caption(page, `${code} ${name}: No data yet, and it names the file it needs`);
      }
      await viaSidebar(page, "Campaign Performance", "OOH Media Performance");
      await contentIn(page, visibleText(page, "This page is being built."), "2.3");
      await expect(visibleText(page, "It will read: the Billboard master sheet")).toBeVisible();
      await caption(page, "2.3 OOH Media Performance is still being built: it will read the Billboard master sheet");
    });

    await step(page, 2, "Sign in as the admin", async () => {
      await page.getByRole("link", { name: "Login", exact: true }).click();
      await expect(page).toHaveURL(/\/sign-in/);
      await caption(page, "The sign-in page: the admin's user name and password (the password is never shown here)");
      await page.getByLabel("User name").fill(E2E_ADMIN.user);
      await page.getByLabel("Password").fill(E2E_ADMIN.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
      await expect(page).toHaveURL((url) => url.pathname === "/");
      await contentIn(page, visibleText(page, "No data yet"), "Home as admin");
      const upload = page.getByRole("link", { name: "Upload it" }).filter({ visible: true });
      await expect(upload).toBeVisible();
      await caption(page, "Signed in. Home still has no data, but now there is an 'Upload it' link");
      await upload.click();
      await expect(page).toHaveURL(/\/data-entry#card-fy$/);
      await expect(page.locator("#card-fy")).toBeInViewport();
      await caption(page, "'Upload it' opens 6.1 Upload Data at the FY spend card");

      await viaSidebar(page, "Settings", "Data Sources and USD rate");
      await contentIn(page, tid(page, "ds-rate-form"), "7.2 empty");
      for (const k of DATA_SOURCES) await expect(tid(page, `ds-row-${k}`).getByText("Nothing uploaded yet"), k).toBeVisible();
      await expect(tid(page, "ds-rate")).toHaveText(`BDT ${START_RATE} per USD`);
      await caption(page, `7.2 Data Sources: every file reads 'Nothing uploaded yet'; the USD rate is BDT ${START_RATE}`);
      await viaSidebar(page, "Settings", "My Access");
      await contentIn(page, tid(page, "ma-sections"), "7.3");
      await expect(tid(page, "ma-role").getByText("Admin", { exact: true })).toBeVisible();
      await caption(page, "7.3 My Access says Admin");
    });

    await step(page, 3, "Upload his FY spend file (CB Media Spent Report)", async () => {
      const dialog = await uploadToCard(page, "fy", [fileOf(FY)]);
      const row = dialog.getByTestId("preview-row");
      await expect(row.getByText("New business", { exact: true })).toBeVisible({ timeout: 60_000 });
      const brands = row.getByText(/\d+ brands? not on your list\./);
      await expect(brands).toBeVisible();
      const brandCount = /(\d+ brands?) not on your list/.exec((await brands.textContent())!)![1];
      await caption(page, `The check before publishing finds new businesses and ${brandCount} not on the list yet`);
      // The brands go under their businesses, so the businesses are decided first.
      await caption(page, "Add all as new: his businesses go on the list");
      await addBusinessesAsNew(page, row);
      await row.getByRole("button", { name: "Review and add" }).click();
      await caption(page, "Review and add: Tick all puts every brand of his file on the list too");
      await row.getByRole("button", { name: "Tick all" }).first().click();
      await row.getByRole("button", { name: "Done" }).first().click();
      await expect(brands).toHaveCount(0);
      await settled(page);
      await expect(ready(row)).toBeVisible();
      await caption(page, "Ready. Publish");
      await publish(page, /^Published 1 file/);
      await expect(card(page, "fy")).toContainText(`In use: ${FY} · `);
      await caption(page, "Published: the FY spend card shows his file in use");

      await viaSidebar(page, "Media Spend", "FY Media Spend");
      await contentIn(page, tid(page, "fy-table"), "3.2");
      await expect(grandFytd(), "3.2's Grand total is his Grand Total cell").toHaveText(mnFigure(fy.fytd));
      await expect(fyGroupFytd(page, TOILETRIES), "3.2's Toiletries total is the sum of his Toiletries rows").toHaveText(mnFigure(fy.toiletries));
      const groups = (await fyFirstCells(page)).filter((c) => / total$/.test(c) && c !== "Grand total");
      expect(groups.length, "3.2 groups his brands by business").toBeGreaterThan(1);
      await caption(page, `3.2 FY Media Spend: brands grouped under ${groups.length} businesses, Grand total ${mnFigure(fy.fytd)} (his file's cell)`);

      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home");
      await expect(cardOf("spend"), "Home's Spend to date").toContainText(`Spend to date${mn(fy.fytd)}`);
      await expect(cardOf("month").locator("p").first(), "the month card names his last reported month").toHaveText(new RegExp(`^${monthLabel}\\d{2} spend$`));
      await expect(cardOf("month"), "his last reported month's Grand Total cell").toContainText(mnFigure(fy.month));
      const month = (await cardOf("month").locator("p").first().textContent())!.replace(/ spend$/, "");
      const columns = tid(page, "home-chart-monthly").getByTestId("home-column");
      await expect(columns, "one column per reported month").toHaveCount(fy.reported);
      await expect(columns.first()).toContainText("Jul'");
      await expect(columns.last()).toContainText(month);
      await caption(page, `Home: Spend to date ${mnFigure(fy.fytd)}, ${month} ${mnFigure(fy.month)}, and the chart shows Jul to ${FY_MONTHS[fy.reported - 1]} only`);
    });

    await step(page, 4, "Upload his Activity Calendar file", async () => {
      const dialog = await uploadToCard(page, "calendar", [fileOf(CALENDAR)]);
      await addBusinessesAsNew(page, dialog.getByTestId("preview-row"));
      await caption(page, "The calendar file is Ready. Publish");
      await publish(page, /^Published 1 file/);

      await viaSidebar(page, "Media Spend", "Monthly Activity Calendar");
      await contentIn(page, tid(page, "calendar-gantt"), "3.1 Gantt");
      await expect(tid(page, "gantt-brand-row").first()).toBeVisible();
      await expect(tid(page, "cal-card-last")).toContainText("Oct'26 spend");
      await expect(tid(page, "cal-card-last"), "Oct'26 is his sheet's Grand Total").toContainText(mn(cal.total));
      await caption(page, `3.1 Monthly Activity Calendar: the Gantt, and Oct'26 spend ${mnFigure(cal.total)}`);
      const print = () => tid(page, "calendar-gantt").locator('[data-toggle="Print"]');
      await expect(print()).toHaveAttribute("aria-pressed", "true");
      await print().click();
      await expect(page).toHaveURL(/[?&]media=/);
      await expect(print()).toHaveAttribute("aria-pressed", "false");
      await caption(page, "Print switched off: the Print lanes leave the Gantt");
      await print().click();
      await expect(print()).toHaveAttribute("aria-pressed", "true");
      await caption(page, "Print switched back on");
      await page.getByRole("navigation", { name: "Calendar view" }).getByRole("link", { name: "Sheet view" }).click();
      await expect(page).toHaveURL(/[?&]view=sheet\b/);
      await page.getByRole("navigation", { name: "Sheet month" }).getByRole("link", { name: "Oct'26", exact: true }).click();
      await expect(page).toHaveURL(/[?&]sheet=2026-10\b/);
      await expect(tid(page, "sheet-grand-total").locator("td").last(), "Oct'26 Grand Total is his cell").toHaveText(cal.sheetText);
      await caption(page, `Sheet view, Oct'26: the Grand Total is ${cal.sheetText}, the same as his sheet`);
    });

    await step(page, 5, "Upload his Channel Cost file", async () => {
      const dialog = await uploadToCard(page, "channel", [fileOf(CHANNEL)]);
      await addBusinessesAsNew(page, dialog.getByTestId("preview-row"));
      await caption(page, "The Channel Cost file is Ready. Publish");
      await publish(page, /^Published 1 file/);

      await viaSidebar(page, "Channel Wise Spend", "Electronic Media");
      await contentIn(page, tid(page, "ch-table"), "4.1");
      await expect(tid(page, "ch-card-fytd")).toContainText(mn(ch.elec / 1e6));
      await expect(tid(page, "ch-total-row").locator("td").nth(2 + 12)).toHaveText(whole(ch.elec));
      await expect(tid(page, "ch-row")).toHaveCount(ch.elecRows);
      await caption(page, `4.1 Electronic Media: FY spend ${mnFigure(ch.elec / 1e6)} BDT Mn, all ${ch.elecRows} channels listed`);
      const rowsNav = page.getByRole("navigation", { name: "Rows shown" }).filter({ visible: true });
      await rowsNav.getByRole("link", { name: /^With spend/ }).click();
      await expect(page).toHaveURL(/rows=spend/);
      await expect(tid(page, "ch-row")).toHaveCount(ch.elecWithSpend);
      await caption(page, `With spend: only the ${ch.elecWithSpend} channels that have spend`);
      await rowsNav.getByRole("link", { name: /^All/ }).click();
      await expect(tid(page, "ch-row")).toHaveCount(ch.elecRows);
      await caption(page, "All: every channel again");
      for (const [name, code, key] of [["Digital Media", "4.2", "dig"], ["Press & Radio", "4.3", "press"]] as const) {
        await viaSidebar(page, "Channel Wise Spend", name);
        await contentIn(page, tid(page, "ch-table"), code);
        await expect(tid(page, "ch-card-fytd"), `${code} FY spend`).toContainText(mn(ch[key] / 1e6));
        await expect(tid(page, "ch-total-row").locator("td").nth(2 + 12)).toHaveText(whole(ch[key]));
        await caption(page, `${code} ${name}: FY spend ${mnFigure(ch[key] / 1e6)} BDT Mn, the sum of his rows`);
      }
    });

    await step(page, 6, "Upload ATL files 1, 2, 7 and 12 (Savlon Soap, Septex, Freedom, Salt)", async () => {
      const dialog = await uploadToCard(page, "atl", atl.files.map((f) => ({ name: f.name, mimeType: XLSX_TYPE, buffer: clientFile(f.rel) })));
      await caption(page, "Each file is a new TV category: it gets its business and our brands, then Add category");
      for (const f of atl.files) await addAtlCategory(page, dialog.getByTestId("preview-row").filter({ hasText: f.name }), OTHERS);
      await caption(page, "All four are Ready. Publish");
      await publish(page, /^Published 4 files/);

      await viaSidebar(page, "Campaign Performance", "ATL Media Performance");
      await contentIn(page, tid(page, "atl-overview"), "2.1");
      const names = new Map((await tid(page, "atl-detail").locator('select[name="cat"] option').evaluateAll((opts) => opts.map((o) => [(o as HTMLOptionElement).value, o.textContent!.trim()]))) as [string, string][]);
      const shown = (await tid(page, "atl-overview-row").evaluateAll((rs) => rs.map((r) => r.getAttribute("data-slug")!))).map((s) => names.get(s) ?? s);
      expect(shown, "2.1's overview order: by business, then file number").toEqual(atl.order);
      await caption(page, `2.1 ATL overview: ${atl.order.join(", ")} (by business, then file number)`);
      const slug = [...names].find(([, n]) => n === atl.soapTitle)![0];
      await page.locator(`[data-testid="atl-overview-row"][data-slug="${slug}"]`).filter({ visible: true }).locator("td").first().click();
      await expect(page).toHaveURL(new RegExp(`[?&]cat=${slug}(&|#|$)`));
      const detail = tid(page, "atl-detail");
      await expect(detail.getByText(`${atl.soapTitle} · TV competitive monitoring`, { exact: true })).toBeVisible();
      await caption(page, `A click on ${atl.soapTitle} opens its detail: GRP, share of voice and the competitive set`);
      await detail.getByLabel("Detail month").selectOption(atl.prev);
      await detail.getByRole("button", { name: "Show detail", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`[?&]cmonth=${atl.prev}(&|#|$)`));
      await expect(tid(page, "atl-card-grp"), "our brands' GRP that month in his file").toHaveText(new RegExp(`^GRP${whole(atl.prevGrp)}NGRP`));
      await caption(page, `An earlier month (${atl.prev}): the GRP card shows ${whole(atl.prevGrp)}, the sum of his file`);

      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home");
      await expect(tid(page, "home-atl").locator('[data-slot="card-title"]')).toHaveText(/^ATL snapshot · .+/);
      await tid(page, "home-atl").scrollIntoViewIfNeeded();
      await caption(page, "Home now has the ATL snapshot");
    });

    await step(page, 7, "Upload his 3 Digital files", async () => {
      await caption(page, "A business gets its own Digital card only after its first Digital file, so each goes on the 'Digital · another business' card");
      for (const [file, slug, name] of DIGITAL) {
        const dialog = await uploadToCard(page, "digital", [fileOf(file)]);
        const row = dialog.getByTestId("preview-row");
        const ask = row.getByText("Needs a business");
        await expect(ready(row).or(ask).first()).toBeVisible({ timeout: 60_000 });
        if (await ask.isVisible()) {
          await settled(page);
          await pickBusiness(page, `Business for ${file}`, `New business name for ${file}`, name);
        }
        await expect(row.getByText(new RegExp(`^Digital, ${name}, `))).toBeVisible();
        await expect(ready(row)).toBeVisible({ timeout: 60_000 });
        await settled(page);
        await caption(page, `${file}: the check names its business, ${name}. Publish`);
        await publish(page, new RegExp(`^Published 1 file: Digital, ${name}`));
        await expect(card(page, `digital:${slug}`)).toContainText(`Digital · ${name}`);
      }
      await caption(page, "Toiletries, Hygiene and Salt now each have their own Digital card");

      await viaSidebar(page, "Campaign Performance", "Digital Media Performance");
      await contentIn(page, tid(page, "dg-card-spend"), "2.2");
      await expect(tid(page, "dg-card-spend"), "2.2's Spend is the sum of his 3 files")
        .toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(usd(dig.allUsd))}\\s*${count(dig.ads)} ads / placements$`));
      await caption(page, `2.2 Digital Media Performance: Spend ${usd(dig.allUsd)} over ${count(dig.ads)} ads, the sum of his 3 files`);
      const form = page.locator('form[action="/digital-performance"]').filter({ visible: true });
      await form.getByLabel("Platform").selectOption("Meta");
      await form.getByRole("button", { name: "Show", exact: true }).click();
      await expect(page).toHaveURL(/[?&]platform=Meta(&|#|$)/);
      await expect(tid(page, "dg-table")).toHaveAttribute("data-platform", "Meta");
      const metaTotal = parseFigure((await tid(page, "dg-total-row").locator("td").last().textContent())!);
      expect(metaTotal).toBeGreaterThan(0);
      expect(metaTotal).toBeLessThan(dig.allUsd);
      await caption(page, "Platform Meta: the cards and the table narrow to Meta");
      const showAll = tid(page, "dg-show-all");
      await expect(showAll).toHaveText(`Show all ${count(dig.metaRows)} rows`);
      await showAll.click();
      await expect(page).toHaveURL(/[?&]all=1(&|#|$)/);
      await expect(tid(page, "dg-row")).toHaveCount(dig.metaRows);
      await caption(page, `Show all: every one of his ${count(dig.metaRows)} Meta rows`);

      await viaSidebar(page, "Campaign Performance", "Influencer Campaign Performance");
      await contentIn(page, tid(page, "inf-card-spend"), "2.4");
      await expect(tid(page, "inf-card-spend"), "his influencer USD × 123 ÷ 1e6")
        .toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(mn((dig.infUsd * Number(START_RATE)) / 1e6))}\\s*${count(dig.infPosts)} influencer posts boosted$`));
      await caption(page, `2.4 Influencer: ${count(dig.infPosts)} posts, spend ${mnFigure((dig.infUsd * Number(START_RATE)) / 1e6)} BDT Mn (USD at BDT ${START_RATE})`);

      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home");
      const digital = tid(page, "home-digital");
      await expect(digital.locator('[data-slot="card-title"]')).toHaveText(/^Digital snapshot · .+, \w{3}'\d{2}$/);
      await expect(digital.getByTestId("home-figure").first()).toHaveText(/^Spend[\d,.]+\s*BDT Mn$/);
      await digital.scrollIntoViewIfNeeded();
      await caption(page, "Home now has the Digital snapshot, in BDT Mn");
    });

    await step(page, 8, "Upload his Dashboard Media Final (billing) file", async () => {
      const dialog = await uploadToCard(page, "billing", [fileOf(BILLING)]);
      await addBusinessesAsNew(page, dialog.getByTestId("preview-row"));
      await caption(page, "The billing file is Ready. Publish");
      await publish(page, /^Published 1 file/);

      await viaSidebar(page, "Billing & Statement", "Billing Overview");
      await contentIn(page, tid(page, "bo-card-po"), "5.1");
      await page.locator('select[name="fy"]').filter({ visible: true }).selectOption("all");
      await page.getByRole("button", { name: "Show", exact: true }).filter({ visible: true }).click();
      await expect(page).toHaveURL(/[?&]fy=all\b/);
      await expect(tid(page, "bo-card-po"), "All years: every line's PO value").toContainText(mn(bill.poAll / 1e6));
      await caption(page, `5.1 Billing Overview, All years: PO value ${mnFigure(bill.poAll / 1e6)} BDT Mn`);

      await viaSidebar(page, "Billing & Statement", "Vendor Statement");
      await contentIn(page, tid(page, "vs-vendors"), "5.2");
      const other = tid(page, "vs-vendor-row").nth(1);
      const vendor = (await other.getByRole("link").textContent())!.trim();
      await other.getByRole("link").click();
      await expect(page).toHaveURL(/[?&]vendor=/);
      await expect(tid(page, "vs-statement")).toContainText(`${vendor} · statement · FY `);
      await expect(tid(page, "vs-total-row").locator("td").nth(1), "its Total PO is the sum of his lines").toHaveText(whole(bill.vendorPo(vendor)));
      await caption(page, `5.2 Vendor Statement: a click on ${vendor} shows its statement`);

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
      await expect(remarks()).toBeVisible();
      await caption(page, "5.3 Media Billing Data Sheet: open Columns and hide Remarks");
      await flipRemarks();
      await expect(remarks()).toBeHidden();
      await page.reload();
      await contentIn(page, tid(page, "bs-table"), "5.3 reloaded");
      await expect(tid(page, "bs-table").getByRole("columnheader", { name: "Location", exact: true })).toBeVisible();
      await expect(remarks(), "still hidden after a reload").toBeHidden();
      await caption(page, "After a reload Remarks is still hidden: the page remembers the choice");
      await flipRemarks();
      await expect(remarks()).toBeVisible();
      await caption(page, "Remarks turned back on");
      const shownLine = () => tid(page, "bs-table").getByText(/\d[\d,]* of [\d,]+ lines shown/);
      const totalOf = async () => parseFigure(/ of ([\d,]+) lines shown/.exec((await shownLine().textContent())!)![1]);
      const before = await totalOf();
      await page.getByLabel("Search", { exact: true }).filter({ visible: true }).fill(vendor);
      await page.getByRole("search").filter({ visible: true }).getByRole("button", { name: "Search" }).click();
      await expect(page).toHaveURL(/[?&]q=/);
      await expect.poll(totalOf, "the search narrows the lines").toBeLessThan(before);
      expect(await totalOf()).toBeGreaterThan(0);
      await caption(page, `Search '${vendor}': only the lines that mention it`);
    });

    await step(page, 9, "Upload his Billboard Billing Status file", async () => {
      const dialog = await uploadToCard(page, "billboard", [fileOf(BILLBOARD)]);
      await addBusinessesAsNew(page, dialog.getByTestId("preview-row"));
      await caption(page, "The billboard file is Ready. Publish");
      await publish(page, /^Published 1 file/);

      await viaSidebar(page, "Billing & Statement", "OOH Media Bill Details");
      await contentIn(page, tid(page, "ob-table"), "5.4");
      await page.locator('select[name="fy"]').filter({ visible: true }).selectOption("all");
      await page.getByRole("button", { name: "Show", exact: true }).filter({ visible: true }).click();
      await expect(page).toHaveURL(/[?&]fy=all\b/);
      await expect(statValue(tid(page, "ob-card-bills")), "his bills").toHaveText(String(bill.bills));
      await caption(page, `5.4 OOH Media Bill Details, All years: ${bill.bills} bills`);
      await tid(page, "ob-table").getByRole("link", { name: "Not yet paid", exact: true }).click();
      await expect(page).toHaveURL(/[?&]status=open/);
      await expect(tid(page, "ob-table"), "his bills not yet paid").toContainText(`${Math.min(bill.openBills, 60)} of ${bill.openBills} bills`);
      await caption(page, `Not yet paid: ${bill.openBills} of his bills are still open`);
    });

    await step(page, 10, "The Business filter is shared by the pages", async () => {
      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home");
      await chooseBusiness(page, HYGIENE);
      await businessShown(page, HYGIENE);
      await expect(cardOf("spend"), "Home narrows to Hygiene's FY to date").toContainText(`Spend to date${mn(fy.hygiene)}`);
      await caption(page, `Hygiene on Home: Spend to date ${mnFigure(fy.hygiene)}`);
      await viaSidebar(page, "Media Spend", "FY Media Spend");
      await contentIn(page, tid(page, "fy-table"), "3.2 Hygiene");
      await businessShown(page, HYGIENE);
      await expect(grandFytd(), "3.2's Grand total is Hygiene's sum of his rows").toHaveText(mnFigure(fy.hygiene));
      await caption(page, "3.2 remembers Hygiene");
      await viaSidebar(page, "Campaign Performance", "Digital Media Performance");
      await contentIn(page, tid(page, "dg-card-spend"), "2.2 Hygiene");
      await businessShown(page, HYGIENE);
      await expect(tid(page, "dg-card-spend"), "2.2's Spend is his Hygiene file").toHaveText(
        new RegExp(`^Spend\\s*${escapeRegExp(usd(dig.hygieneUsd))}\\s*${count(dig.hygieneAds)} ads / placements$`));
      await caption(page, `2.2 remembers it too: Hygiene's Digital spend ${usd(dig.hygieneUsd)}`);
      await chooseBusiness(page, ALL);
      await businessShown(page, ALL);
      await caption(page, "Back to All businesses");
    });

    await step(page, 11, "6.2 Manual Entry: change one FY cell, then undo it in 6.3", async () => {
      const rows = await historyRows(page);
      await expect(rows.first()).toBeVisible();
      const texts = await historyTexts(rows);
      const index = texts.findIndex((t) => t[1] === "FY spend" && t[5] === "In use");
      expect(index, "an FY version is in use").toBeGreaterThanOrEqual(0);
      const wasInUse = { index, cells: texts[index].slice(0, HISTORY_KEY_CELLS) };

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
      await caption(page, `${EDIT.brand}, ${EDIT.med} ${EDIT.label}: his cell is ${await box.inputValue()}. Add 1`);
      await box.fill(String(Math.round((fy.editCell + EDIT.add) * 1e6) / 1e6));
      await expect(section.getByText("Unsaved changes")).toBeVisible();
      await section.getByRole("button", { name: "Save & publish" }).click();
      await expect(section.getByText("All saved")).toBeVisible({ timeout: 30_000 });
      await caption(page, "Save & publish: the edit is live");

      await viaSidebar(page, "Media Spend", "FY Media Spend");
      await contentIn(page, tid(page, "fy-table"), "3.2 after the edit");
      await expect(grandFytd(), "3.2's Grand total is his cell plus 1").toHaveText(mnFigure(fy.fytd + EDIT.add));
      await caption(page, `3.2's Grand total rose by 1.00 to ${mnFigure(fy.fytd + EDIT.add)}`);
      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home after the edit");
      await expect(cardOf("spend"), "Home follows").toContainText(`Spend to date${mn(fy.fytd + EDIT.add)}`);
      await caption(page, `Home's Spend to date rose by 1.00 too: ${mnFigure(fy.fytd + EDIT.add)}`);

      const after = await historyRows(page);
      await expect(after.first()).toContainText("Manual edit");
      await expect(after.first()).toContainText("In use");
      await restoreFyInUse(page, wasInUse);
      await caption(page, "His uploaded file is In use again");
      await viaSidebar(page, "Media Spend", "FY Media Spend");
      await contentIn(page, tid(page, "fy-table"), "3.2 restored");
      await expect(grandFytd(), "3.2 is back to his cell").toHaveText(mnFigure(fy.fytd));
      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home restored");
      await expect(cardOf("spend")).toContainText(`Spend to date${mn(fy.fytd)}`);
      await caption(page, `3.2 and Home are back to ${mnFigure(fy.fytd)}`);
    });

    await step(page, 12, "7.2 USD rate: digital spend follows it", async () => {
      await viaSidebar(page, "Settings", "Data Sources and USD rate");
      await contentIn(page, tid(page, "ds-rate-form"), "7.2");
      await caption(page, `Set the rate to ${NEW_RATE}`);
      await saveRate(page, String(NEW_RATE));
      await page.reload();
      await expect(tid(page, "ds-rate")).toHaveText(`BDT ${NEW_RATE} per USD`);

      await viaSidebar(page, "Campaign Performance", "Influencer Campaign Performance");
      await contentIn(page, tid(page, "inf-card-spend"), "2.4 at 110");
      await expect(tid(page, "inf-card-spend"), "his influencer USD × 110 ÷ 1e6")
        .toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(mn((dig.infUsd * NEW_RATE) / 1e6))}\\s*${count(dig.infPosts)} influencer posts boosted$`));
      await caption(page, `2.4 at BDT ${NEW_RATE}: spend is now ${mnFigure((dig.infUsd * NEW_RATE) / 1e6)} BDT Mn`);

      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home");
      await chooseBusiness(page, TOILETRIES);
      const digital = tid(page, "home-digital");
      await expect(digital.locator('[data-slot="card-title"]')).toHaveText(`Digital snapshot · ${TOILETRIES}, ${dig.latest.label}`);
      await expect(digital.getByTestId("home-figure").first(), "his latest month's USD × 110 ÷ 1e6")
        .toHaveText(new RegExp(`^Spend${escapeRegExp(mnFigure((dig.latest.usd * NEW_RATE) / 1e6))}\\s*BDT Mn$`));
      await digital.scrollIntoViewIfNeeded();
      await caption(page, `Home, Toiletries: Digital spend ${dig.latest.label} is ${mnFigure((dig.latest.usd * NEW_RATE) / 1e6)} BDT Mn at ${NEW_RATE}`);
      await chooseBusiness(page, ALL);

      await viaSidebar(page, "Settings", "Data Sources and USD rate");
      await contentIn(page, tid(page, "ds-rate-form"), "7.2");
      await saveRate(page, START_RATE);
      await page.reload();
      await expect(tid(page, "ds-rate")).toHaveText(`BDT ${START_RATE} per USD`);
      await caption(page, `The rate is back to ${START_RATE}`);
      const day = String.raw`\d{1,2} [A-Z][a-z]{2} \d{4}`;
      for (const k of DATA_SOURCES) {
        const row = tid(page, `ds-row-${k}`);
        await expect(row.getByText("Nothing uploaded yet"), k).toHaveCount(0);
        await expect(row, `${k}: its file and date`).toContainText(new RegExp(`Now showing: .+ · ${day}`));
      }
      await caption(page, "7.2 now lists every file in use with its date");
    });

    await step(page, 13, "Dark mode", async () => {
      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home light");
      await expect(page.locator("html")).not.toHaveClass(DARK_CLASS);
      await toggleTheme(page, "dark");
      await caption(page, "The moon button: Home in dark");
      await viaSidebar(page, "Billing & Statement", "OOH Media Bill Details");
      await contentIn(page, tid(page, "ob-table"), "5.4 dark");
      await expect(page.locator("html")).toHaveClass(DARK_CLASS);
      await caption(page, "5.4 in dark");
      await viaSidebar(page, "Media Spend", "Monthly Activity Calendar");
      await contentIn(page, tid(page, "calendar-gantt"), "3.1 dark");
      await expect(page.locator("html")).toHaveClass(DARK_CLASS);
      await caption(page, "3.1 in dark");
      await toggleTheme(page, "light");
      await caption(page, "Back to light");
    });

    await step(page, 14, "Phone width (375 px)", async () => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto("/");
      await contentIn(page, tid(page, "home-card-spend"), "phone Home");
      await noSideScroll(page, "phone Home");
      await caption(page, "Home on a phone: no sideways scroll");
      const drawer = page.getByRole("dialog", { name: "Menu" });
      await expect(async () => {
        await page.getByRole("button", { name: "Menu", exact: true }).click();
        await expect(drawer).toBeVisible({ timeout: 1_500 });
      }).toPass({ timeout: 30_000 });
      const link = drawer.getByRole("link", { name: "Vendor Statement", exact: true });
      await drawer.getByRole("button", { name: /Billing & Statement$/ }).click();
      await expect(link).toBeVisible();
      await caption(page, "The Menu opens the sidebar as a drawer");
      await link.click();
      await expect(page).toHaveURL(/\/billing\/vendors/);
      await expect(drawer).toBeHidden();
      await contentIn(page, tid(page, "vs-statement"), "phone 5.2");
      await noSideScroll(page, "phone 5.2");
      await caption(page, "5.2 on a phone: the table scrolls inside its card, the page does not scroll sideways");
      await page.setViewportSize({ width: 1440, height: 900 });
      await contentIn(page, tid(page, "vs-statement"), "5.2 at 1440");
      await caption(page, "Back to 1440 px");
    });

    await step(page, 15, "Sign out: what a viewer sees", async () => {
      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(page.getByRole("link", { name: "Login", exact: true })).toBeVisible();
      for (const [name, group, marker] of [["Home", null, "home-card-spend"], ["ATL Media Performance", "Campaign Performance", "atl-overview"], ["OOH Media Bill Details", "Billing & Statement", "ob-table"]] as const) {
        await viaSidebar(page, group, name);
        await contentIn(page, tid(page, marker), `viewer ${name}`);
        await expect(page.getByRole("link", { name: "Upload it" }), `${name}: no upload link`).toHaveCount(0);
        await expect(page.locator('main a[href^="/data-entry"]'), `${name}: no link to an upload card`).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Quick actions" }), `${name}: no Quick actions`).toHaveCount(0);
        await caption(page, `Viewer: ${name} opens with his data, and there is no upload button`);
      }
      await viaSidebar(page, "Data Entry", "Upload Data");
      await contentIn(page, visibleText(page, "Only the admin can upload. Sign in to upload."), "viewer 6.1");
      await expect(page.getByRole("button", { name: "Upload Excel" })).toHaveCount(0);
      await expect(page.locator('input[type="file"]')).toHaveCount(0);
      await caption(page, "Viewer: 6.1 Upload Data has no upload, only a note to sign in");
      await viaSidebar(page, "Settings", "Data Sources and USD rate");
      await contentIn(page, tid(page, "ds-rate"), "viewer 7.2");
      await expect(tid(page, "ds-rate-form"), "no rate form").toHaveCount(0);
      await caption(page, "Viewer: 7.2 shows the rate, with no form to change it");
      await viaSidebar(page, "Settings", "My Access");
      await contentIn(page, tid(page, "ma-sections"), "viewer 7.3");
      await expect(tid(page, "ma-role").getByText("Viewer", { exact: true })).toBeVisible();
      await caption(page, "7.3 My Access says Viewer");
    });

    stepNo = 16;
    await caption(page, "Phase 3 walk finished: every page checked");
    if (PACE) await page.waitForTimeout(PACE);
  } catch (e) {
    const text = label(`Stopped: ${failText(e)}`);
    console.log(`✗ ${text}`);
    await paintCaption(page, text, true).catch(() => undefined);
    if (process.env.DEMO_PAUSE_ON_FAIL === "1") await page.pause();
    else if (process.env.DEMO_HEADLESS !== "1") await page.waitForTimeout(Math.max(PACE * 4, 10_000)).catch(() => undefined);
    throw e;
  }
});
