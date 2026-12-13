import type { BusinessScope } from "@/lib/business-scope";
import { beforeAll, describe, expect, it } from "vitest";
import { readBilling, type BillingData } from "@/lib/ingest/readers/billing";
import { chartProblems, mainColumnIndexes } from "@/lib/export/report";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import {
  BL, SHEET_NUMBER_COLUMNS, billingOverview, billingSheet, parseBillingParams, parseSheetParams, vendorStatement, type OverviewView, type VendorView,
} from "@/lib/pages/billing";
import { createBusiness, getCatalog } from "@/store/catalog";
import type { Store } from "@/store/client";
import { publishVersion } from "@/store/datasets";
import { createTestStore } from "@/store/test-store";
import { overviewReport, sheetReport, vendorReport, billingHasReport, sheetHasReport } from "./billing";

const FILE = "Dashboard_Media_Final_Fixed_26th_October_2026.xlsx";
const TODAY = "2026-12-07";
type Biz = { slug: string; name: string };
const ctx = (store: Store, query = "", business: BusinessScope = null) => ({ store, business, query: new URLSearchParams(query), today: TODAY });

describe("billingHasReport and sheetHasReport", () => {
  it("are true only when the dataset has lines, as the builders' null rule", async () => {
    expect(billingHasReport(null)).toBe(false);
    expect(billingHasReport({ data: { bl: [], br: { h: [], r: [] } } })).toBe(false);
    expect(billingHasReport({ data: { bl: [[]], br: { h: [], r: [] } } })).toBe(true);
    expect(sheetHasReport(null)).toBe(false);
    expect(sheetHasReport({ data: { bl: [[]], br: { h: [], r: [] } } })).toBe(false);
    expect(sheetHasReport({ data: { bl: [], br: { h: [], r: [[]] } } })).toBe(true);
  });
  it("empty store: no report from any of the three; a version with no lines: none either", async () => {
    const store = await createTestStore();
    for (const b of [overviewReport, vendorReport, sheetReport]) expect(await b(ctx(store))).toBeNull();
    const data: BillingData = { bl: [], br: { h: [], r: [] } };
    await publishVersion(store, { datasetKey: "billing", kind: "billing", label: "x", source: "upload", summary: {}, data });
    for (const b of [overviewReport, vendorReport, sheetReport]) expect(await b(ctx(store))).toBeNull();
  });
});

