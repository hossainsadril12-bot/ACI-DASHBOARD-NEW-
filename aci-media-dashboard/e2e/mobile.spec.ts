import { test as base, expect, type Dialog, type Locator, type Page } from "@playwright/test";
import { clientFile, hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { readBilling } from "../src/lib/ingest/readers/billing";
import { readBillboard } from "../src/lib/ingest/readers/billboard";
import { readCalendar } from "../src/lib/ingest/readers/calendar";
import { readChannel } from "../src/lib/ingest/readers/channel";
import { readAtl, atlBrands, readAtlTitle } from "../src/lib/ingest/readers/atl";
import { readFy } from "../src/lib/ingest/readers/fy";
import { applyCatalogChanges, getCatalog } from "../src/store/catalog";
import { getActiveData, listActiveVersions, publishVersion } from "../src/store/datasets";
import { createCampaign, getPlan } from "../src/store/plan";
import { seedDigitalIfMissing } from "./digital-seed";
import { seedOohSites } from "./ooh-seed";
import { historyRows, showView } from "./helpers";
import { withE2eStore } from "./ooh-helpers";
import { ensurePlanBrand } from "./plan-seed";

// The mobile makeover (docs/spine/specs/2026-12-12-mobile-makeover-design.md) on a phone, 375 x 812, in light and then
// in dark, with his files seeded into the e2e temp store; and the same pages at 1280 x 800, where tables stay tables.
//  1. Every page: no sideways scroll, every visible control in `main` and the top bar at least 44 px tall, no visible
//     text under 12 px.
//  2. Every page with a table: rows are grid cards, labelled from the header; Show all opens the "more" fields and
//     Show less closes them; the Show all checkbox is named by its words.
//  3. 2.1 ATL: a tap on a card opens its category, a tap on Show all does not.
//  4. Manual Entry: the FY editor's cards show every input; an edit saves, shows as a Manual edit, and is undone.
//  5. 1280 x 800: real tables, no Show all.
// Every test also fails on a console error or an uncaught page error (a hydration mismatch is one).

/** Console errors and uncaught page errors, collected for every test and checked once it ends. */
const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
      await use(errors);
      expect(errors, "no console or page errors").toEqual([]);
    },
    { auto: true },
  ],
});
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

// The 20 pages of the PRD menu (nav-items.ts), plus Plan's three views on a month with a campaign, a business's own page
// and the calendar's sheet view. `table` says the page must show at least one table with rows (a floor, so test 2 can never
// pass by measuring nothing); a page without it still has any table it shows checked. `more` is the same floor for Show
// all: at least one table's first card must have it, so a page that loses it fails. On the other
// pages the first card has nothing more to show (2.4's other fields start hidden by the Columns menu: its own test is
// below), except Home, whose tables are not a floor either.
type Route = { path: string; table: boolean; more?: boolean };
const ROUTES: Route[] = [
  { path: "/", table: false },
  { path: "/atl", table: true, more: true },
  { path: "/digital-performance", table: true, more: true },
  { path: "/ooh", table: true, more: true },
  { path: "/influencer", table: true },
  { path: "/calendar", table: true },
  { path: "/calendar?view=sheet", table: true },
  { path: "/fy-spend", table: true, more: true },
  { path: "/channel/electronic", table: true, more: true },
  { path: "/channel/digital", table: true, more: true },
  { path: "/channel/press-radio", table: true, more: true },
  { path: "/billing/overview", table: true },
  { path: "/billing/vendors", table: true, more: true },
  { path: "/billing/sheet", table: true, more: true },
  { path: "/billing/ooh", table: true, more: true },
  { path: "/data-entry", table: false },
  { path: "/data-entry?tab=manual", table: true },
  { path: "/data-entry?tab=history", table: true, more: true },
  { path: "/businesses", table: true },
  { path: "/businesses/toiletries", table: true }, // fresh-store gives Toiletries its brand Lux
  { path: "/settings", table: false },
  { path: "/settings/access", table: false },
  { path: "/plan?month=2031-04", table: true, more: true },
  { path: "/plan?month=2031-04&view=calendar", table: true, more: true },
  { path: "/plan?month=2031-04&view=list", table: true, more: true },
];

