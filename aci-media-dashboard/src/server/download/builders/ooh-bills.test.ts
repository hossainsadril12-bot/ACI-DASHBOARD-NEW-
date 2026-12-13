import type { BusinessScope } from "@/lib/business-scope";
import { beforeAll, describe, expect, it } from "vitest";
import { readBillboard, type BillboardData } from "@/lib/ingest/readers/billboard";
import { chartProblems, mainColumnIndexes, type ReportTable } from "@/lib/export/report";
import { clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { openWorkbook } from "@/lib/ingest/workbook";
import { OOH_HEADINGS, OOH_ROWS, oohBills, parseOohParams, type OohView } from "@/lib/pages/ooh-bills";
import { createBusiness, getCatalog } from "@/store/catalog";
import type { Store } from "@/store/client";
import { publishVersion } from "@/store/datasets";
import { createTestStore } from "@/store/test-store";
import { oohBillsHasReport, oohBillsReport } from "./ooh-bills";

const FILE = "Billboard_Billing_Status_Updated_10th_Nov26.xlsx";
const TODAY = "2026-12-07";
type Biz = { slug: string; name: string };
const ctx = (store: Store, query = "", business: BusinessScope = null) => ({ store, business, query: new URLSearchParams(query), today: TODAY });

describe("oohBillsHasReport", () => {
  it("is true only when the dataset has at least one bill, as the builder's null rule", async () => {
    expect(oohBillsHasReport(null)).toBe(false);
    expect(oohBillsHasReport({ data: { legend: [], rows: [] } })).toBe(false);
    expect(oohBillsHasReport({ data: { legend: [], rows: [{}] as never } })).toBe(true);
    const store = await createTestStore();
    expect(await oohBillsReport(ctx(store))).toBeNull();
    await publishVersion(store, { datasetKey: "billboard", kind: "billboard", label: "x", source: "upload", summary: {}, data: { legend: ["Paid"], rows: [] } });
    expect(await oohBillsReport(ctx(store))).toBeNull();
  });
});

describe.skipIf(!hasClientFiles)("oohBillsReport on his Billboard Billing Status file", () => {
  let store: Store;
  let data: BillboardData;
  let biz: Biz;
  let empty: Biz;
  beforeAll(async () => {
    store = await createTestStore();
    const read = readBillboard(openWorkbook(new Uint8Array(clientFile(FILE)), { styles: true }));
    data = read.data;
    await publishVersion(store, { datasetKey: "billboard", kind: "billboard", label: read.label, source: "upload", summary: {}, data });
    const counts = new Map<string, number>();
    for (const b of data.rows) { const n = String(b.biz ?? "").trim(); if (n) counts.set(n, (counts.get(n) ?? 0) + 1); }
    const top = [...counts].sort((a, b) => b[1] - a[1])[0][0];
    biz = { slug: (await createBusiness(store, top)).slug, name: top };
    empty = { slug: (await createBusiness(store, "Zzz Nothing Co")).slug, name: "Zzz Nothing Co" };
  });
  const view = async (q: string, business: Biz | null = null): Promise<OohView> => {
    const c = await getCatalog(store);
    return oohBills({ data, businessOf: c.businessOf, brandOf: c.brandOf, business, params: { ...parseOohParams(Object.fromEntries(new URLSearchParams(q))), all: true } });
  };
  const table = (r: { tables: { title: string }[] }, title: string) => r.tables.find((t) => t.title === title)! as ReportTable;
  const bills = (r: { tables: { title: string }[] }) => table(r, "Bills");

  it("title, subtitle with the version date, filters in words, keys are the cards in BDT Mn", async () => {
    const r = (await oohBillsReport(ctx(store, "fy=all")))!;
    const v = await view("fy=all");
    expect(r.title).toBe("OOH Media Bill Details");
    expect(r.subtitle).toMatch(/^OOH \/ billboard bills and their payment status · status as of \d{1,2} \w{3} \d{4} · BDT$/);
    expect(r.business).toBeNull();
    expect(r.filters).toEqual(["Business: All", "All years", "Status: All", "Search: none"]);
    const k = (l: string) => r.keys.find((x) => x.label === l)!;
    expect(k("Bills")).toMatchObject({ value: v.cards.bills, kind: "int" });
    expect(k("Not yet paid")).toMatchObject({ value: v.cards.open, kind: "int" });
    expect(k("PO amount")).toMatchObject({ value: v.cards.po, unit: "BDT Mn", kind: "dec" });
    expect(k("Bill amount")).toMatchObject({ value: v.cards.billed, unit: "BDT Mn" });
    expect(k("Paid")).toMatchObject({ value: v.cards.paid, unit: "BDT Mn" });
    expect(k("Awaiting payment")).toMatchObject({ value: v.cards.awaiting, unit: "BDT Mn" });
    expect(k("PO balance after these bills")).toMatchObject({ value: v.cards.balance, unit: "BDT Mn" });
    expect(v.cards.bills).toBeGreaterThan(OOH_ROWS); // positive control: more bills than the page's cut
  });
  it("By status and By vendor equal the page's charts, in BDT Mn", async () => {
    const r = (await oohBillsReport(ctx(store, "fy=all")))!;
    const v = await view("fy=all");
    const s = table(r, "By status");
    expect(s.columns.map((c) => c.heading)).toEqual(["Status", "Bill amount (BDT Mn)", "Bills"]);
    expect(s.rows.map((x) => x.cells)).toEqual(v.byStatus.map((x) => [x.status, x.amount, x.count]));
    const vd = table(r, "By vendor");
    expect(vd.columns.map((c) => c.heading)).toEqual(["Vendor", "Paid (BDT Mn)", "Awaiting payment (BDT Mn)", "Total (BDT Mn)"]);
    expect(vd.rows.map((x) => x.cells)).toEqual(v.byVendor.map((x) => [x.name, x.paid, x.awaiting, x.total]));
    expect(v.byVendor.length).toBeGreaterThan(3);
  });
  it("declares the page's charts, all drawable; status bars take the page's status colours", async () => {
    const r = (await oohBillsReport(ctx(store, "fy=all")))!;
    const v = await view("fy=all");
    expect(chartProblems(r)).toEqual([]);
    expect(r.charts!.map((c) => [c.title, c.unit, c.kind, r.tables[c.table].title])).toEqual([
      ["Bill amount by status", "BDT Mn", "bars", "By status"],
      ["Bill amount by vendor", "BDT Mn", "bars", "By vendor"],
    ]);
    const status = r.charts![0];
    expect(status.labelColors).toEqual(v.byStatus.map((s) => s.color));
    for (const c of status.labelColors!) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
    expect(status.labelColors).toHaveLength(r.tables[status.table].rows.filter((x) => !x.total).length);
    const vendor = r.charts![1];
    const vt = r.tables[vendor.table];
    expect(vendor.series.map((i) => vt.columns[i].heading)).toEqual(["Paid (BDT Mn)", "Awaiting payment (BDT Mn)"]);
    expect(vt.rows.length).toBeGreaterThan(0);
    // Page colours: paid amber-600, awaiting amber-200.
    expect(vendor.colors).toEqual(["#d97706", "#fde68a"]);
  });
  it("names the 10 main columns of the bills table", async () => {
    const bills = (await oohBillsReport(ctx(store)))!.tables.find((t) => t.title === "Bills")!;
    expect(bills.main).toEqual(["SL", "Name of the Media/ Vendor", "Business", "Brand", "Location", "Start Date", "End Date", "PO Amount (BDT)", "Bill Amount (BDT)", "Status"]);
    expect(mainColumnIndexes(bills)).toHaveLength(10);
  });
  it("Bills: every bill (not 60), the 18 headings, amounts numeric, dates as dates and his text for unread ones, total row", async () => {
    const r = (await oohBillsReport(ctx(store, "fy=all")))!;
    const v = await view("fy=all");
    const t = bills(r);
    expect(t.columns.map((c) => c.heading)).toEqual(OOH_HEADINGS.map((h, i) => ([4, 5, 6].includes(i) ? `${h} (BDT)` : h)));
    expect(t.columns.map((c) => c.kind)).toEqual([
      "serial", "text", "text", "text", "dec", "dec", "dec", "date", "date", "text", "text", "date", "date", "text", "text", "text", "text", "text",
    ]);
    expect(v.matched).toBeGreaterThan(OOH_ROWS);
    expect(t.rows).toHaveLength(v.matched + 1);
    const dateOf = (d: { iso: string | null; text: string }) => (d.iso ?? (d.text || null));
    let unread = 0;
    v.rows.forEach((x, i) => {
      const c = t.rows[i].cells;
      expect(c.slice(0, 7)).toEqual([x.sl, x.vendor, x.po, x.bill, x.poAmount, x.billAmount, x.diff]);
      expect(c.slice(7, 9)).toEqual([dateOf(x.start), dateOf(x.end)]);
      expect(c.slice(9, 18)).toEqual([x.business, x.brand, dateOf(x.submit), dateOf(x.payReq), x.billNote, x.cheque, x.location, x.comments, x.status]);
      for (const d of [x.start, x.end, x.submit, x.payReq]) if (d.unread) unread++;
    });
    expect(unread).toBeGreaterThan(0); // positive control: his file has dates he typed as text
    expect(v.rows.some((x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x.start.iso)))).toBe(true);
    expect(v.rows[0].sl).toBeGreaterThan(v.rows.at(-1)!.sl); // newest first, as the page
    const total = t.rows.at(-1)!;
    expect(total.total).toBe(true);
    expect(total.cells.slice(0, 7)).toEqual([`Total (${v.total.bills} bills)`, "", "", "", v.total.poAmount, v.total.billAmount, v.total.diff]);
  });
  it("the FY filter (by submit date) narrows the bills and is named in words", async () => {
    const all = await view("fy=all");
    const fy = await view("fy=2026");
    expect(fy.matched).toBeLessThan(all.matched);
    const r = (await oohBillsReport(ctx(store, "fy=2026")))!;
    expect(r.filters[1]).toBe("FY 2026-27");
    expect(bills(r).rows).toHaveLength(fy.matched + 1);
    expect(r.keys.find((x) => x.label === "Bills")!.value).toBe(fy.cards.bills);
  });
  it("the status filter narrows the Bills table only (cards and charts follow FY and Business), and 'open' means not yet paid", async () => {
    const all = await view("fy=all");
    const paid = await view("fy=all&status=Payment%20Done");
    expect(paid.matched).toBeGreaterThan(0);
    expect(paid.matched).toBeLessThan(all.matched);
    const r = (await oohBillsReport(ctx(store, "fy=all&status=Payment%20Done")))!;
    expect(r.filters[2]).toBe("Status: Payment Done");
    expect(bills(r).rows).toHaveLength(paid.matched + 1);
    expect(r.keys.find((x) => x.label === "Bills")!.value).toBe(all.cards.bills);
    const open = await view("fy=all&status=open");
    const ro = (await oohBillsReport(ctx(store, "fy=all&status=open")))!;
    expect(ro.filters[2]).toBe("Status: Not yet paid");
    expect(bills(ro).rows).toHaveLength(open.matched + 1);
    expect(open.matched).toBe(all.cards.open);
    // An unknown status falls back to All, as the page does.
    const bad = (await oohBillsReport(ctx(store, "fy=all&status=Nope")))!;
    expect(bad.filters[2]).toBe("Status: All");
    expect(bills(bad).rows).toHaveLength(all.matched + 1);
  });
  it("the search narrows the Bills table and is named; all=0 in the query still gives every bill", async () => {
    const vendor = (await view("fy=all")).rows[0].vendor;
    const q = await view(`fy=all&q=${encodeURIComponent(vendor)}`);
    const all = await view("fy=all");
    expect(q.matched).toBeGreaterThan(0);
    expect(q.matched).toBeLessThan(all.matched);
    const r = (await oohBillsReport(ctx(store, `fy=all&all=0&q=${encodeURIComponent(vendor)}`)))!;
    expect(r.filters[3]).toBe(`Search: ${vendor}`);
    expect(bills(r).rows).toHaveLength(q.matched + 1);
  });
  it("the Business filter keeps only that business's bills, cards and charts", async () => {
    const full = await view("fy=all");
    const b = await view("fy=all", biz);
    expect(b.matched).toBeGreaterThan(0);
    expect(b.matched).toBeLessThan(full.matched);
    const r = (await oohBillsReport(ctx(store, "fy=all", biz)))!;
    expect(r.business).toBe(biz.name);
    expect(r.filters[0]).toBe(`Business: ${biz.name}`);
    expect(bills(r).rows).toHaveLength(b.matched + 1);
    expect(bills(r).rows.slice(0, -1).every((x) => x.cells[9] === biz.name)).toBe(true);
    expect(r.keys.find((x) => x.label === "Bills")!.value).toBe(b.cards.bills);
  });
  it("a set of businesses keeps only the set's bills", async () => {
    const one = await view("fy=all", biz);
    const r = (await oohBillsReport(ctx(store, "fy=all", { slugs: [biz.slug], name: "Your businesses" })))!;
    expect(r.business).toBe("Your businesses");
    expect(bills(r).rows).toHaveLength(one.matched + 1);
    expect(bills(r).rows.slice(0, -1).every((x) => x.cells[9] === biz.name)).toBe(true);
  });
  it("a business with no bills still gives a report: empty Bills table (just the total row) and the charts", async () => {
    const r = (await oohBillsReport(ctx(store, "fy=all", empty)))!;
    expect(r).not.toBeNull();
    expect(bills(r).rows).toHaveLength(1);
    expect(bills(r).rows[0].cells[4]).toBe(0);
    expect(r.keys.find((x) => x.label === "Bills")!.value).toBe(0);
  });
});
