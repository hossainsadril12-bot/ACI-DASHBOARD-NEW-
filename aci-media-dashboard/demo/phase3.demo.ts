import path from "node:path";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { clientFile, hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { atlBrands, readAtl, readAtlTitle } from "../src/lib/ingest/readers/atl";
import { readBillboard } from "../src/lib/ingest/readers/billboard";
import { readBilling } from "../src/lib/ingest/readers/billing";
import { readCalendar } from "../src/lib/ingest/readers/calendar";
import { readChannel } from "../src/lib/ingest/readers/channel";
import { readDigital } from "../src/lib/ingest/readers/digital";
import { readFy } from "../src/lib/ingest/readers/fy";
import { readOohSites } from "../src/lib/ingest/readers/ooh-sites";
import { xstr } from "../src/lib/ingest/cells";
import { suggestAtlCategory, suggestOwnBrands } from "../src/lib/ingest/suggestions";
import { normName } from "../src/lib/names-normal";
import { E2E_ADMIN } from "../e2e/admin-credentials";
import {
  addBusinessesAsNew, atlPublish, card as uploadCard, chooseBusiness, escapeRegExp, fileOf, historyRows, pickBusiness, publishBtn, ready,
  settled, sortAtl, uploadToAtl, uploadToCard, XLSX_TYPE,
} from "../e2e/helpers";
import { runDir } from "./demo3-paths";
import { chapterLabel as chapterLabelIn, hasFigure, parseLang, textOf } from "./script/lang";
import { line } from "./script/phase3-script";
import { holdMs, loadClips, type ClipInfo } from "./video/clips";
import { Timeline } from "./video/timeline";

// Phase 3 live demo (npm run demo:phase3): the whole Phase 3 walk from an EMPTY store, slowly, in the client video's
// ten chapters (docs/spine/specs/2026-11-30-client-video-design.md). Each chapter opens with a full-screen title card;
// every caption is a line of the script (demo/script/phase3-script.ts), shown by its id in DEMO_LANG (bn, the default,
// or en: the delivered video). Same checks as
// e2e/phase3-walk.spec.ts, in the order a new admin meets them: empty pages, sign in, each of his files uploaded on its
// card, every page, working with it, then a viewer; chapter 9 shows the places in his files worth a second look.
// Expected numbers are his workbook cells or plain sums over the readers' rows, worked out here, never by the pages'
// builders, and every figure a caption speaks is checked against them. The store is a fresh temp folder each run
// (playwright.demo3.config.ts), so nothing is put back.

/** Seconds each caption stays before the next action (DEMO_PACE, default 3). */
const PACE = Math.max(0, Number(process.env.DEMO_PACE ?? 3) || 0) * 1000;
const CHAPTERS = 10;
/** The captions' language (DEMO_LANG: bn, the default, or en). The voice clips in DEMO_CLIPS_DIR must be in it too. */
const LANG = parseLang(process.env.DEMO_LANG, "bn");
/** The voice clips (demo/video/make-clips.ts) in DEMO_CLIPS_DIR: each caption then stays for its clip. Unset: PACE. */
const CLIPS_DIR = process.env.DEMO_CLIPS_DIR;
const CLIPS = CLIPS_DIR ? loadClips(CLIPS_DIR) : new Map<string, ClipInfo>();
/** When each caption and card came on screen, written to the run folder's timeline.json for the voice track. */
let timeline: Timeline | undefined;

const FY = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
const CALENDAR = "All_Activity_Calender_FY_26-27.xlsx";
const CHANNEL = "Channel_Cost_26-27_Nov26_Updated_V5_11.11.26.xlsx";
const BILLING = "Dashboard_Media_Final_Fixed_26th_October_2026.xlsx";
const BILLBOARD = "Billboard_Billing_Status_Updated_10th_Nov26.xlsx";
/** His Billboard master sheet (the OOH sites, read by 2.3 from Phase 4). Read here only, for chapter 9; never uploaded. */
const MASTER = "ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx";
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
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DATA_SOURCES = ["atl", "digital", "fy", "channel", "billing", "calendar", "billboard"];
/** Chapter 9: the months his Savlon Soap file leaves blank for Savlon Soap, and the month of Lux's high GRP. */
const SAVLON_BLANK = ["2026-07", "2026-08"];
const LUX_MONTH = "2026-08";
/** GRP above this in one month is out of the ordinary (the ATL reader's own warning line). */
const GRP_HIGH = 3000;

const sumOf = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : 0);
/** BDT Mn with 2 decimals and en-US grouping, written out here so the demo does not lean on the page's helper. */
const mnFigure = (n: number) => { const t = n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return /^-[0.,]+$/.test(t) ? t.slice(1) : t; };
const mn = (n: number) => `${mnFigure(n)} BDT Mn`;
const whole = (n: number) => { const r = Math.round(n); return (r === 0 ? 0 : r).toLocaleString("en-US"); };
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const count = (n: number) => n.toLocaleString("en-US");
const parseFigure = (t: string) => Number(t.replace(/[^0-9.-]/g, ""));
/** "2026-09" as "Sep'26". */
const ymLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]}'${ym.slice(2, 4)}`;

// ---- Captions and chapter cards ----

/**
 * Keeps the caption pill and the chapter card on every document of the tab: their text lives in sessionStorage, and a
 * timer puts them back after a reload, a full navigation or a client navigation that re-renders the body. Both are
 * pointer-events:none, so a click under them reaches the page. The pill sits at the bottom centre, so it never hides
 * the top bar; the card covers the whole viewport (navy, white text) until the next caption removes it.
 */
function captionKeeper() {
  const paint = () => {
    let text: string | null = null;
    let bad = false;
    let cardRaw: string | null = null;
    try {
      text = sessionStorage.getItem("demo-caption");
      bad = sessionStorage.getItem("demo-caption-bad") === "1";
      cardRaw = sessionStorage.getItem("demo-card");
    } catch {
      return;
    }
    if (!document.body) return;
    let cardEl = document.getElementById("demo-card");
    let c: { no: string; title: string } | null = null;
    try { c = cardRaw ? JSON.parse(cardRaw) : null; } catch { c = null; }
    if (c) {
      if (!cardEl) {
        cardEl = document.createElement("div");
        cardEl.id = "demo-card";
        cardEl.setAttribute("aria-hidden", "true");
        cardEl.setAttribute("style", "position:fixed;inset:0;z-index:2147483647;background:#0b1f3a;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;padding:0 8vw;text-align:center;pointer-events:none;font-family:'Nirmala UI','Noto Sans Bengali',system-ui,sans-serif");
        const no = document.createElement("div");
        no.id = "demo-card-no";
        no.setAttribute("style", "font-size:24px;font-weight:600;opacity:.75;letter-spacing:.02em");
        const title = document.createElement("div");
        title.id = "demo-card-title";
        title.setAttribute("style", "font-size:46px;font-weight:700;line-height:1.35;max-width:1100px");
        cardEl.append(no, title);
        document.body.appendChild(cardEl);
      }
      const no = document.getElementById("demo-card-no"), title = document.getElementById("demo-card-title");
      if (no && no.textContent !== c.no) no.textContent = c.no;
      if (title && title.textContent !== c.title) title.textContent = c.title;
    } else if (cardEl) cardEl.remove();
    if (!text) return;
    let el = document.getElementById("demo-caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "demo-caption";
      el.setAttribute("aria-hidden", "true");
      el.setAttribute("style", "position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:2147483646;color:#fff;padding:10px 18px;border-radius:999px;font:600 17px/1.4 'Nirmala UI','Noto Sans Bengali',system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);pointer-events:none;max-width:min(90vw,1100px);width:max-content;text-align:center");
      document.body.appendChild(el);
    }
    if (el.textContent !== text) el.textContent = text;
    el.style.background = bad ? "#c0262d" : "#5b4fe9";
    el.style.display = c ? "none" : "";
  };
  setInterval(paint, 200);
  document.addEventListener("DOMContentLoaded", paint);
}