// ---- His files, published straight into the e2e temp store when an earlier spec has not (as downloads.spec does). ----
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
    const have = await listActiveVersions(store);
    if (have.some((v) => v.datasetKey === datasetKey && v.label === read.label)) return;
    await publishVersion(store, { datasetKey, kind: datasetKey, label: read.label, source: "upload", summary: {}, data: read.data, file: { name: file, bytes } });
  });
}

/** Four campaigns of one brand on the same days in April 2031: bars in four lanes, and "+1 more" in the calendar. */
async function seedPlan() {
  const brandId = await ensurePlanBrand("E2E Phone Brand");
  await withE2eStore(async (store) => {
    if ((await getPlan(store, { month: "2031-04", brandId })).campaigns.length) return;
    for (let n = 1; n <= 4; n++) {
      await createCampaign(store, {
        brandId, name: `E2E Phone Campaign ${n}`, startDate: "2031-04-01", endDate: "2031-04-20", status: "planned",
        lines: [{ channel: "TV", plannedAmount: 1_000_000 }, { channel: "META", plannedAmount: 200_000 }],
      });
    }
  });
}

async function seedAll() {
  await seedPlan();
  if (!(await withE2eStore((store) => getActiveData(store, "ooh-sites")))) await seedOohSites();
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

test.beforeAll(async () => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(300_000);
  await seedAll();
});

// ---- Page helpers ----

/** The page is in: its heading, no request running, fonts loaded, and on a phone every visible table in `main` labelled
 *  as cards (Table marks it after hydration). Visible only: while a page streams in, Next can hold a hidden copy. */
async function loaded(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("main h1").filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("status", { name: /^Loading/ })).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  if ((page.viewportSize()?.width ?? 0) < 640) {
    await expect.poll(() => page.locator("main table:not([data-phone-table])").filter({ visible: true }).count(), `${path}: tables become cards`).toBe(0);
  }
}

/** Sets the theme before any page script runs (the theme provider reads aci-theme), and checks it took. */
async function useTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((t) => localStorage.setItem("aci-theme", t), theme);
  await page.emulateMedia({ colorScheme: theme });
}
async function themed(page: Page, theme: "light" | "dark") {
  if (theme === "dark") await expect(page.locator("html")).toHaveClass(/(^|\s)dark(\s|$)/);
  else await expect(page.locator("html")).not.toHaveClass(/(^|\s)dark(\s|$)/);
}

type Small = { what: string; height: number };
/** Test 1's measures, in the page:
 *  - controls: every visible `a, button, input, [role=combobox], [role=tab]` in `main` and the top bar, with its height.
 *    Left out, by rule: a visually hidden input (1 x 1, sr-only: its label is the touch target, and a FormSelect's form
 *    value input), an inline text link inside a paragraph (the WCAG 2.5.8 inline exception), and a control inside
 *    another measured control. A checkbox or radio inside a label is measured as its label.
 *  - text: every visible text node in the page whose font is under 12 px (sr-only text, clipped to 1 px, is left out). */
function measure() {
  const shown = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  };
  const clipped = (el: Element | null) => {
    for (let a = el; a; a = a.parentElement) {
      const r = a.getBoundingClientRect();
      if ((r.width <= 1 || r.height <= 1) && getComputedStyle(a).overflow !== "visible") return true;
    }
    return false;
  };
  const name = (el: Element) => `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40)}"`;
  const bar = document.querySelector('nav[aria-label="Breadcrumb"]')?.closest(".sticky");
  const roots = [document.querySelector("main"), bar].filter((r): r is Element => !!r);
  const small: { what: string; height: number }[] = [];
  let controls = 0;
  for (const root of roots) {
    for (const el of root.querySelectorAll("a, button, input, [role=combobox], [role=tab]")) {
      if (!shown(el)) continue;
      let r = el.getBoundingClientRect();
      if (el.matches("input") && r.width <= 1 && r.height <= 1) continue;
      if (el.matches("a") && el.closest("p")) continue;
      if (el.parentElement?.closest("a, button, [role=combobox], [role=tab]")) continue;
      const label = el.closest("label");
      if (label && el.matches("input[type=checkbox], input[type=radio]")) r = label.getBoundingClientRect();
      controls++;
      if (r.height < 43.5) small.push({ what: name(el), height: Math.round(r.height * 10) / 10 });
    }
  }
  const tiny: { what: string; height: number }[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.textContent ?? "").trim();
    const el = n.parentElement;
    if (!text || !el || el.closest("script, style, noscript, template") || !shown(el) || clipped(el)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 11.95) tiny.push({ what: `${el.tagName.toLowerCase()} "${text.slice(0, 40)}"`, height: size });
  }
  const sideways = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  return { controls, small, tiny, sideways };
}

