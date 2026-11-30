import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { clientFile, hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { readBilling } from "../src/lib/ingest/readers/billing";
import { readBillboard } from "../src/lib/ingest/readers/billboard";
import { addBusinessesAsNew, card, cardValueFits, chooseBusiness, fileOf, publishBtn, uploadToCard } from "./helpers";

// 5.1 to 5.4 end to end with his Dashboard Media Final and Billboard Billing Status files. Expected numbers are his
// workbook cells or plain sums over the readers' rows, worked out here, never by the pages' builders.
test.describe.configure({ mode: "serial" });
// A stuck step fails where it is instead of using up the whole test's time.
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const BILLING = "Dashboard_Media_Final_Fixed_26th_October_2026.xlsx";
const BILLBOARD = "Billboard_Billing_Status_Updated_10th_Nov26.xlsx";

const sumOf = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : 0);
/** BDT Mn with 2 decimals, as the cards print it. */
const mn = (bdt: number) => `${(bdt / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BDT Mn`;
/** Whole BDT with en-US grouping, as the statements and the 5.3 totals print it. */
const whole = (bdt: number) => { const r = Math.round(bdt); return (r === 0 ? 0 : r).toLocaleString("en-US"); };
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Screenshots for the controller, only with BL_SHOTS=1, so normal runs write no files.
const SHOTS = process.env.BL_SHOTS === "1" ? (process.env.BL_SHOTS_DIR ?? path.join(os.tmpdir(), "bl-shots")) : null;
/** The page is drawn: its title is shown and the web fonts are in, so widths and screenshots are final. */
const drawn = async (page: Page) => {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
};
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await drawn(page);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
};