describe.skipIf(!hasClientFiles)("billing reports on his Dashboard Media Final file", () => {
  let store: Store;
  let data: BillingData;
  let biz: Biz;
  let empty: Biz;
  beforeAll(async () => {
    store = await createTestStore();
    const read = readBilling(openWorkbook(new Uint8Array(clientFile(FILE))));
    data = read.data;
    await publishVersion(store, { datasetKey: "billing", kind: "billing", label: read.label, source: "upload", summary: {}, data });
    // The business that has the most lines in his file, so a Business filter has something to keep and something to drop.
    const counts = new Map<string, number>();
    for (const l of data.bl) { const n = String(l[BL.BIZ] ?? "").trim(); if (n) counts.set(n, (counts.get(n) ?? 0) + 1); }
    const top = [...counts].sort((a, b) => b[1] - a[1])[0][0];
    const { slug } = await createBusiness(store, top);
    biz = { slug, name: top };
    empty = { slug: (await createBusiness(store, "Zzz Nothing Co")).slug, name: "Zzz Nothing Co" };
  });
  const input = async (business: Biz | null = null) => { const c = await getCatalog(store); return { businessOf: c.businessOf, brandOf: c.brandOf, business }; };
  const table = (r: { tables: { title: string }[] }, title: string) => r.tables.find((t) => t.title === title)! as import("@/lib/export/report").ReportTable;

  // ---- 5.1 ----
  const ov = async (q: string, business: Biz | null = null): Promise<OverviewView> =>
    billingOverview({ bl: data.bl, ...(await input(business)), params: parseBillingParams(Object.fromEntries(new URLSearchParams(q))) });

  it("5.1: title, filters in words, keys are the cards (BDT Mn, counts, Billed % as a fraction)", async () => {
    const r = (await overviewReport(ctx(store, "fy=all")))!;
    const v = await ov("fy=all");
    expect(r.title).toBe("Billing Overview");
    expect(r.subtitle).toBe("Purchase orders, vendor bills and unbilled balance · BDT Mn, incl. VAT");
    expect(r.business).toBeNull();
    expect(r.filters).toEqual(["Business: All", "All years"]);
    const k = (l: string) => r.keys.find((x) => x.label === l)!;
    expect(k("PO value")).toMatchObject({ value: v.cards.po, unit: "BDT Mn", kind: "dec" });
    expect(k("Billed")).toMatchObject({ value: v.cards.billed, unit: "BDT Mn" });
    expect(k("Unbilled balance")).toMatchObject({ value: v.cards.unbilled, unit: "BDT Mn" });
    expect(k("ASF")).toMatchObject({ value: v.cards.asf, unit: "BDT Mn" });
    expect(k("VAT")).toMatchObject({ value: v.cards.vat, unit: "BDT Mn" });
    expect(k("Billed % of PO value")).toMatchObject({ value: v.cards.billedPct! / 100, kind: "pct" });
    expect(k("POs")).toMatchObject({ value: v.cards.pos, kind: "int" });
    expect(k("Invoices")).toMatchObject({ value: v.cards.invoices, kind: "int" });
    expect(k("Lines still open")).toMatchObject({ value: v.cards.openLines, kind: "int" });
    expect(v.cards.po).toBeGreaterThan(1000); // positive control: his lines were read
  });
  it("5.1: By media, By business and Unbilled by media equal the page's rows, in BDT Mn with the unit in the heading", async () => {
    const r = (await overviewReport(ctx(store, "fy=all")))!;
    const v = await ov("fy=all");
    for (const [title, noun, rows] of [["By media", "Media", v.byMedia], ["By business", "Business", v.byBusiness]] as const) {
      const t = table(r, title);
      expect(t.columns.map((c) => c.heading)).toEqual([noun, "PO value (BDT Mn)", "Billed (BDT Mn)", "Unbilled (BDT Mn)", "Billed %"]);
      expect(t.columns.map((c) => c.kind)).toEqual(["text", "dec", "dec", "dec", "pct"]);
      expect(t.rows).toHaveLength(rows.length);
      expect(rows.length).toBeGreaterThan(2);
      rows.forEach((x, i) => expect(t.rows[i].cells).toEqual([x.name, x.po, x.billed, x.unbilled, x.pct === null ? null : x.pct / 100]));
    }
    const u = table(r, "Unbilled by media");
    expect(u.columns.map((c) => c.heading)).toEqual(["Media", "Unbilled (BDT Mn)", "Billed (BDT Mn)"]);
    expect(u.rows.map((x) => x.cells)).toEqual(v.unbilledByMedia.map((x) => [x.name, x.unbilled, x.billed]));
    expect(u.rows.length).toBeGreaterThan(0);
  });
  it("5.1: the chart table follows the FY (one column per month, or per FY for All years)", async () => {
    const r = (await overviewReport(ctx(store, "fy=2026")))!;
    const v = await ov("fy=2026");
    const t = table(r, "Billed vs unbilled");
    expect(t.columns.map((c) => c.heading)).toEqual(["Period", "PO value (BDT Mn)", "Billed (BDT Mn)", "Unbilled (BDT Mn)", "Billed + unbilled (BDT Mn)", "Lines"]);
    expect(t.rows.map((x) => x.cells)).toEqual(v.chart.columns.map((c) => [c.label, c.po, c.billed, c.unbilled, c.total, c.lines]));
    expect(t.rows.length).toBeGreaterThan(1);
    const all = table((await overviewReport(ctx(store, "fy=all")))!, "Billed vs unbilled");
    expect(all.rows.length).toBe((await ov("fy=all")).chart.columns.length);
  });
  it("5.1: declares the page's two charts, all drawable; billed and unbilled are the stacked parts, never the sum", async () => {
    const r = (await overviewReport(ctx(store, "fy=2026")))!;
    const v = await ov("fy=2026");
    expect(chartProblems(r)).toEqual([]);
    expect(r.charts!.map((c) => [c.title, c.unit, c.kind, r.tables[c.table].title])).toEqual([
      [v.chart.title, "BDT Mn", "columns", "Billed vs unbilled"],
      ["Unbilled balance by media", "BDT Mn", "bars", "Unbilled by media"],
    ]);
    const a = r.tables[r.charts![0].table];
    expect(r.charts![0].series.map((i) => a.columns[i].heading)).toEqual(["Billed (BDT Mn)", "Unbilled (BDT Mn)"]);
    const b = r.tables[r.charts![1].table];
    expect(r.charts![1].series.map((i) => b.columns[i].heading)).toEqual(["Unbilled (BDT Mn)"]);
    // Page colours: billed is bg-primary (the writer's chart-1 green, null), unbilled is amber-500.
    expect(r.charts![0].colors).toEqual([null, "#f59e0b"]);
    expect(r.charts![1].colors).toEqual(["#f59e0b"]);
  });
  it("5.1: the FY filter changes the numbers and is named in words (an unknown FY falls back as the page does)", async () => {
    const all = (await overviewReport(ctx(store, "fy=all")))!;
    const one = (await overviewReport(ctx(store, "fy=2026")))!;
    const po = (r: typeof all) => r.keys.find((x) => x.label === "PO value")!.value as number;
    expect(one.filters[1]).toBe("FY 2026-27");
    expect(po(one)).toBeLessThan(po(all));
    expect(po(one)).toBe((await ov("fy=2026")).cards.po);
    const bad = (await overviewReport(ctx(store, "fy=bogus")))!;
    expect(bad.filters[1]).toBe((await ov("fy=bogus")).fyLabel);
    expect(po(bad)).toBe((await ov("fy=bogus")).cards.po);
  });
  it("5.1: the Business filter keeps only that business and is named in the filters and the business field", async () => {
    const r = (await overviewReport(ctx(store, "fy=all", biz)))!;
    const full = (await overviewReport(ctx(store, "fy=all")))!;
    const v = await ov("fy=all", biz);
    expect(r.business).toBe(biz.name);
    expect(r.filters[0]).toBe(`Business: ${biz.name}`);
    const t = table(r, "By business");
    expect(t.rows.map((x) => x.cells[0])).toEqual([biz.name]);
    expect(t.rows[0].cells[1]).toBe(v.byBusiness[0].po);
    expect(v.cards.po).toBeLessThan((full.keys.find((x) => x.label === "PO value")!.value as number));
  });

  it("5.1 and 5.3: a set of businesses keeps only the set's lines and is named Your businesses", async () => {
    const mine: BusinessScope = { slugs: [biz.slug], name: "Your businesses" };
    const r = (await overviewReport(ctx(store, "fy=all", mine)))!;
    expect(r.business).toBe("Your businesses");
    expect(r.filters[0]).toBe("Business: Your businesses");
    expect(table(r, "By business").rows.map((x) => x.cells[0])).toEqual([biz.name]);
    const s = (await sheetReport(ctx(store, "fy=all", mine)))!;
    const one = await sh("fy=all", biz);
    expect(table(s, "Master sheet").rows).toHaveLength(one.matched + 1);
    expect(table(s, "Master sheet").rows.slice(0, -1).every((x) => x.cells[2] === biz.name)).toBe(true);
  });

  // ---- 5.2 ----
  const vs = async (q: string, business: Biz | null = null): Promise<VendorView> =>
    vendorStatement({ bl: data.bl, ...(await input(business)), params: parseBillingParams(Object.fromEntries(new URLSearchParams(q))) });
  const r2 = (x: number) => Math.round(x * 100) / 100;

  it("5.2: keys are the vendor cards, the Vendors table is in BDT Mn and equals the page", async () => {
    const r = (await vendorReport(ctx(store, "fy=all")))!;
    const v = await vs("fy=all");
    expect(r.title).toBe("Vendor Statement");
    expect(r.subtitle).toBe("Statement of POs and bills for one vendor · BDT");
    expect(r.filters).toEqual(["Business: All", "All years", `Vendor: ${v.vendor}`]);
    const c = v.cards!;
    const k = (l: string) => r.keys.find((x) => x.label === l)!;
    expect(k("PO value")).toMatchObject({ value: c.po, unit: "BDT Mn" });
    expect(k("Billed")).toMatchObject({ value: c.billed, unit: "BDT Mn" });
    expect(k("Unbilled balance")).toMatchObject({ value: c.unbilled, unit: "BDT Mn" });
    expect(k("Billed % of PO value")).toMatchObject({ value: c.billedPct! / 100, kind: "pct" });
    expect(k("Share of all POs")).toMatchObject({ value: c.share! / 100, kind: "pct" });
    expect(k("Rank")).toMatchObject({ value: c.rank, kind: "int" });
    expect(k("Vendors")).toMatchObject({ value: c.of, kind: "int" });
    const t = table(r, "Vendors");
    expect(t.columns.map((x) => x.heading)).toEqual(["Vendor", "Lines", "PO value (BDT Mn)", "Billed (BDT Mn)", "Unbilled (BDT Mn)", "Billed %"]);
    expect(t.rows).toHaveLength(v.vendors.length);
    expect(v.vendors.length).toBeGreaterThan(5);
    v.vendors.forEach((x, i) => expect(t.rows[i].cells).toEqual([x.name, x.lines, x.po, x.billed, x.unbilled, x.pct === null ? null : x.pct / 100]));
  });
  it("5.2: the statement of the chosen vendor, in BDT, every line, running balance and a total row", async () => {
    const second = (await vs("fy=all")).vendors[1].name;
    const r = (await vendorReport(ctx(store, `fy=all&vendor=${encodeURIComponent(second)}`)))!;
    const v = await vs(`fy=all&vendor=${encodeURIComponent(second)}`);
    expect(v.vendor).toBe(second);
    expect(r.filters.at(-1)).toBe(`Vendor: ${second}`);
    const t = table(r, `Statement ${second}`);
    expect(t.columns.map((c) => c.heading)).toEqual([
      "Month", "PO no.", "Invoice", "Business", "Brand(s)", "Media",
      "PO amount (BDT)", "Billed (BDT)", "Unbilled (BDT)", "ASF (BDT)", "VAT (BDT)", "Running unbilled (BDT)",
    ]);
    const st = v.statement!;
    expect(t.rows).toHaveLength(st.lines.length + 1);
    expect(st.lines.length).toBeGreaterThan(1);
    st.lines.forEach((l, i) => expect(t.rows[i].cells).toEqual([
      l.month, l.po, l.invoice, l.business, l.brands, l.media, r2(l.poAmount), r2(l.billed), r2(l.unbilled), r2(l.asf), r2(l.vat), r2(l.running),
    ]));
    const total = t.rows.at(-1)!;
    expect(total.total).toBe(true);
    expect(total.cells).toEqual(["Total", "", "", "", "", "", r2(st.total.poAmount), r2(st.total.billed), r2(st.total.unbilled), r2(st.total.asf), r2(st.total.vat), null]);
    expect(r2(st.lines.at(-1)!.running)).toBe(r2(st.total.unbilled));
  });
  it("5.2: an unknown vendor falls back to the largest, as the page does; the FY and Business filters apply", async () => {
    const r = (await vendorReport(ctx(store, "fy=all&vendor=Nope")))!;
    const v = await vs("fy=all&vendor=Nope");
    expect(r.filters.at(-1)).toBe(`Vendor: ${v.vendor}`);
    expect(r.tables.some((t) => t.title === `Statement ${v.vendor}`)).toBe(true);
    const one = (await vendorReport(ctx(store, "fy=2026")))!;
    const vOne = await vs("fy=2026");
    expect(one.filters[1]).toBe("FY 2026-27");
    expect(table(one, "Vendors").rows).toHaveLength(vOne.vendors.length);
    expect(vOne.vendors.length).toBeLessThan((await vs("fy=all")).vendors.length);
    const b = (await vendorReport(ctx(store, "fy=all", biz)))!;
    const vb = await vs("fy=all", biz);
    expect(b.filters[0]).toBe(`Business: ${biz.name}`);
    expect(table(b, "Vendors").rows.map((x) => x.cells[0])).toEqual(vb.vendors.map((x) => x.name));
    expect(vb.vendors.length).toBeLessThan((await vs("fy=all")).vendors.length);
  });
  it("5.2: a filter with no lines still gives a report with the Vendors table empty and no statement", async () => {
    const r = (await vendorReport(ctx(store, "fy=all", empty)))!;
    expect(r).not.toBeNull();
    expect(r.keys).toEqual([]);
    expect(r.tables.map((t) => t.title)).toEqual(["Vendors"]);
  });

  // ---- 5.3 ----
  const sh = async (q: string, business: Biz | null = null) =>
    billingSheet({ br: data.br, ...(await input(business)), params: { ...parseSheetParams(Object.fromEntries(new URLSearchParams(q))), all: true } });

  it("5.3: names the 10 main columns of the master sheet and declares no chart", async () => {
    const r = (await sheetReport(ctx(store, "fy=all")))!;
    const t = table(r, "Master sheet");
    expect(t.main).toEqual([
      "SL", "Media/ Vendor", "Business", "Brand", "Month", "Media", "PO Number", "PO Amount (incl. VAT) (BDT)", "Bill Amount (BDT)", "Unbilled Amount (BDT)",
    ]);
    expect(mainColumnIndexes(t)).toHaveLength(10);
    expect(r.charts ?? []).toEqual([]);
  });
  it("5.3: every matched line (not the page's 100), all 22 columns, money columns numeric, Bill qty a fraction", async () => {
    const r = (await sheetReport(ctx(store, "fy=all")))!;
    const v = await sh("fy=all");
    expect(r.title).toBe("Media Billing Data Sheet");
    expect(r.subtitle).toBe("Every line and every column of the Dashboard Media Final sheet · BDT");
    expect(r.filters).toEqual(["Business: All", "All years", "Search: none", "Unbilled only: No"]);
    const t = table(r, "Master sheet");
    expect(v.matched).toBeGreaterThan(100); // positive control: the page alone would cut at 100
    expect(t.rows).toHaveLength(v.matched + 1);
    expect(t.columns).toHaveLength(22);
    t.columns.forEach((c, i) => {
      const money = SHEET_NUMBER_COLUMNS.includes(i);
      expect(c.heading).toBe(money ? `${data.br.h[i]} (BDT)` : data.br.h[i]);
      expect(c.kind).toBe(money ? "dec" : i === 0 ? "serial" : i === 18 ? "pct" : "text");
    });
    // Cell by cell: the formatted text of the page's cell equals the report's value formatted the same way.
    const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
    v.rows.forEach((row, ri) => {
      row.forEach((text, ci) => {
        const cell = t.rows[ri].cells[ci];
        if (SHEET_NUMBER_COLUMNS.includes(ci) && typeof cell === "number") expect(fmt(cell) === text || (cell === 0 && text === "0")).toBe(true);
        else if (ci === 18 && typeof cell === "number") expect(`${(cell * 100).toFixed(1)}%`).toBe(text);
        else if (ci === 0 && typeof cell === "number") expect(String(cell)).toBe(text);
        else expect(cell === null ? "" : String(cell)).toBe(text);
      });
    });
    // Every money cell that holds a number in the source is a JS number in the report.
    let nums = 0;
    for (const i of SHEET_NUMBER_COLUMNS) for (const row of t.rows.slice(0, -1)) if (typeof row.cells[i] === "number") nums++;
    expect(nums).toBeGreaterThan(3000);
    expect(t.rows.slice(0, -1).every((row) => SHEET_NUMBER_COLUMNS.every((i) => typeof row.cells[i] !== "string" || !/^[\d,.]+$/.test(row.cells[i] as string)))).toBe(true);
  });
  it("5.3: the totals row is the page's column totals, in the amount columns, labelled in the first text column", async () => {
    const t = table((await sheetReport(ctx(store, "fy=all")))!, "Master sheet");
    const v = await sh("fy=all");
    const total = t.rows.at(-1)!;
    expect(total.total).toBe(true);
    expect(total.cells[1]).toBe("Column totals (as in the sheet)");
    for (const i of SHEET_NUMBER_COLUMNS) expect(total.cells[i]).toBeCloseTo(v.totals[i]!, 2);
    expect(v.totals[SHEET_NUMBER_COLUMNS[1]]).toBeGreaterThan(1e9);
  });
  it("5.3: the FY, search and Unbilled-only filters narrow the rows exactly as the page does", async () => {
    const all = await sh("fy=all");
    const fy = await sh("fy=2026");
    expect(fy.matched).toBeLessThan(all.matched);
    expect(table((await sheetReport(ctx(store, "fy=2026")))!, "Master sheet").rows).toHaveLength(fy.matched + 1);
    const unb = await sh("fy=all&unbilled=1");
    expect(unb.matched).toBeGreaterThan(0);
    expect(unb.matched).toBeLessThan(all.matched);
    const ru = (await sheetReport(ctx(store, "fy=all&unbilled=1")))!;
    expect(table(ru, "Master sheet").rows).toHaveLength(unb.matched + 1);
    expect(ru.filters[3]).toBe("Unbilled only: Yes");
    const vendor = String(data.br.r[0][1]);
    const q = await sh(`fy=all&q=${encodeURIComponent(vendor)}`);
    expect(q.matched).toBeGreaterThan(0);
    expect(q.matched).toBeLessThan(all.matched);
    const rq = (await sheetReport(ctx(store, `fy=all&q=${encodeURIComponent(vendor)}`)))!;
    expect(table(rq, "Master sheet").rows).toHaveLength(q.matched + 1);
    expect(rq.filters[2]).toBe(`Search: ${vendor}`);
  });
  it("5.3: the Business filter keeps only that business; all=0 in the query still gives every row", async () => {
    const b = await sh("fy=all", biz);
    const full = await sh("fy=all");
    expect(b.matched).toBeGreaterThan(0);
    expect(b.matched).toBeLessThan(full.matched);
    const r = (await sheetReport(ctx(store, "fy=all&all=0", biz)))!;
    const t = table(r, "Master sheet");
    expect(t.rows).toHaveLength(b.matched + 1);
    expect(t.rows.slice(0, -1).every((x) => x.cells[2] === biz.name)).toBe(true);
    expect(r.business).toBe(biz.name);
    expect(r.filters[0]).toBe(`Business: ${biz.name}`);
  });
});