/** The visible tables in `main` that have body rows (the "No rows match" body is not a row). */
const tablesOf = (page: Page) => page.locator("main table").filter({ visible: true }).filter({ has: page.locator(":scope > tbody:not([data-slot=table-search-empty]) > tr") });
const firstRow = (table: Locator) => table.locator(":scope > tbody:not([data-slot=table-search-empty]) > tr").first();
const moreShown = (row: Locator) => row.locator(':scope > [data-phone-role="more"]').filter({ visible: true });
const showAll = (scope: Locator) => scope.getByRole("checkbox", { name: "Show all", exact: true });
const showLess = (scope: Locator) => scope.getByRole("checkbox", { name: "Show less", exact: true });
/** The Show all button face a finger taps: the label around the visually hidden checkbox. */
const moreButton = (row: Locator) => row.locator(':scope > [data-slot="phone-more"] > label');

/** Opens a card's "more" fields with Show all, then closes them with Show less; the checkbox's name follows. */
async function toggleMore(row: Locator, what: string) {
  await expect(moreShown(row), `${what}: more fields start hidden`).toHaveCount(0);
  await expect(showAll(row), `${what}: Show all is named by its words`).toHaveCount(1);
  await moreButton(row).click();
  await expect(showLess(row), `${what}: the name is Show less once open`).toBeChecked();
  expect(await moreShown(row).count(), `${what}: Show all opens more fields`).toBeGreaterThan(0);
  await moreButton(row).click();
  await expect(showAll(row), `${what}: back to Show all`).not.toBeChecked();
  await expect(moreShown(row), `${what}: Show less hides them again`).toHaveCount(0);
}

// ---- Phone, light then dark ----