let chapterNo = 0;
const chapterLabel = (n: number) => chapterLabelIn(n, LANG, CHAPTERS);

/** Writes the caption into the tab and takes any chapter card down (retried: a navigation can replace the document mid-call). */
const paintCaption = async (page: Page, text: string, bad: boolean) => {
  await expect(async () => {
    await page.evaluate(([t, b]) => {
      sessionStorage.setItem("demo-caption", t);
      sessionStorage.setItem("demo-caption-bad", b ? "1" : "0");
      sessionStorage.removeItem("demo-card");
      document.getElementById("demo-card")?.remove();
      const el = document.getElementById("demo-caption");
      if (el) { el.textContent = t; el.style.background = b ? "#c0262d" : "#5b4fe9"; el.style.display = ""; }
    }, [text, bad] as const);
  }).toPass({ timeout: 15_000 });
};

/**
 * Notes in the timeline that line `id` is on screen now, and returns when it may go: after its voice clip plus the pad
 * (DEMO_CLIPS_DIR), or after DEMO_PACE without clips. With clips, every line must have one.
 */
const shown = (id: string) => {
  const clip = CLIPS.get(id);
  if (CLIPS_DIR) expect(clip, `${id} has a voice clip in DEMO_CLIPS_DIR`).toBeDefined();
  const now = Date.now();
  timeline?.mark(id, now);
  return now + holdMs(clip, PACE);
};
const holdUntil = async (page: Page, until: number) => {
  const ms = until - Date.now();
  if (ms > 0) await page.waitForTimeout(ms);
};

/**
 * Shows script line `id` in the caption pill, after its chapter label ("Chapter N / 10"), and leaves it up for its clip
 * (or DEMO_PACE). Each of `figures` (worked out from his files) must stand in the line's DEMO_LANG text as a whole token
 * ("26" does not count inside "Oct'26"), so a caption never speaks a number the run did not check.
 */
async function say(page: Page, id: string, ...figures: string[]) {
  const l = line(id);
  const text = textOf(l, LANG);
  expect(l.kind, `${id} is a caption line`).toBe("line");
  expect(l.chapter, `${id} comes in chapter order`).toBeGreaterThanOrEqual(chapterNo);
  for (const f of figures) expect(hasFigure(text, f), `${id} (${LANG}) says ${f}, as his file has it`).toBe(true);
  chapterNo = l.chapter;
  const t = `${chapterLabel(l.chapter)} · ${text}`;
  console.log(`▶ [${id}] ${t}`);
  await paintCaption(page, t, false);
  await expect(page.locator("#demo-card"), "the chapter card is down").toHaveCount(0);
  // The pill is on screen with this text, in the bottom half, so it never covers the top bar.
  const pill = page.locator("#demo-caption");
  await expect(pill).toHaveText(t);
  const until = shown(id);
  await expect(pill).toBeInViewport();
  const box = (await pill.boundingBox())!;
  expect(box.y, "the caption sits below the top bar").toBeGreaterThan(page.viewportSize()!.height / 2);
  await holdUntil(page, until);
}

/** Shows script card `id` over the whole viewport: the chapter number and its title, held for its clip (or DEMO_PACE). It stays until the next `say`. */
async function card(page: Page, id: string) {
  const l = line(id);
  expect(l.kind, `${id} is a chapter card`).toBe("card");
  expect(l.chapter, `${id} opens the next chapter`).toBe(chapterNo + 1);
  chapterNo = l.chapter;
  const title = textOf(l, LANG);
  console.log(`■ [${id}] ${chapterLabel(l.chapter)} · ${title}`);
  const value = JSON.stringify({ no: chapterLabel(l.chapter), title });
  await expect(async () => {
    await page.evaluate((v) => sessionStorage.setItem("demo-card", v), value);
  }).toPass({ timeout: 15_000 });
  const overlay = page.locator("#demo-card");
  await expect(overlay.locator("#demo-card-no")).toHaveText(chapterLabel(l.chapter));
  await expect(overlay.locator("#demo-card-title")).toHaveText(title);
  const until = shown(id);
  const box = (await overlay.boundingBox())!;
  const vp = page.viewportSize()!;
  expect([box.x, box.y, box.width, box.height], "the card covers the whole viewport").toEqual([0, 0, vp.width, vp.height]);
  await holdUntil(page, until);
}

/** A chapter of the walk, as a report step. Its body opens with its card. */
const chapter = (n: number, title: string, body: () => Promise<void>) => test.step(`${n}. ${title}`, body);