/** The page does not scroll sideways. */
const noSideScroll = async (page: Page) => {
  await drawn(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
};

/** At desktop width too, the page does not scroll sideways: a wide table scrolls inside its card. */
const noDesktopSideScroll = async (page: Page, what: string) => {
  await drawn(page);
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(cw, `${what}: the 1280 viewport`).toBeGreaterThan(1200);
  expect(sw, `${what}: no page sideways scroll at 1280`).toBeLessThanOrEqual(cw);
};

/** A table's scroller shows every column: no sideways scroll inside it, and its last heading ends inside it. */
const allColumnsShown = async (page: Page, testId: string) => {
  const region = page.getByTestId(testId).getByRole("region");
  const [sw, cw] = await region.evaluate((el) => [el.scrollWidth, el.clientWidth]);
  expect(sw, `${testId}: no sideways scroll in the table`).toBeLessThanOrEqual(cw);
  const last = (await region.locator("thead th").last().boundingBox())!, box = (await region.boundingBox())!;
  expect(last.x + last.width, `${testId}: the last column ends inside the card`).toBeLessThanOrEqual(box.x + box.width + 0.5);
};

/** Each card's value and its "BDT Mn" sit inside the card's padding; at 1280 (`oneLine`) on one line. */
const valuesFit = async (page: Page, prefix: string, keys: string[], oneLine: boolean) => {
  for (const key of keys) {
    const c = page.getByTestId(`${prefix}-card-${key}`);
    await expect(c.getByText("BDT Mn", { exact: true }), `${prefix}-card-${key}: the unit is shown`).toBeVisible();
    await cardValueFits(c, `${prefix}-card-${key}`, { oneLine });
  }
};

/** His billing file: the reader's de-duplicated lines (bl) summed plainly, and his Master sheet's own cells. */
function hisBilling() {
  const wb = openWorkbook(new Uint8Array(clientFile(BILLING)));
  const bl = readBilling(wb).data.bl;
  // bl columns as the reader writes them: vendor 0, month 4 ("YYYY-MM" or null), PO 7, invoice 8, PO amount 9,
  // billed 10, unbilled 11, ASF 12, VAT 13, month text 17.
  const text = (v: unknown) => (v == null ? "" : String(v));
  const fyOf = (m: string) => (Number(m.slice(5, 7)) >= 7 ? Number(m.slice(0, 4)) : Number(m.slice(0, 4)) - 1);
  const newestFy = Math.max(...bl.flatMap((l) => (typeof l[4] === "string" && l[4] ? [fyOf(l[4])] : [])));
  const pos = new Set(bl.filter((l) => text(l[7])).map((l) => text(l[7])));
  const pairs = new Set(bl.filter((l) => text(l[7])).map((l) => `${text(l[7])}|${text(l[8])}`));
  // A statement line is one vendor, PO, invoice and month; it is open when its unbilled shows as at least 1 taka.
  const merged = new Map<string, number>();
  for (const l of bl) {
    const k = `${text(l[0])}|${text(l[7])}|${text(l[8])}|${l[4] ?? `?${text(l[17])}`}`;
    merged.set(k, (merged.get(k) ?? 0) + num(l[11]));
  }
  // The default vendor on 5.2: the largest PO value in the newest FY.
  const inFy = bl.filter((l) => typeof l[4] === "string" && l[4] && fyOf(l[4]) === newestFy);
  const byVendor = new Map<string, number>();
  for (const l of inFy) byVendor.set(text(l[0]), (byVendor.get(text(l[0])) ?? 0) + num(l[9]));
  const [topVendor] = [...byVendor].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en"))[0];
  const mine = inFy.filter((l) => text(l[0]) === topVendor);

  // His Master sheet, cell by cell: the rows with a vendor, and the 9 amount columns' plain sums.
  const ws = wb.sheet("Master")!;
  const col = (h: string) => { for (let c = 1; c <= 22; c++) if (String(ws.v(1, c) ?? "").trim() === h) return c; throw new Error(`no heading ${h}`); };
  const rows: number[] = [];
  for (let r = 2; r <= ws.maxRow; r++) if (String(ws.v(r, col("Media/ Vendor")) ?? "").trim()) rows.push(r);
  const columnSum = (h: string) => sumOf(rows.map((r) => { const cl = ws.cell(r, col(h)); return cl.date ? 0 : num(cl.v); }));
  /** His rows the 5.3 search finds: the text in vendor, brand, media, PO, invoice, remarks or location, any case. */
  const searchHits = (q: string) => rows.filter((r) => ["Media/ Vendor", "Brand", "Media", "PO Number", "Invoice No", "Remarks", "Location"]
    .some((h) => String(ws.v(r, col(h)) ?? "").toLowerCase().includes(q.toLowerCase()))).length;

  return {
    lines: bl.length, newestFy,
    po: sumOf(bl.map((l) => num(l[9]))), billed: sumOf(bl.map((l) => num(l[10]))), unbilled: sumOf(bl.map((l) => num(l[11]))),
    asf: sumOf(bl.map((l) => num(l[12]))), vat: sumOf(bl.map((l) => num(l[13]))),
    pos: pos.size, pairs: pairs.size, open: [...merged.values()].filter((u) => Math.round(u) > 0).length,
    topVendor, topTotal: { po: sumOf(mine.map((l) => num(l[9]))), billed: sumOf(mine.map((l) => num(l[10]))), unbilled: sumOf(mine.map((l) => num(l[11]))) },
    sheetRows: rows.length, columnSum, searchHits,
  };
}

/** His billboard file: the bills as the reader reads them (status from the row colour), and his legend cells. */
function hisBillboard() {
  const wb = openWorkbook(new Uint8Array(clientFile(BILLBOARD)), { styles: true });
  const rows = readBillboard(wb).data.rows;
  const ws = wb.sheet(0)!;
  // Bounded: his header sits in the first rows, so a missing "SL" fails here instead of looping.
  let hr = 1;
  while (hr <= 20 && String(ws.v(hr, 1) ?? "").trim().toUpperCase() !== "SL") hr++;
  if (hr > 20) throw new Error('his "SL" header row is not in the first 20 rows of the billboard file');
  // His legend above the header: a filled cell in column A, the status in column B.
  const legend: Record<string, string> = {};
  for (let r = 1; r < hr; r++) { const fill = ws.cell(r, 1).fill, name = String(ws.v(r, 2) ?? "").trim(); if (fill && name) legend[name] = fill; }
  const vendors = new Set(rows.map((b) => String(b.v ?? "").trim().replace(/\s+/g, " "))).size;
  return { bills: rows.length, open: rows.filter((b) => b.status !== "Payment Done").length, legend, vendors };
}

test("his billing and billboard files on 5.1 to 5.4: cards, statement, sheet totals, search, Columns, OOH bills, phone width", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(300_000);
  const bl = hisBilling();
  const bb = hisBillboard();
  expect(bl.sheetRows, "positive control: his Master rows were read").toBe(2956);
  expect(bb.bills, "positive control: his bills were read").toBe(169);
  expect(Object.keys(bb.legend), "positive control: his five legend cells").toHaveLength(5);

  // 1. Upload both files on their cards, deciding any business not on the list yet as new, and publish.
  for (const [id, f, label] of [["billing", BILLING, "Billing master, 2,956 lines"], ["billboard", BILLBOARD, "Billboard billing, 169 bills"]] as const) {
    const dialog = await uploadToCard(page, id, [fileOf(f)]);
    await addBusinessesAsNew(page, dialog.getByTestId("preview-row"));
    await expect(dialog.getByText(label), f).toBeVisible();
    await publishBtn(page).click();
    await expect(page.getByText(`Published 1 file: ${label}`)).toBeVisible({ timeout: 60_000 });
    await expect(card(page, id), f).toContainText(`In use: ${f} · `);
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/billing/overview?fy=all");
  await chooseBusiness(page, "All businesses");
  try {
    // 2. 5.1 All years: the cards are plain sums of his de-duplicated lines.
    await page.goto("/billing/overview?fy=all");
    const cardOf = (p: string, key: string) => page.getByTestId(`${p}-card-${key}`);
    await expect(cardOf("bo", "po")).toContainText(mn(bl.po));
    await expect(cardOf("bo", "po")).toContainText(`${count(bl.pos, "PO", "POs")} · ${count(bl.pairs, "invoice", "invoices")}`);
    await expect(cardOf("bo", "billed")).toContainText(mn(bl.billed));
    await expect(cardOf("bo", "billed")).toContainText(`${Math.round((bl.billed / bl.po) * 100)}% of PO value`);
    await expect(cardOf("bo", "unbilled")).toContainText(mn(bl.unbilled));
    await expect(cardOf("bo", "unbilled")).toContainText(`${count(bl.open, "line", "lines")} still open`);
    await expect(cardOf("bo", "asf")).toContainText(mn(bl.asf + bl.vat));
    await expect(cardOf("bo", "asf")).toContainText(`ASF ${mn(bl.asf).replace(/ BDT Mn$/, "")} · VAT ${mn(bl.vat).replace(/ BDT Mn$/, "")}`);
    // At 1280 the two tables stack full width, so Billed % shows whole with its bar and number; the cards' values and
    // their unit stay on one line.
    await drawn(page);
    for (const t of ["bo-table-media", "bo-table-business"]) {
      await allColumnsShown(page, t);
      await expect(page.getByTestId(t).getByRole("columnheader", { name: "Billed %" })).toBeVisible();
    }
    await valuesFit(page, "bo", ["po", "billed", "unbilled", "asf"], true);
    await noDesktopSideScroll(page, "5.1");
    await shot(page, "5.1-overview-all-years-1280");
    // From 2xl the two sit side by side, and still show every column.
    await page.setViewportSize({ width: 1536, height: 900 });
    const [m, b] = [(await page.getByTestId("bo-table-media").boundingBox())!, (await page.getByTestId("bo-table-business").boundingBox())!];
    expect(Math.abs(m.y - b.y), "side by side at 1536").toBeLessThan(1);
    for (const t of ["bo-table-media", "bo-table-business"]) await allColumnsShown(page, t);
    await page.setViewportSize({ width: 1280, height: 900 });

    // 3. 5.2 by default: the newest FY, and the vendor with the largest PO value; its statement totals are his sums.
    await page.goto("/billing/vendors");
    await expect(page.locator('select[name="fy"]')).toHaveValue(String(bl.newestFy));
    await expect(page.locator('select[name="vendor"]')).toHaveValue(bl.topVendor);
    const statement = page.getByTestId("vs-statement");
    await expect(statement).toContainText(`${bl.topVendor} · statement · FY `);
    const total = page.getByTestId("vs-total-row").locator("td");
    await expect(total.nth(1), "Total PO").toHaveText(whole(bl.topTotal.po));
    await expect(total.nth(2), "Total billed").toHaveText(whole(bl.topTotal.billed));
    await expect(total.nth(3), "Total unbilled").toHaveText(Math.round(bl.topTotal.unbilled) === 0 ? "–" : whole(bl.topTotal.unbilled));
    await drawn(page);
    await valuesFit(page, "vs", ["po", "billed", "unbilled"], true);
    await noDesktopSideScroll(page, "5.2");
    await shot(page, "5.2-vendor-statement-1280");

    // 4. 5.3 All years: the totals row is his column sums, whole BDT.
    await page.goto("/billing/sheet?fy=all");
    const table = page.getByTestId("bs-table");
    await expect(table).toContainText(`100 of ${bl.sheetRows} lines shown`);
    const heads = await table.locator("thead th").allTextContents();
    const totals = table.getByTestId("bs-total-row").locator("td");
    const amounts = ["PO Amount (W/H VAT)", "PO Amount (incl. VAT)", "Bill Amount", "Net Bill", "ASF", "Remittance Tax", "ADD Cost", "VAT", "Unbilled Amount"];
    for (const h of amounts) {
      const i = heads.findIndex((x) => x.trim() === h);
      expect(i, h).toBeGreaterThanOrEqual(0);
      expect(bl.columnSum(h), h).not.toBe(0);
      await expect(totals.nth(i), h).toHaveText(whole(bl.columnSum(h)));
    }
    // The totals row shows at the foot of the table's scroller without scrolling the table (sticky, like the header).
    const scroller = table.getByRole("region");
    await scroller.evaluate((el) => el.scrollIntoView({ block: "end" }));
    expect(await scroller.evaluate((el) => el.scrollTop), "the table is not scrolled").toBe(0);
    expect(await scroller.evaluate((el) => el.scrollHeight > el.clientHeight), "positive control: 100 lines overflow the scroller").toBe(true);
    // The first cell (the SL column, holding the "Column totals" label) is in the table's opening, unscrolled view.
    await expect(totals.first()).toContainText("Column totals (as in the sheet)");
    await expect(totals.first()).toBeInViewport({ ratio: 0.9 });
    const [cell, box] = [(await totals.first().boundingBox())!, (await scroller.boundingBox())!];
    expect(cell.y + cell.height, "the totals row ends inside the scroller").toBeLessThanOrEqual(box.y + box.height + 1);
    await page.evaluate(() => window.scrollTo(0, 0));
    await noDesktopSideScroll(page, "5.3");
    await shot(page, "5.3-sheet-all-years-1280");
    // Show all draws every one of his lines; the page's HTML stays light (each cell is a bare <td>).
    const allHtml = await (await page.request.get("/billing/sheet?fy=all&all=1")).text();
    expect(allHtml, "positive control: every line is in the page").toContain(`${bl.sheetRows} of ${bl.sheetRows} lines shown`);
    console.log(`5.3 fy=all&all=1 HTML: ${Buffer.byteLength(allHtml)} bytes`);

    // 5. A vendor name in the Search box narrows the lines to his rows that hold it.
    const q = bl.topVendor;
    const hits = bl.searchHits(q);
    expect(hits, "the search finds some of his rows, not all").toBeGreaterThan(0);
    expect(hits).toBeLessThan(bl.sheetRows);
    await page.getByLabel("Search", { exact: true }).fill(q);
    await page.getByRole("search").getByRole("button", { name: "Search" }).click();
    await expect(page).toHaveURL(/[?&]q=/);
    await expect(table).toContainText(`${Math.min(hits, 100)} of ${hits} lines shown`);
    await expect(table.getByTestId("bs-row")).toHaveCount(Math.min(hits, 100));
    for (const v of await table.getByTestId("bs-row").locator("td:nth-child(2)").allTextContents()) expect(v.length).toBeGreaterThan(0);

    // 6. The Columns menu hides Remarks, and it stays hidden after a reload (positive control: shown before).
    const remarks = table.getByRole("columnheader", { name: "Remarks", exact: true });
    await expect(remarks).toBeVisible();
    await expect(async () => {
      await page.getByTestId("bs-columns").click();
      await expect(page.getByRole("menuitemcheckbox", { name: "Remarks", exact: true })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await page.getByRole("menuitemcheckbox", { name: "Remarks", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(remarks).toBeHidden();
    await expect(table.getByRole("columnheader", { name: "Location", exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("bs-table").getByRole("columnheader", { name: "Location", exact: true })).toBeVisible();
    await expect(page.getByTestId("bs-table").getByRole("columnheader", { name: "Remarks", exact: true })).toBeHidden();

    // 7. 5.4 All years: 169 bills; Not yet paid lists his open bills; Payment Done's dot is his legend colour.
    await page.goto("/billing/ooh?fy=all");
    const bills = cardOf("ob", "bills").locator("p");
    await expect(bills.nth(1), "Bills card value").toHaveText(String(bb.bills));
    await expect(bills.nth(2), "Bills card note").toHaveText(`${bb.open} not yet paid`);
    await drawn(page);
    await valuesFit(page, "ob", ["po", "bill", "awaiting", "balance"], true);
    // The vendor chart is never cut: every vendor up to 15 (else the 12 largest and Other vendors), no inner scroller,
    // and the last bar ends inside the card.
    const vendorChart = page.getByTestId("ob-chart-vendor");
    const vendorBars = vendorChart.getByTestId("ob-vendor-bar");
    await expect(vendorBars).toHaveCount(bb.vendors <= 15 ? bb.vendors : 13);
    expect(await vendorChart.locator("ul").first().evaluate((el) => el.scrollHeight <= el.clientHeight), "no scroll inside the list").toBe(true);
    const [lastBar, chartBox] = [(await vendorBars.last().boundingBox())!, (await vendorChart.boundingBox())!];
    expect(lastBar.y + lastBar.height, "the last vendor ends inside the card").toBeLessThanOrEqual(chartBox.y + chartBox.height);
    const ooh = page.getByTestId("ob-table");
    await expect(ooh).toContainText(`60 of ${bb.bills} bills`);
    const fill = bb.legend["Payment Done"];
    expect(fill, "Payment Done is in his legend").toMatch(/^[0-9A-F]{6}$/);
    const rgb = `rgb(${[0, 2, 4].map((i) => parseInt(fill.slice(i, i + 2), 16)).join(", ")})`;
    const dot = page.getByTestId("ob-chart-status").getByTestId("ob-status").filter({ hasText: "Payment Done" }).locator("span").first();
    expect(await dot.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(rgb);
    await noDesktopSideScroll(page, "5.4");
    await shot(page, "5.4-ooh-all-years-1280");
    await ooh.getByRole("link", { name: "Not yet paid", exact: true }).click();
    await expect(page).toHaveURL(/[?&]status=open/);
    await expect(page.getByTestId("ob-table")).toContainText(`${Math.min(bb.open, 60)} of ${bb.open} bills`);
    await expect(page.getByTestId("ob-table").getByRole("link", { name: "Not yet paid", exact: true })).toHaveAttribute("aria-current", "page");

    // 8. Phone width: 5.1 to 5.4 do not scroll sideways; their tables scroll inside their cards.
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/billing/overview?fy=all");
    await expect(cardOf("bo", "po")).toContainText(mn(bl.po));
    await noSideScroll(page);
    await valuesFit(page, "bo", ["po", "billed", "unbilled", "asf"], false);
    await shot(page, "5.1-overview-phone-375");
    await page.goto("/billing/vendors");
    await expect(page.getByTestId("vs-statement")).toContainText(`${bl.topVendor} · statement · FY `);
    await noSideScroll(page);
    await page.goto("/billing/sheet?fy=all");
    await expect(page.getByTestId("bs-table")).toContainText(`100 of ${bl.sheetRows} lines shown`);
    await noSideScroll(page);
    await page.goto("/billing/ooh?fy=all");
    await expect(cardOf("ob", "bills").locator("p").nth(1)).toHaveText(String(bb.bills));
    await noSideScroll(page);
    await valuesFit(page, "ob", ["po", "bill", "awaiting", "balance"], false);
    await shot(page, "5.4-ooh-phone-375");
  } finally {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/billing/overview?fy=all");
    await chooseBusiness(page, "All businesses");
  }
});