for (const theme of ["light", "dark"] as const) {
  test.describe(`phone 375 x 812, ${theme}`, () => {
    test.use({ viewport: { width: 375, height: 812 }, colorScheme: theme, hasTouch: true });
    test.beforeEach(async ({ page }) => {
      await useTheme(page, theme);
    });

    for (const { path, table, more } of ROUTES) {
      test(`1. ${path}: no sideways scroll, controls 44 px, text 12 px`, async ({ page }) => {
        test.setTimeout(120_000);
        await loaded(page, path);
        await themed(page, theme);
        const m = await page.evaluate(measure);
        expect(m.sideways, `${path}: scrolls sideways by ${m.sideways}px`).toBeLessThanOrEqual(0);
        expect(m.controls, `${path}: controls measured`).toBeGreaterThan(0);
        expect(m.small, `${path}: controls under 44 px`).toEqual([] as Small[]);
        expect(m.tiny, `${path}: text under 12 px`).toEqual([] as Small[]);
      });

      test(`2. ${path}: tables are labelled cards; Show all opens more, Show less hides it`, async ({ page }) => {
        test.setTimeout(120_000);
        await loaded(page, path);
        const tables = tablesOf(page);
        const count = await tables.count();
        if (table) expect(count, `${path}: a table with rows`).toBeGreaterThan(0);
        let toggled = 0;
        for (let i = 0; i < count; i++) {
          const t = tables.nth(i);
          const what = `${path} table ${i + 1}`;
          const row = firstRow(t);
          await expect(row, `${what}: the first row is a grid card`).toHaveCSS("display", "grid");
          const { labels, heads } = await t.evaluate((el, r) => ({
            labels: [...el.querySelectorAll<HTMLElement>(`:scope > tbody:not([data-slot=table-search-empty]) > tr:nth-child(${r}) > td[data-label]`)].map((c) => c.dataset.label ?? ""),
            heads: [...el.querySelectorAll("thead th")].map((h) => (h.textContent ?? "").trim().replace(/\s+/g, " ")),
          }), 1);
          const fromHeader = labels.filter((l) => heads.includes(l) || (l.includes(" · ") && l.split(" · ").every((p) => heads.includes(p))));
          expect(fromHeader.length, `${what}: a field labelled with a header's text (labels ${JSON.stringify(labels)})`).toBeGreaterThan(0);
          if (await row.getAttribute("data-phone-more") !== null) {
            await toggleMore(row, what);
            toggled++;
          }
        }
        if (more) expect(toggled, `${path}: a table whose first card has Show all`).toBeGreaterThan(0);
      });
    }

    test("3. 2.1 ATL: a tap on a card opens its category; a tap on Show all does not", async ({ page }) => {
      test.setTimeout(120_000);
      await loaded(page, "/atl");
      // A category with data in the overview's month: other specs' categories (atl-competitors, atl-upload) can sort
      // first with only a "No TV monitoring" line.
      const withData = page.getByTestId("atl-overview-row").filter({ visible: true }).filter({ has: page.getByRole("checkbox", { name: "Show all", exact: true }) });
      const slug = await withData.first().getAttribute("data-slug");
      const card = page.locator(`[data-testid="atl-overview-row"][data-slug="${slug}"]`).filter({ visible: true });
      await expect(card).toHaveCSS("display", "grid");
      const before = page.url();
      await expect(showAll(card), "the positive control below needs a Show all").toHaveCount(1);
      await moreButton(card).tap();
      await expect(showLess(card)).toBeChecked();
      expect(await moreShown(card).count(), "Show all opened the fields").toBeGreaterThan(0);
      await page.waitForTimeout(500); // a navigation would have started by now
      expect(page.url(), "Show all does not open the category").toBe(before);
      await moreButton(card).tap();
      await expect(showAll(card)).not.toBeChecked();
      expect(page.url()).toBe(before);
      await card.locator('td[data-phone-role="key"]').first().tap();
      await expect(page).toHaveURL(/[?&]cat=/);
    });

    test("4. Manual Entry: FY editor cards show every input; an edit saves as a Manual edit and is undone", async ({ page }) => {
      test.setTimeout(180_000);
      await loaded(page, "/data-entry?tab=manual");
      const fy = await showView(page, "FY media spend", "manual-fy");
      const table = fy.getByTestId("fy-table");
      await expect(table).toHaveAttribute("data-phone-table", /.*/);
      const inputs = table.locator('tbody [data-slot="input"]');
      const total = await inputs.count();
      expect(total, "FY inputs").toBeGreaterThan(0);
      const boxes = await inputs.evaluateAll((els) => els.map((e) => ({ shown: e.checkVisibility({ checkVisibilityCSS: true }), h: e.getBoundingClientRect().height })));
      expect(boxes.filter((b) => !b.shown).length, "every input on the cards is shown").toBe(0);
      for (const b of boxes) expect(b.h, "input height").toBeGreaterThanOrEqual(43.5);

      const box = inputs.first();
      const label = (await box.getAttribute("aria-label"))!;
      const was = await box.inputValue();
      const next = was === "1.234" ? "2.345" : "1.234";
      await expect(async () => {
        await box.fill(next);
        await expect(fy.getByText("Unsaved changes")).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      await fy.getByRole("button", { name: "Save & publish" }).click();
      await expect(fy.getByText("All saved")).toBeVisible({ timeout: 30_000 });
      await expect(fy.getByLabel(label, { exact: true })).toHaveValue(next);

      // The edit note: History lists it as a Manual edit, in use. Undo: Restore his FY file.
      const rows = await historyRows(page);
      await expect(rows.first()).toContainText("Manual edit");
      await expect(rows.first()).toContainText("In use");
      const upload = rows.filter({ hasText: FY_FILE }).first();
      const accept = (d: Dialog) => d.accept();
      page.on("dialog", accept);
      await expect(async () => {
        await upload.getByRole("button", { name: "Restore" }).click();
        await expect(upload).toContainText("In use", { timeout: 3_000 });
      }).toPass({ timeout: 30_000 });
      page.off("dialog", accept);
      await loaded(page, "/data-entry?tab=manual");
      const again = await showView(page, "FY media spend", "manual-fy");
      await expect(again.getByLabel(label, { exact: true })).toHaveValue(was);
    });

    test("5.3 billing sheet: every line card has Show all; the totals card has a title, also with SL hidden", async ({ page }) => {
      test.setTimeout(180_000);
      await loaded(page, "/billing/sheet");
      const table = page.getByTestId("bs-table");
      const lines = table.getByTestId("bs-row").filter({ visible: true });
      const n = await lines.count();
      expect(n, "line cards").toBeGreaterThan(0);
      await expect(lines.first()).toHaveCSS("display", "grid");
      await expect.poll(() => showAll(table.getByTestId("bs-row")).count(), "a Show all on every line card").toBe(n);
      const totals = table.getByTestId("bs-total-row");
      const title = totals.locator('[data-phone-role="title"]');
      await expect(title).toBeVisible();
      await expect(title).toContainText("Column totals");

      // Hide SL (the first column) with the Columns menu: the totals card keeps its title.
      const sl = ((await table.locator("thead th").first().textContent()) ?? "").trim();
      expect(sl, "the first heading").toBeTruthy();
      await expect(async () => {
        await page.getByTestId("bs-columns").click();
        await expect(page.getByRole("menuitemcheckbox", { name: sl, exact: true })).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      await page.getByRole("menuitemcheckbox", { name: sl, exact: true }).click();
      await page.keyboard.press("Escape");
      await expect(table.getByRole("columnheader", { name: sl, exact: true })).toHaveCount(0);
      await expect(title.filter({ visible: true })).toHaveCount(1);
      await expect(totals.locator('[data-phone-role="title"]').filter({ visible: true })).toContainText("Column totals");
    });

    test("3.1 calendar sheet: a group's Total card names its business", async ({ page }) => {
      test.setTimeout(120_000);
      await loaded(page, "/calendar?view=sheet");
      const totals = page.getByTestId("sheet-total-row").filter({ visible: true });
      expect(await totals.count(), "group Total cards").toBeGreaterThan(0);
      const title = totals.first().locator('[data-phone-role="title"]');
      await expect(title).toBeVisible();
      await expect(title).toHaveText(/^\S.* Total$/);
    });

    test("2.4 influencer: no Show all while the Columns menu hides every other field; a column ticked back brings it", async ({ page }) => {
      test.setTimeout(120_000);
      await loaded(page, "/influencer");
      const row = firstRow(page.getByTestId("inf-table"));
      await expect(row).toHaveCSS("display", "grid");
      // Content, CPV and CTR start hidden, and the card's face shows all the rest.
      await expect(moreButton(row)).toBeHidden();
      await expect(async () => {
        await page.locator("main").getByRole("button", { name: /^Columns, \d+ of \d+ shown$/ }).click();
        await expect(page.getByRole("menuitemcheckbox", { name: "Content", exact: true })).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      await page.getByRole("menuitemcheckbox", { name: "Content", exact: true }).click();
      await page.keyboard.press("Escape");
      await expect(moreButton(row)).toBeVisible();
      await toggleMore(row, "/influencer with Content");
    });
  });
}

// ---- Phone, once: how wide the edit tables' boxes are, the search's Clear button, and a tick made before hydration ----

/** Each input's width against its card's inner width (the row box less its padding and border). */
const inputFill = (row: Locator) => row.evaluate((tr) => {
  const s = getComputedStyle(tr), r = tr.getBoundingClientRect();
  const inner = r.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth);
  return { inner, inputs: [...tr.querySelectorAll<HTMLElement>('[data-slot="input"]')].map((i) => ({ name: i.getAttribute("aria-label") ?? "", width: i.getBoundingClientRect().width })) };
});

test.describe("phone 375 x 812, review checks", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("Manual Entry edit tables: every box of the Channel cost and FY cards fills the card", async ({ page }) => {
    test.setTimeout(120_000);
    await loaded(page, "/data-entry?tab=manual");
    for (const [view, section, tableId] of [["Channel cost", "manual-channel", "channel-table"], ["FY media spend", "manual-fy", "fy-table"]] as const) {
      const table = (await showView(page, view, section)).getByTestId(tableId);
      await expect(table).toHaveAttribute("data-phone-table", "");
      await expect(table).toHaveAttribute("data-phone-edit", "");
      const fill = await inputFill(table.locator("tbody tr").first());
      expect(fill.inputs.length, `${view}: its boxes`).toBeGreaterThan(1);
      for (const i of fill.inputs) expect(i.width, `${view}: ${i.name} fills the ${fill.inner}px card`).toBeGreaterThanOrEqual(fill.inner - 1);
    }
  });

  test("table search: the Clear search button is a 44 px target once a query is typed", async ({ page }) => {
    test.setTimeout(120_000);
    await loaded(page, "/fy-spend");
    const search = page.locator('main [data-slot="table-search"] input[type="search"]').filter({ visible: true }).first();
    await expect(search, "a table search on the page").toBeVisible();
    const clear = page.getByRole("button", { name: "Clear search" }).filter({ visible: true });
    // Typed until the button shows (a keystroke before hydration is lost).
    await expect(async () => {
      await search.fill("a");
      await expect(clear).toHaveCount(1, { timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    const box = await clear.boundingBox();
    expect(box, "the Clear search button has a box").not.toBeNull();
    expect(box!.height, "Clear search height").toBeGreaterThanOrEqual(43.5);
    expect(box!.width, "Clear search width").toBeGreaterThanOrEqual(43.5);
    await clear.click();
    await expect(search).toHaveValue("");
    await expect(clear).toHaveCount(0);
  });

  test("a Show all ticked before hydration (a back navigation's form restore) reads Show less once hydrated", async ({ page }) => {
    test.setTimeout(120_000);
    // Hold the page's scripts: the server's HTML is in, nothing has hydrated.
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    await page.route(/\/_next\/static\/chunks\/.+\.js/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/fy-spend", { waitUntil: "domcontentloaded" });
    const box = page.locator('main table > tbody > tr > [data-slot="phone-more"] input').first();
    await expect(box).toBeAttached({ timeout: 30_000 });
    expect(await page.locator("main table[data-phone-table]").count(), "not hydrated yet").toBe(0);
    // Tick it as the browser's form restore would, and note where it is (no marker attribute: hydration would see it).
    const at = await box.evaluate((el) => {
      (el as HTMLInputElement).checked = true;
      const tr = el.closest("tr")!, table = tr.closest("table")!;
      return { table: [...document.querySelectorAll("main table")].indexOf(table), row: [...table.querySelectorAll(":scope > tbody > tr")].indexOf(tr) };
    });
    release(); // the held scripts, and every later one, go through
    const table = page.locator("main table").nth(at.table);
    await expect(table).toHaveAttribute("data-phone-table", "", { timeout: 60_000 });
    const row = table.locator(":scope > tbody > tr").nth(at.row);
    await expect(showLess(row), "the words follow the restored tick").toBeChecked();
    expect(await moreShown(row).count(), "its fields are open").toBeGreaterThan(0);
    await moreButton(row).click();
    await expect(showAll(row)).not.toBeChecked();
    await expect(moreShown(row)).toHaveCount(0);
  });
});

// ---- Desktop: tables stay tables ----

test.describe("desktop 1280 x 800", () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  for (const { path, table } of ROUTES) {
    test(`5. ${path}: real tables, no Show all`, async ({ page }) => {
      test.setTimeout(120_000);
      await loaded(page, path);
      const tables = tablesOf(page);
      const count = await tables.count();
      if (table) expect(count, `${path}: a table with rows`).toBeGreaterThan(0);
      for (let i = 0; i < count; i++) await expect(firstRow(tables.nth(i)), `${path} table ${i + 1}`).toHaveCSS("display", "table-row");
      await expect(page.locator('[data-slot="phone-more"]').filter({ visible: true })).toHaveCount(0);
      await expect(page.locator("main table[data-phone-table]")).toHaveCount(0);
      // The hidden Show all cell ends every header row: no heading may read as a row header because of it.
      await expect(page.locator("main thead").getByRole("rowheader"), `${path}: a heading read as a row header`).toHaveCount(0);
      if (count) expect(await page.locator("main thead").getByRole("columnheader").count(), `${path}: column headers`).toBeGreaterThan(0);
    });
  }
});