/** "Expected 129.96 here, saw 128.96" from a failed expect, or its first line. */
const failText = (e: unknown) => {
  const msg = (e instanceof Error ? e.message : String(e)).replace(/\u001b\[[0-9;]*m/g, "");
  const lines = msg.split("\n").map((l) => l.trim()).filter(Boolean);
  const exp = lines.find((l) => /^Expected( string| pattern| value)?:/.test(l))?.replace(/^Expected[^:]*:\s*/, "");
  const got = lines.find((l) => /^Received( string| value)?:/.test(l))?.replace(/^Received[^:]*:\s*/, "");
  const first = lines[0] ?? "failed";
  const what = first.length > 160 ? `${first.slice(0, 160)}…` : first;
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
/** Picks "All years" on a billing page's FY filter. */
const allYears = async (page: Page) => {
  await page.locator('select[name="fy"]').filter({ visible: true }).selectOption("all");
  await page.getByRole("button", { name: "Show", exact: true }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/[?&]fy=all\b/);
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
  await say(page, "history-restore");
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
  // Chapter 9 (px-07): his Business × Media summary table under the Grand Total row, its Total row's Press cell.
  let press: number | null = null;
  for (let r = gt + 1; r <= sheet.maxRow && press === null; r++) {
    if (!/^business$/i.test(xstr(sheet.v(r, 1)))) continue;
    let pc = 0;
    for (let c = 2; c <= 10 && !pc; c++) if (/^press$/i.test(xstr(sheet.v(r, c)))) pc = c;
    expect(pc, "his summary table's Press column").toBeGreaterThan(0);
    for (let t = r + 1; t <= sheet.maxRow; t++) if (/^total$/i.test(xstr(sheet.v(t, 1)))) { press = num(sheet.v(t, pc)); break; }
  }
  expect(press, "his summary table's Press total").not.toBeNull();
  return {
    fytd: cell(15), month: cell(3 + reported - 1), reported, hygiene: fytdOf((r) => r.biz === HYGIENE), toiletries: fytdOf((r) => r.biz === TOILETRIES),
    editCell: edited!.m[EDIT.month] ?? 0,
    printRows: fytdOf((r) => r.med === "Print"), pressSummary: press!,
  };
}

/** His four ATL files: titles, the business each goes under, and Savlon Soap's months as his file has them. */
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
  const onAirIn = (m: string) => (data.months[m] ?? []).some((r) => own.has(normName(r.b)) && (r.grp > 0 || r.sp > 0));
  const onAir = Object.keys(data.months).sort().filter(onAirIn);
  const prev = onAir.at(-2)!;
  const prevGrp = sumOf(data.months[prev].filter((r) => own.has(normName(r.b))).map((r) => r.grp));
  // Chapter 9 (px-05, px-06). Lux is a competitor in this same file (his file 1, uploaded in chapter 3).
  for (const m of SAVLON_BLANK) {
    expect(data.months[m], `his Savlon Soap file has ${m}`).toBeTruthy();
    expect(onAirIn(m), `Savlon Soap has no figures in ${m}`).toBe(false);
  }
  expect(onAirIn("2026-09"), "positive control: Savlon Soap is on air in Sep'26").toBe(true);
  const luxOf = (m: string) => (data.months[m] ?? []).find((r) => /^lux\b/i.test(r.b));
  const lux = luxOf(LUX_MONTH)!;
  expect(lux, "Lux in his Savlon Soap file").toBeTruthy();
  expect(lux.grp, "Lux's GRP that month is out of the ordinary").toBeGreaterThan(GRP_HIGH);
  const luxOther = Object.keys(data.months).filter((m) => m !== LUX_MONTH).map((m) => luxOf(m)?.grp ?? 0);
  expect(Math.max(...luxOther), "positive control: Lux stays under it in every other month").toBeLessThan(GRP_HIGH);
  return { files, order, soapTitle: soap.title, prev, prevGrp, lux: { name: lux.b, grp: lux.grp } };
}

function hisDigital() {
  const books = DIGITAL.map(([file, slug, name]) => readDigital(openWorkbook(new Uint8Array(clientFile(file))), { fileName: file, business: { slug, name }, now: new Date() }).data);
  const ads = books.flatMap((d, i) => d.dig.map((o) => ({ ...o, biz: DIGITAL[i][2] as string })));
  const inf = ads.filter((o) => /influenc/i.test(o.content ?? ""));
  const hygiene = ads.filter((o) => o.biz === HYGIENE);
  const toiletries = ads.filter((o) => o.biz === TOILETRIES);
  const month = toiletries.map((o) => o.m).filter((m): m is string => !!m).sort().at(-1)!;
  return {
    allUsd: sumOf(ads.map((o) => o.spend ?? 0)), ads: ads.length, metaRows: sumOf(books.map((d) => d.raw.Meta.length)),
    hygieneUsd: sumOf(hygiene.map((o) => o.spend ?? 0)), hygieneAds: hygiene.length,
    infUsd: sumOf(inf.map((o) => o.spend ?? 0)), infPosts: inf.length,
    latest: { label: ymLabel(month), usd: sumOf(toiletries.filter((o) => o.m === month).map((o) => o.spend ?? 0)) },
  };
}

/** His calendar file: the Oct'26 sheet's Grand Total cell (the Total column), and its notes (chapter 9, px-08). */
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
  // His Oct'26 notes: the channel names, then his own footnote line "Total TV Channel: N".
  const notes = readCalendar(wb).data.months.find((m) => m.m === "2026-10")?.notes.channels ?? "";
  const [list, foot] = notes.split("\n");
  const names = list.split(",").map((s) => s.trim()).filter(Boolean);
  const footN = Number(/Total TV Channel:\s*(\d+)/i.exec(foot ?? "")?.[1]);
  expect(names.length, "his Oct'26 channel names").toBeGreaterThan(0);
  expect(footN, "his Oct'26 footnote count").toBeGreaterThan(0);
  return { total, sheetText: total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 3 }), channels: names.length, footnote: footN };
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
    poAll: sumOf(bl.map((l) => num(l[9]))), billedAll: sumOf(bl.map((l) => num(l[10]))), unbilledAll: sumOf(bl.map((l) => num(l[11]))),
    vendorPo: (vendor: string) => sumOf(inFy.filter((l) => text(l[0]) === vendor).map((l) => num(l[9]))),
    bills: bills.length, openBills: bills.filter((b) => b.status !== "Payment Done").length,
  };
}

/** Chapter 9 (px-03, px-04): his Billboard master sheet, the OOH sites file that 2.3 reads from Phase 4. */
function hisSites() {
  const sites = readOohSites(openWorkbook(new Uint8Array(clientFile(MASTER)))).data;
  const sl = (n: number) => { const s = sites.find((x) => x.sl === n); expect(s, `his SL ${n}`).toBeTruthy(); return s!; };
  const days = (s: { start: string; end: string }) => (Date.parse(s.end) - Date.parse(s.start)) / 864e5;
  const sl29 = sl(29);
  expect(num(sl29.cost), "SL 29 has no amount").toBe(0);
  expect(num(sl(28).cost), "positive control: SL 28 has its amount").toBeGreaterThan(0);
  const two = [sl(27), sl(28)];
  for (const s of two) expect(days(s), `SL ${s.sl} runs two years`).toBeGreaterThan(700);
  expect(days(sl(26)), "positive control: SL 26 runs one year").toBeLessThan(400);
  const years = [...new Set(two.flatMap((s) => [s.start.slice(0, 4), s.end.slice(0, 4)]))].sort();
  return { sl29: { location: sl29.location }, twoYears: years };
}

// ---- The walk ----

test.use({ storageState: { cookies: [], origins: [] } });

// The caption start times go next to the run's video, for the voice track (demo/video).
test.afterAll(() => timeline?.write(path.join(runDir(), "timeline.json")));

test("Phase 3 live demo: from an empty store, every Phase 3 page, as the admin and then a viewer", async ({ page }) => {
  // The recording starts with the page, which the fixture has just made.
  timeline = new Timeline(Date.now());
  test.skip(!hasClientFiles, "client files not present");
  const fy = hisFy();
  const atl = hisAtl();
  const dig = hisDigital();
  const cal = hisCalendarOct();
  const ch = hisChannel();
  const bill = hisBilling();
  const sites = hisSites();
  // Positive controls: each narrower figure is a real, smaller part of the whole.
  expect(fy.reported).toBeGreaterThan(0);
  expect(fy.hygiene).toBeGreaterThan(0);
  expect(fy.hygiene).toBeLessThan(fy.fytd);
  expect(fy.editCell, "the edited cell is reported spend").toBeGreaterThan(0);
  expect(dig.metaRows, "more Meta rows than one page, so Show all has work to do").toBeGreaterThan(50);
  expect(ch.elecWithSpend).toBeLessThan(ch.elecRows);
  // Chapter 9: each place his file disagrees with itself really does (positive controls are in the oracles).
  expect(mnFigure(fy.pressSummary), "px-07: his summary table's Press differs from his Press rows").not.toBe(mnFigure(fy.printRows));
  expect(cal.channels, "px-08: his Oct'26 list and footnote differ").not.toBe(cal.footnote);
  const unbilledGap = bill.unbilledAll - (bill.poAll - bill.billedAll);
  expect(Math.abs(unbilledGap), "px-09: his Unbilled cells differ from PO minus Bill").toBeGreaterThan(1);

  await page.context().addInitScript(captionKeeper);
  await page.setViewportSize({ width: 1440, height: 900 });
  const cardOf = (id: string) => tid(page, `home-card-${id}`);
  const grandFytd = () => tid(page, "fy-grand-total").locator("td").nth(13);
  const monthLabel = `${FY_MONTHS[fy.reported - 1]}'`;
  /** Opens 2.1's detail for his Savlon Soap category from the overview. */
  const openSoapDetail = async () => {
    await viaSidebar(page, "Campaign Performance", "ATL Media Performance");
    await contentIn(page, tid(page, "atl-overview"), "2.1");
    const names = new Map((await tid(page, "atl-detail").locator('select[name="cat"] option').evaluateAll((opts) => opts.map((o) => [(o as HTMLOptionElement).value, o.textContent!.trim()]))) as [string, string][]);
    const slug = [...names].find(([, n]) => n === atl.soapTitle)![0];
    await page.locator(`[data-testid="atl-overview-row"][data-slug="${slug}"]`).filter({ visible: true }).locator("td").first().click();
    await expect(page).toHaveURL(new RegExp(`[?&]cat=${slug}(&|#|$)`));
    const detail = tid(page, "atl-detail");
    await expect(detail.getByText(`${atl.soapTitle} · TV competitive monitoring`, { exact: true })).toBeVisible();
    return detail;
  };
  const detailMonth = async (detail: Locator, month: string) => {
    await detail.getByLabel("Detail month").selectOption(month);
    await detail.getByRole("button", { name: "Show detail", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`[?&]cmonth=${month}(&|#|$)`));
  };

  try {
    await page.goto("/");

    await chapter(1, "Intro", async () => {
      await card(page, "intro-card");
      await contentIn(page, visibleText(page, "No data yet"), "Home empty");
      await say(page, "intro-what");
      await say(page, "intro-how");
      await say(page, "intro-check");
    });

    await chapter(2, "Starting point: an empty store, then signing in", async () => {
      await card(page, "start-card");
      await contentIn(page, visibleText(page, "No data yet"), "Home empty");
      await expect(visibleText(page, "This page needs the CB Media Spent Report file.")).toBeVisible();
      await expect(visibleText(page, "Not uploaded yet. The admin uploads it in Data Entry.")).toBeVisible();
      await say(page, "home-empty");
      await expect(page.getByRole("link", { name: "Upload it" })).toHaveCount(0);
      await say(page, "home-no-upload");
      const emptyPage = async (group: string, name: string, code: string, needs: string) => {
        await viaSidebar(page, group, name);
        await contentIn(page, visibleText(page, needs), `${code} empty`);
      };
      await emptyPage("Campaign Performance", "ATL Media Performance", "2.1", "This page needs the ATL (TV) category file.");
      await say(page, "empty-2-1");
      await emptyPage("Media Spend", "Monthly Activity Calendar", "3.1", "This page needs the All Activity Calendar file.");
      await say(page, "empty-3-1");
      await emptyPage("Billing & Statement", "OOH Media Bill Details", "5.4", "This page needs the Billboard Billing Status file.");
      await say(page, "empty-5-4");
      await viaSidebar(page, "Campaign Performance", "OOH Media Performance");
      await contentIn(page, visibleText(page, "This page is being built."), "2.3");
      await expect(visibleText(page, "It will read: the Billboard master sheet")).toBeVisible();
      await say(page, "ooh-2-3-building");

      await page.getByRole("link", { name: "Login", exact: true }).click();
      await expect(page).toHaveURL(/\/sign-in/);
      await say(page, "signin-page");
      await page.getByLabel("User name").fill(E2E_ADMIN.user);
      await page.getByLabel("Password", { exact: true }).fill(E2E_ADMIN.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
      await expect(page).toHaveURL((url) => url.pathname === "/");
      await contentIn(page, visibleText(page, "No data yet"), "Home as admin");
      const upload = page.getByRole("link", { name: "Upload it" }).filter({ visible: true });
      await expect(upload).toBeVisible();
      await say(page, "signed-in");
      await upload.click();
      await expect(page).toHaveURL(/\/data-entry#card-fy$/);
      await expect(page.locator("#card-fy")).toBeInViewport();
      await say(page, "upload-it-opens");

      await viaSidebar(page, "Settings", "Data Sources and USD rate");
      await contentIn(page, tid(page, "ds-rate-form"), "7.2 empty");
      for (const k of DATA_SOURCES) await expect(tid(page, `ds-row-${k}`).getByText("Nothing uploaded yet"), k).toBeVisible();
      await expect(tid(page, "ds-rate")).toHaveText(`BDT ${START_RATE} per USD`);
      await say(page, "ds-empty", START_RATE);
      await viaSidebar(page, "Settings", "My Access");
      await contentIn(page, tid(page, "ma-sections"), "7.3");
      await expect(tid(page, "ma-role").getByText("Admin", { exact: true })).toBeVisible();
      await say(page, "my-access-admin");
    });

    await chapter(3, "His files, one by one", async () => {
      await card(page, "files-card");
      await viaSidebar(page, "Data Entry", "Upload Data");
      await say(page, "fy-upload");
      // FY spend (CB Media Spent Report)
      const fyDialog = await uploadToCard(page, "fy", [fileOf(FY)]);
      const fyRow = fyDialog.getByTestId("preview-row");
      await expect(fyRow.getByText("New business", { exact: true })).toBeVisible({ timeout: 60_000 });
      const brands = fyRow.getByText(/\d+ brands? not on your list\./);
      await expect(brands).toBeVisible();
      await say(page, "fy-check-new");
      // The brands go under their businesses, so the businesses are decided first.
      await say(page, "fy-add-all");
      await addBusinessesAsNew(page, fyRow);
      await fyRow.getByRole("button", { name: "Review and add" }).click();
      await say(page, "fy-tick-all");
      await fyRow.getByRole("button", { name: "Tick all" }).first().click();
      await fyRow.getByRole("button", { name: "Done" }).first().click();
      await expect(brands).toHaveCount(0);
      await settled(page);
      await expect(ready(fyRow)).toBeVisible();
      await say(page, "fy-ready");
      await publish(page, /^Published 1 file/);
      await expect(uploadCard(page, "fy")).toContainText(`In use: ${FY} · `);
      await say(page, "fy-published");

      await viaSidebar(page, "Media Spend", "FY Media Spend");
      await contentIn(page, tid(page, "fy-table"), "3.2");
      await expect(grandFytd(), "3.2's Grand total is his Grand Total cell").toHaveText(mnFigure(fy.fytd));
      await say(page, "fy-3-2-total", mnFigure(fy.fytd));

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
      await say(page, "fy-home", mnFigure(fy.fytd), month, mnFigure(fy.month));
      await say(page, "fy-home-chart", `Jul`, FY_MONTHS[fy.reported - 1]);

      // Calendar
      const calDialog = await uploadToCard(page, "calendar", [fileOf(CALENDAR)]);
      await addBusinessesAsNew(page, calDialog.getByTestId("preview-row"));
      await say(page, "cal-upload");
      await publish(page, /^Published 1 file/);
      await viaSidebar(page, "Media Spend", "Monthly Activity Calendar");
      await contentIn(page, tid(page, "calendar-gantt"), "3.1 Gantt");
      await expect(tid(page, "gantt-brand-row").first()).toBeVisible();
      await expect(tid(page, "cal-card-last")).toContainText("Oct'26 spend");
      await expect(tid(page, "cal-card-last"), "Oct'26 is his sheet's Grand Total").toContainText(mn(cal.total));
      await say(page, "cal-3-1", "Oct'26", mnFigure(cal.total));

      // Channel Cost
      const chDialog = await uploadToCard(page, "channel", [fileOf(CHANNEL)]);
      await addBusinessesAsNew(page, chDialog.getByTestId("preview-row"));
      await say(page, "ch-upload");
      await publish(page, /^Published 1 file/);
      await viaSidebar(page, "Channel Wise Spend", "Electronic Media");
      await contentIn(page, tid(page, "ch-table"), "4.1");
      await expect(tid(page, "ch-card-fytd")).toContainText(mn(ch.elec / 1e6));
      await expect(tid(page, "ch-total-row").locator("td").nth(2 + 12)).toHaveText(whole(ch.elec));
      await expect(tid(page, "ch-row")).toHaveCount(ch.elecRows);
      await say(page, "ch-4-1", mnFigure(ch.elec / 1e6), String(ch.elecRows));

      // ATL files 1, 2, 7 and 12
      await say(page, "atl-upload");
      const atlDialog = await uploadToAtl(page, atl.files.map((f) => ({ name: f.name, mimeType: XLSX_TYPE, buffer: clientFile(f.rel) })));
      await say(page, "atl-category");
      await sortAtl(page, atlDialog, OTHERS);
      await say(page, "atl-ready");
      await expect(atlPublish(atlDialog)).toBeEnabled();
      await atlPublish(atlDialog).click();
      await expect(page.getByText(/^Published 4 files/).first()).toBeVisible({ timeout: 120_000 });
      await viaSidebar(page, "Campaign Performance", "ATL Media Performance");
      await contentIn(page, tid(page, "atl-overview"), "2.1");
      const names = new Map((await tid(page, "atl-detail").locator('select[name="cat"] option').evaluateAll((opts) => opts.map((o) => [(o as HTMLOptionElement).value, o.textContent!.trim()]))) as [string, string][]);
      const shown = (await tid(page, "atl-overview-row").evaluateAll((rs) => rs.map((r) => r.getAttribute("data-slug")!))).map((s) => names.get(s) ?? s);
      expect(shown, "2.1's overview order: by business, then file number").toEqual(atl.order);
      await say(page, "atl-overview-order", ...atl.order);
      await say(page, "atl-overview-rule");
      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home");
      await expect(tid(page, "home-atl").locator('[data-slot="card-title"]')).toHaveText(/^ATL snapshot · .+/);
      await tid(page, "home-atl").scrollIntoViewIfNeeded();
      await say(page, "atl-home");

      // Digital: his 3 files
      await say(page, "dig-upload");
      await say(page, "dig-another-card");
      const digitalReady = async (file: string, name: string) => {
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
      };
      const digitalPublish = async (slug: string, name: string) => {
        await publish(page, new RegExp(`^Published 1 file: Digital, ${name}`));
        await expect(uploadCard(page, `digital:${slug}`)).toContainText(`Digital · ${name}`);
      };
      await digitalReady(DIGITAL[0][0], DIGITAL[0][2]);
      await say(page, "dig-toiletries", DIGITAL[0][2]);
      await digitalPublish(DIGITAL[0][1], DIGITAL[0][2]);
      await digitalReady(DIGITAL[1][0], DIGITAL[1][2]);
      await say(page, "dig-hygiene", DIGITAL[1][2]);
      await digitalPublish(DIGITAL[1][1], DIGITAL[1][2]);
      await digitalReady(DIGITAL[2][0], DIGITAL[2][2]);
      await say(page, "dig-salt", DIGITAL[2][2]);
      await digitalPublish(DIGITAL[2][1], DIGITAL[2][2]);
      await say(page, "dig-own-cards", ...DIGITAL.map((d) => d[2]));
      await viaSidebar(page, "Campaign Performance", "Digital Media Performance");
      await contentIn(page, tid(page, "dg-card-spend"), "2.2");
      await expect(tid(page, "dg-card-spend"), "2.2's Spend is the sum of his 3 files")
        .toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(usd(dig.allUsd))}\\s*${count(dig.ads)} ads / placements$`));
      await say(page, "dig-2-2", usd(dig.allUsd), count(dig.ads));
      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home");
      const digital = tid(page, "home-digital");
      await expect(digital.locator('[data-slot="card-title"]')).toHaveText(/^Digital snapshot · .+, \w{3}'\d{2}$/);
      await expect(digital.getByTestId("home-figure").first()).toHaveText(/^Spend[\d,.]+\s*BDT Mn$/);
      await digital.scrollIntoViewIfNeeded();
      await say(page, "dig-home");

      // Billing (Dashboard Media Final)
      const billDialog = await uploadToCard(page, "billing", [fileOf(BILLING)]);
      await addBusinessesAsNew(page, billDialog.getByTestId("preview-row"));
      await say(page, "bill-upload");
      await publish(page, /^Published 1 file/);
      await viaSidebar(page, "Billing & Statement", "Billing Overview");
      await contentIn(page, tid(page, "bo-card-po"), "5.1");
      await allYears(page);
      await expect(tid(page, "bo-card-po"), "All years: every line's PO value").toContainText(mn(bill.poAll / 1e6));
      await say(page, "bill-5-1", mnFigure(bill.poAll / 1e6));

      // Billboard Billing Status
      const bbDialog = await uploadToCard(page, "billboard", [fileOf(BILLBOARD)]);
      await addBusinessesAsNew(page, bbDialog.getByTestId("preview-row"));
      await say(page, "bb-upload");
      await publish(page, /^Published 1 file/);
      await viaSidebar(page, "Billing & Statement", "OOH Media Bill Details");
      await contentIn(page, tid(page, "ob-table"), "5.4");
      await allYears(page);
      await expect(statValue(tid(page, "ob-card-bills")), "his bills").toHaveText(String(bill.bills));
      await say(page, "bb-5-4", String(bill.bills));
    });

    await chapter(4, "Campaign Performance", async () => {
      await card(page, "campaign-card");
      const detail = await openSoapDetail();
      await say(page, "atl-detail-open", atl.soapTitle);
      await detailMonth(detail, atl.prev);
      await expect(tid(page, "atl-card-grp"), "our brands' GRP that month in his file").toHaveText(new RegExp(`^GRP${whole(atl.prevGrp)}NGRP`));
      await say(page, "atl-detail-month", ymLabel(atl.prev), whole(atl.prevGrp));

      await viaSidebar(page, "Campaign Performance", "Digital Media Performance");
      await contentIn(page, tid(page, "dg-card-spend"), "2.2");
      const form = page.locator('form[action="/digital-performance"]').filter({ visible: true });
      await form.getByLabel("Platform").selectOption("Meta");
      await form.getByRole("button", { name: "Show", exact: true }).click();
      await expect(page).toHaveURL(/[?&]platform=Meta(&|#|$)/);
      await expect(tid(page, "dg-table")).toHaveAttribute("data-platform", "Meta");
      const metaTotal = parseFigure((await tid(page, "dg-total-row").locator("td").last().textContent())!);
      expect(metaTotal).toBeGreaterThan(0);
      expect(metaTotal).toBeLessThan(dig.allUsd);
      await say(page, "dig-meta");
      const showAll = tid(page, "dg-show-all");
      await expect(showAll).toHaveText(`Show all ${count(dig.metaRows)} rows`);
      await showAll.click();
      await expect(page).toHaveURL(/[?&]all=1(&|#|$)/);
      await expect(tid(page, "dg-row")).toHaveCount(dig.metaRows);
      await say(page, "dig-show-all", count(dig.metaRows));

      await viaSidebar(page, "Campaign Performance", "Influencer Campaign Performance");
      await contentIn(page, tid(page, "inf-card-spend"), "2.4");
      await expect(tid(page, "inf-card-spend"), "his influencer USD × 123 ÷ 1e6")
        .toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(mn((dig.infUsd * Number(START_RATE)) / 1e6))}\\s*${count(dig.infPosts)} influencer posts boosted$`));
      await say(page, "inf-2-4", count(dig.infPosts), mnFigure((dig.infUsd * Number(START_RATE)) / 1e6), START_RATE);
    });

    await chapter(5, "Media Spend and Channel Wise Spend", async () => {
      await card(page, "spend-card");
      await viaSidebar(page, "Media Spend", "Monthly Activity Calendar");
      await contentIn(page, tid(page, "calendar-gantt"), "3.1 Gantt");
      const print = () => tid(page, "calendar-gantt").locator('[data-toggle="Print"]');
      await expect(print()).toHaveAttribute("aria-pressed", "true");
      await print().click();
      // The page link keeps the choice: every medium but Print.
      await expect(page, "3.1's link keeps Print off").toHaveURL((url) => url.searchParams.get("media") === "TV,Digital,OOH");
      await expect(print()).toHaveAttribute("aria-pressed", "false");
      await say(page, "cal-print-off");
      await print().click();
      await expect(print()).toHaveAttribute("aria-pressed", "true");
      await expect(page, "3.1's link drops the choice once every medium is on").toHaveURL((url) => !url.searchParams.has("media"));
      await say(page, "cal-print-on");
      await page.getByRole("navigation", { name: "Calendar view" }).getByRole("link", { name: "Sheet view" }).click();
      await expect(page).toHaveURL(/[?&]view=sheet\b/);
      await page.getByRole("navigation", { name: "Sheet month" }).getByRole("link", { name: "Oct'26", exact: true }).click();
      await expect(page).toHaveURL(/[?&]sheet=2026-10\b/);
      await expect(tid(page, "sheet-grand-total").locator("td").last(), "Oct'26 Grand Total is his cell").toHaveText(cal.sheetText);
      await say(page, "cal-sheet", "Oct'26", cal.sheetText);

      await viaSidebar(page, "Media Spend", "FY Media Spend");
      await contentIn(page, tid(page, "fy-table"), "3.2");
      await expect(fyGroupFytd(page, TOILETRIES), "3.2's Toiletries total is the sum of his Toiletries rows").toHaveText(mnFigure(fy.toiletries));
      const groups = (await fyFirstCells(page)).filter((c) => / total$/.test(c) && c !== "Grand total");
      expect(groups.length, "3.2 groups his brands by business").toBeGreaterThan(1);
      await say(page, "fy-3-2-groups", TOILETRIES, mnFigure(fy.toiletries));

      await viaSidebar(page, "Channel Wise Spend", "Electronic Media");
      await contentIn(page, tid(page, "ch-table"), "4.1");
      const rowsNav = page.getByRole("navigation", { name: "Rows shown" }).filter({ visible: true });
      await rowsNav.getByRole("link", { name: /^With spend/ }).click();
      await expect(page).toHaveURL(/rows=spend/);
      await expect(tid(page, "ch-row")).toHaveCount(ch.elecWithSpend);
      await say(page, "ch-with-spend", String(ch.elecWithSpend));
      await rowsNav.getByRole("link", { name: /^All/ }).click();
      await expect(tid(page, "ch-row")).toHaveCount(ch.elecRows);
      await say(page, "ch-all");
      const channelPage = async (name: string, code: string, key: "dig" | "press") => {
        await viaSidebar(page, "Channel Wise Spend", name);
        await contentIn(page, tid(page, "ch-table"), code);
        await expect(tid(page, "ch-card-fytd"), `${code} FY spend`).toContainText(mn(ch[key] / 1e6));
        await expect(tid(page, "ch-total-row").locator("td").nth(2 + 12)).toHaveText(whole(ch[key]));
      };
      await channelPage("Digital Media", "4.2", "dig");
      await say(page, "ch-4-2", mnFigure(ch.dig / 1e6));
      await channelPage("Press & Radio", "4.3", "press");
      await say(page, "ch-4-3", mnFigure(ch.press / 1e6));
    });

    await chapter(6, "Billing and Statement", async () => {
      await card(page, "billing-card");
      await viaSidebar(page, "Billing & Statement", "Vendor Statement");
      await contentIn(page, tid(page, "vs-vendors"), "5.2");
      const other = tid(page, "vs-vendor-row").nth(1);
      const vendor = (await other.getByRole("link").textContent())!.trim();
      await other.getByRole("link").click();
      await expect(page).toHaveURL(/[?&]vendor=/);
      await expect(tid(page, "vs-statement")).toContainText(`${vendor} · statement · FY `);
      await expect(tid(page, "vs-total-row").locator("td").nth(1), "its Total PO is the sum of his lines").toHaveText(whole(bill.vendorPo(vendor)));
      await say(page, "vs-5-2");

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
      await say(page, "bs-columns");
      await flipRemarks();
      await expect(remarks()).toBeHidden();
      await page.reload();
      await contentIn(page, tid(page, "bs-table"), "5.3 reloaded");
      await expect(tid(page, "bs-table").getByRole("columnheader", { name: "Location", exact: true })).toBeVisible();
      await expect(remarks(), "still hidden after a reload").toBeHidden();
      await say(page, "bs-reload");
      await flipRemarks();
      await expect(remarks()).toBeVisible();
      await say(page, "bs-remarks-back");
      const shownLine = () => tid(page, "bs-table").getByText(/\d[\d,]* of [\d,]+ lines shown/);
      const totalOf = async () => parseFigure(/ of ([\d,]+) lines shown/.exec((await shownLine().textContent())!)![1]);
      const before = await totalOf();
      await page.getByLabel("Search", { exact: true }).filter({ visible: true }).fill(vendor);
      await page.getByRole("search").filter({ visible: true }).getByRole("button", { name: "Search" }).click();
      await expect(page).toHaveURL(/[?&]q=/);
      await expect.poll(totalOf, "the search narrows the lines").toBeLessThan(before);
      expect(await totalOf()).toBeGreaterThan(0);
      await say(page, "bs-search");

      await viaSidebar(page, "Billing & Statement", "OOH Media Bill Details");
      await contentIn(page, tid(page, "ob-table"), "5.4");
      await allYears(page);
      await tid(page, "ob-table").getByRole("link", { name: "Not yet paid", exact: true }).click();
      await expect(page).toHaveURL(/[?&]status=open/);
      await expect(tid(page, "ob-table"), "his bills not yet paid").toContainText(`${Math.min(bill.openBills, 60)} of ${bill.openBills} bills`);
      await say(page, "ob-open", String(bill.openBills));
    });

    await chapter(7, "Working with it: the Business filter, a Manual Entry edit and its undo, the USD rate", async () => {
      await card(page, "work-card");
      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home");
      await chooseBusiness(page, HYGIENE);
      await businessShown(page, HYGIENE);
      await expect(cardOf("spend"), "Home narrows to Hygiene's FY to date").toContainText(`Spend to date${mn(fy.hygiene)}`);
      await say(page, "biz-hygiene-home", HYGIENE, mnFigure(fy.hygiene));
      await viaSidebar(page, "Media Spend", "FY Media Spend");
      await contentIn(page, tid(page, "fy-table"), "3.2 Hygiene");
      await businessShown(page, HYGIENE);
      await expect(grandFytd(), "3.2's Grand total is Hygiene's sum of his rows").toHaveText(mnFigure(fy.hygiene));
      await say(page, "biz-3-2", HYGIENE);
      await viaSidebar(page, "Campaign Performance", "Digital Media Performance");
      await contentIn(page, tid(page, "dg-card-spend"), "2.2 Hygiene");
      await businessShown(page, HYGIENE);
      await expect(tid(page, "dg-card-spend"), "2.2's Spend is his Hygiene file").toHaveText(
        new RegExp(`^Spend\\s*${escapeRegExp(usd(dig.hygieneUsd))}\\s*${count(dig.hygieneAds)} ads / placements$`));
      await say(page, "biz-2-2", HYGIENE, usd(dig.hygieneUsd));
      await chooseBusiness(page, ALL);
      await businessShown(page, ALL);
      await say(page, "biz-all", ALL);

      // 6.2 Manual Entry: change one FY cell, then undo it in 6.3.
      await say(page, "manual-intro");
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
      await say(page, "manual-cell", EDIT.brand, `${EDIT.med} ${EDIT.label}`, await box.inputValue());
      await box.fill(String(Math.round((fy.editCell + EDIT.add) * 1e6) / 1e6));
      await expect(section.getByText("Unsaved changes")).toBeVisible();
      await section.getByRole("button", { name: "Save & publish" }).click();
      await expect(section.getByText("All saved")).toBeVisible({ timeout: 30_000 });
      await say(page, "manual-saved");

      await viaSidebar(page, "Media Spend", "FY Media Spend");
      await contentIn(page, tid(page, "fy-table"), "3.2 after the edit");
      await expect(grandFytd(), "3.2's Grand total is his cell plus 1").toHaveText(mnFigure(fy.fytd + EDIT.add));
      await say(page, "manual-3-2", mnFigure(EDIT.add), mnFigure(fy.fytd + EDIT.add));
      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home after the edit");
      await expect(cardOf("spend"), "Home follows").toContainText(`Spend to date${mn(fy.fytd + EDIT.add)}`);
      await say(page, "manual-home", mnFigure(EDIT.add), mnFigure(fy.fytd + EDIT.add));

      const after = await historyRows(page);
      await expect(after.first()).toContainText("Manual edit");
      await expect(after.first()).toContainText("In use");
      await restoreFyInUse(page, wasInUse);
      await say(page, "history-in-use");
      await viaSidebar(page, "Media Spend", "FY Media Spend");
      await contentIn(page, tid(page, "fy-table"), "3.2 restored");
      await expect(grandFytd(), "3.2 is back to his cell").toHaveText(mnFigure(fy.fytd));
      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home restored");
      await expect(cardOf("spend")).toContainText(`Spend to date${mn(fy.fytd)}`);
      await say(page, "history-back", mnFigure(fy.fytd));

      // 7.2 USD rate: digital spend follows it.
      await viaSidebar(page, "Settings", "Data Sources and USD rate");
      await contentIn(page, tid(page, "ds-rate-form"), "7.2");
      await say(page, "rate-intro");
      await say(page, "rate-set", String(NEW_RATE));
      await saveRate(page, String(NEW_RATE));
      await page.reload();
      await expect(tid(page, "ds-rate")).toHaveText(`BDT ${NEW_RATE} per USD`);

      await viaSidebar(page, "Campaign Performance", "Influencer Campaign Performance");
      await contentIn(page, tid(page, "inf-card-spend"), "2.4 at 110");
      await expect(tid(page, "inf-card-spend"), "his influencer USD × 110 ÷ 1e6")
        .toHaveText(new RegExp(`^Spend\\s*${escapeRegExp(mn((dig.infUsd * NEW_RATE) / 1e6))}\\s*${count(dig.infPosts)} influencer posts boosted$`));
      await say(page, "rate-2-4", String(NEW_RATE), mnFigure((dig.infUsd * NEW_RATE) / 1e6));

      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home");
      await chooseBusiness(page, TOILETRIES);
      const digital = tid(page, "home-digital");
      await expect(digital.locator('[data-slot="card-title"]')).toHaveText(`Digital snapshot · ${TOILETRIES}, ${dig.latest.label}`);
      await expect(digital.getByTestId("home-figure").first(), "his latest month's USD × 110 ÷ 1e6")
        .toHaveText(new RegExp(`^Spend${escapeRegExp(mnFigure((dig.latest.usd * NEW_RATE) / 1e6))}\\s*BDT Mn$`));
      await digital.scrollIntoViewIfNeeded();
      await say(page, "rate-home", TOILETRIES, dig.latest.label, String(NEW_RATE), mnFigure((dig.latest.usd * NEW_RATE) / 1e6));
      await chooseBusiness(page, ALL);

      await viaSidebar(page, "Settings", "Data Sources and USD rate");
      await contentIn(page, tid(page, "ds-rate-form"), "7.2");
      await saveRate(page, START_RATE);
      await page.reload();
      await expect(tid(page, "ds-rate")).toHaveText(`BDT ${START_RATE} per USD`);
      await say(page, "rate-back", START_RATE);
      const day = String.raw`\d{1,2} [A-Z][a-z]{2} \d{4}`;
      for (const k of DATA_SOURCES) {
        const row = tid(page, `ds-row-${k}`);
        await expect(row.getByText("Nothing uploaded yet"), k).toHaveCount(0);
        await expect(row, `${k}: its file and date`).toContainText(new RegExp(`Now showing: .+ · ${day}`));
      }
      await say(page, "ds-all-files");
    });

    await chapter(8, "Anywhere: dark mode, phone width, and what a viewer sees", async () => {
      await card(page, "anywhere-card");
      await viaSidebar(page, null, "Home");
      await contentIn(page, cardOf("spend"), "Home light");
      await expect(page.locator("html")).not.toHaveClass(DARK_CLASS);
      await toggleTheme(page, "dark");
      await say(page, "dark-home");
      await viaSidebar(page, "Billing & Statement", "OOH Media Bill Details");
      await contentIn(page, tid(page, "ob-table"), "5.4 dark");
      await expect(page.locator("html")).toHaveClass(DARK_CLASS);
      await say(page, "dark-5-4");
      await viaSidebar(page, "Media Spend", "Monthly Activity Calendar");
      await contentIn(page, tid(page, "calendar-gantt"), "3.1 dark");
      await expect(page.locator("html")).toHaveClass(DARK_CLASS);
      await say(page, "dark-3-1");
      await toggleTheme(page, "light");
      await say(page, "light-back");

      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto("/");
      await contentIn(page, tid(page, "home-card-spend"), "phone Home");
      await noSideScroll(page, "phone Home");
      await say(page, "phone-home");
      const drawer = page.getByRole("dialog", { name: "Menu" });
      await expect(async () => {
        await page.getByRole("button", { name: "Menu", exact: true }).click();
        await expect(drawer).toBeVisible({ timeout: 1_500 });
      }).toPass({ timeout: 30_000 });
      const link = drawer.getByRole("link", { name: "Vendor Statement", exact: true });
      await drawer.getByRole("button", { name: /Billing & Statement$/ }).click();
      await expect(link).toBeVisible();
      await say(page, "phone-menu");
      await link.click();
      await expect(page).toHaveURL(/\/billing\/vendors/);
      await expect(drawer).toBeHidden();
      await contentIn(page, tid(page, "vs-statement"), "phone 5.2");
      await noSideScroll(page, "phone 5.2");
      await say(page, "phone-5-2");
      await page.setViewportSize({ width: 1440, height: 900 });
      await contentIn(page, tid(page, "vs-statement"), "5.2 at 1440");
      await say(page, "desktop-back", "1440 px");

      await say(page, "viewer-intro");
      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(page.getByRole("link", { name: "Login", exact: true })).toBeVisible();
      const viewerPage = async (name: string, group: string | null, marker: string) => {
        await viaSidebar(page, group, name);
        await contentIn(page, tid(page, marker), `viewer ${name}`);
        await expect(page.getByRole("link", { name: "Upload it" }), `${name}: no upload link`).toHaveCount(0);
        await expect(page.locator('main a[href^="/data-entry"]'), `${name}: no link to an upload card`).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Quick actions" }), `${name}: no Quick actions`).toHaveCount(0);
      };
      await viewerPage("Home", null, "home-card-spend");
      await say(page, "viewer-home");
      await viewerPage("ATL Media Performance", "Campaign Performance", "atl-overview");
      await say(page, "viewer-atl");
      await viewerPage("OOH Media Bill Details", "Billing & Statement", "ob-table");
      await say(page, "viewer-ooh");
      await viaSidebar(page, "Data Entry", "Upload Data");
      await contentIn(page, visibleText(page, "Only the admin can upload. Sign in to upload."), "viewer 6.1");
      await expect(page.getByRole("button", { name: "Upload Excel" })).toHaveCount(0);
      await expect(page.locator('input[type="file"]')).toHaveCount(0);
      await say(page, "viewer-6-1");
      await viaSidebar(page, "Settings", "Data Sources and USD rate");
      await contentIn(page, tid(page, "ds-rate"), "viewer 7.2");
      await expect(tid(page, "ds-rate-form"), "no rate form").toHaveCount(0);
      await say(page, "viewer-7-2");
      await viaSidebar(page, "Settings", "My Access");
      await contentIn(page, tid(page, "ma-sections"), "viewer 7.3");
      await expect(tid(page, "ma-role").getByText("Viewer", { exact: true })).toBeVisible();
      await say(page, "viewer-7-3");
    });

    await chapter(9, "Things to check in your files", async () => {
      await card(page, "checks-card");
      // px-03, px-04: his Billboard master sheet, which 2.3 reads from Phase 4.
      await viaSidebar(page, "Campaign Performance", "OOH Media Performance");
      await contentIn(page, visibleText(page, "This page is being built."), "2.3");
      await expect(visibleText(page, "It will read: the Billboard master sheet")).toBeVisible();
      await say(page, "checks-intro");
      await say(page, "px-03-sheet", "2.3", "Phase 4");
      await say(page, "px-03-sl29", "SL 29", sites.sl29.location);
      await say(page, "px-04-sl27-28", "SL 27", "28", ...sites.twoYears);

      // px-05, px-06: his Savlon Soap ATL file, on 2.1's detail.
      const detail = await openSoapDetail();
      await detailMonth(detail, SAVLON_BLANK[0]);
      await expect(tid(page, "atl-not-on-air"), `${ymLabel(SAVLON_BLANK[0])}: not on air`).toContainText("Not on air");
      await expect(tid(page, "atl-not-on-air")).toContainText(ymLabel(SAVLON_BLANK[0]));
      await say(page, "px-05-savlon", "Savlon Soap", ...SAVLON_BLANK.map(ymLabel), "Not on air");
      await say(page, "px-05-look");
      await detailMonth(detail, LUX_MONTH);
      const luxRow = tid(page, "atl-set-row").filter({ hasText: atl.lux.name });
      await expect(luxRow, `${atl.lux.name}'s GRP in ${ymLabel(LUX_MONTH)}`).toContainText(whole(atl.lux.grp));
      await say(page, "px-06-lux", atl.lux.name, whole(atl.lux.grp), ymLabel(LUX_MONTH));

      // px-07: his FY file's summary table against his Press rows, on 3.2.
      await viaSidebar(page, "Media Spend", "FY Media Spend");
      await contentIn(page, tid(page, "fy-table"), "3.2");
      await expect(tid(page, "fy-card-Print"), "3.2's Print card is his Press rows").toContainText(mnFigure(fy.printRows));
      await say(page, "px-07-press", mnFigure(fy.pressSummary), mnFigure(fy.printRows));
      await say(page, "px-07-rows", "3.2", mnFigure(fy.printRows));

      // px-08: his calendar's Oct'26 channel list against its footnote, on 3.1's sheet.
      await viaSidebar(page, "Media Spend", "Monthly Activity Calendar");
      await contentIn(page, tid(page, "calendar-gantt"), "3.1");
      await page.getByRole("navigation", { name: "Calendar view" }).getByRole("link", { name: "Sheet view" }).click();
      await expect(page).toHaveURL(/[?&]view=sheet\b/);
      await page.getByRole("navigation", { name: "Sheet month" }).getByRole("link", { name: "Oct'26", exact: true }).click();
      await expect(page).toHaveURL(/[?&]sheet=2026-10\b/);
      const notes = tid(page, "calendar-notes");
      await expect(notes, "3.1 lists his channel names").toContainText(`TV channels on air (${cal.channels})`);
      await notes.scrollIntoViewIfNeeded();
      await say(page, "px-08-channels", "Oct'26", String(cal.channels), `Total TV Channel: ${cal.footnote}`);
      await say(page, "px-08-page", `TV channels on air (${cal.channels})`);

      // px-09: his billing file's Unbilled cells against PO minus Bill, on 5.1.
      await viaSidebar(page, "Billing & Statement", "Billing Overview");
      await contentIn(page, tid(page, "bo-card-po"), "5.1");
      await allYears(page);
      await expect(tid(page, "bo-card-po")).toContainText(mn(bill.poAll / 1e6));
      await expect(tid(page, "bo-card-billed")).toContainText(mn(bill.billedAll / 1e6));
      await expect(tid(page, "bo-card-unbilled")).toContainText(mn(bill.unbilledAll / 1e6));
      await say(page, "px-09-billed", mnFigure(bill.poAll / 1e6), mnFigure(bill.billedAll / 1e6), mnFigure((bill.poAll - bill.billedAll) / 1e6));
      await say(page, "px-09-unbilled", mnFigure(bill.unbilledAll / 1e6), mnFigure(unbilledGap / 1e6));
      await say(page, "px-09-follow");
    });

    await chapter(10, "Closing: what comes next", async () => {
      await card(page, "close-card");
      await say(page, "close-next", "Phase 4", "OOH map");
      await say(page, "close-thanks", "Phase 3");
    });
  } catch (e) {
    const text = `${chapterLabel(chapterNo)} · Stopped: ${failText(e)}`;
    console.log(`✗ ${text}`);
    await paintCaption(page, text, true).catch(() => undefined);
    if (process.env.DEMO_PAUSE_ON_FAIL === "1") await page.pause();
    else if (process.env.DEMO_HEADLESS !== "1") await page.waitForTimeout(Math.max(PACE * 4, 10_000)).catch(() => undefined);
    throw e;
  }
});
