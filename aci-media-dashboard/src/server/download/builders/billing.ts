import type { Report, ReportChart, ReportColumn, ReportKey, ReportRow, ReportTable } from "@/lib/export/report";
// Page colours: UNBILLED_BG is bg-amber-500; BILLED_BG is bg-primary = chart-1, which is the writer's own purple (null).
const AMBER_500 = "#f59e0b";
import type { BillingData } from "@/lib/ingest/readers/billing";
import {
  RAW, SHEET_NUMBER_COLUMNS, SHEET_TOTALS_LABEL, billingOverview, billingSheet, parseBillingParams, parseSheetParams, vendorStatement,
  type GroupRow, type OverviewView, type SheetView, type VendorView,
} from "@/lib/pages/billing";
import { getCatalog } from "@/store/catalog";
import { getActiveData } from "@/store/datasets";
import { queryToSearchParams, type ReportBuilder } from "../pages";

// 5.1 Billing Overview, 5.2 Vendor Statement and 5.3 Media Billing Data Sheet as reports: the same recipe as each page
// (the active billing dataset, the catalog, the page's own parser), so the figures are the page's. Units follow each
// page: cards, 5.1 tables and the 5.2 vendor list are BDT Mn; the 5.2 statement and the 5.3 sheet are BDT.

export const OVERVIEW_TITLE = "Billing Overview";
export const OVERVIEW_SUBLINE = "Purchase orders, vendor bills and unbilled balance · BDT Mn, incl. VAT";
export const VENDOR_TITLE = "Vendor Statement";
export const VENDOR_SUBLINE = "Statement of POs and bills for one vendor · BDT";
export const SHEET_TITLE = "Media Billing Data Sheet";
export const SHEET_SUBLINE = "Every line and every column of the Dashboard Media Final sheet · BDT";

const col = (heading: string, kind: ReportColumn["kind"] = "text"): ReportColumn => ({ heading, kind });
/** Whole paisa: the sums carry float noise past it. */
const bdt = (n: number) => Math.round(n * 100) / 100;
const frac = (pct: number | null) => (pct === null ? null : pct / 100);

type Active = { data: BillingData } | null | undefined;
/** 5.1 and 5.2 show their Download menu exactly when the builder returns a report: the dataset has at least one cleaned line. */
export const billingHasReport = (active: Active): boolean => !!active && active.data.bl.length > 0;
/** 5.3 likewise: the dataset has at least one sheet line. */
export const sheetHasReport = (active: Active): boolean => !!active && active.data.br.r.length > 0;

async function load(store: Parameters<ReportBuilder>[0]["store"]) {
  const [active, catalog] = await Promise.all([getActiveData<BillingData>(store, "billing"), getCatalog(store)]);
  return { active, catalog };
}

// ---- 5.1 ----

function overviewKeys(v: OverviewView): ReportKey[] {
  const c = v.cards;
  const mn = (label: string, value: number): ReportKey => ({ label, value, unit: "BDT Mn", kind: "dec" });
  return [
    mn("PO value", c.po), mn("Billed", c.billed), { label: "Billed % of PO value", value: frac(c.billedPct), unit: "", kind: "pct" },
    mn("Unbilled balance", c.unbilled), mn("ASF", c.asf), mn("VAT", c.vat),
    { label: "POs", value: c.pos, unit: "", kind: "int" }, { label: "Invoices", value: c.invoices, unit: "", kind: "int" },
    { label: "Lines still open", value: c.openLines, unit: "", kind: "int" },
  ];
}

function groupTable(title: string, noun: string, rows: GroupRow[]): ReportTable {
  return {
    title,
    columns: [col(noun), col("PO value (BDT Mn)", "dec"), col("Billed (BDT Mn)", "dec"), col("Unbilled (BDT Mn)", "dec"), col("Billed %", "pct")],
    rows: rows.map((r) => ({ cells: [r.name, r.po, r.billed, r.unbilled, frac(r.pct)] })),
  };
}

export const overviewReport: ReportBuilder = async ({ store, business, query, today }) => {
  const { active, catalog } = await load(store);
  if (!active || !billingHasReport(active)) return null;
  const v = billingOverview({ bl: active.data.bl, businessOf: catalog.businessOf, brandOf: catalog.brandOf, business, params: parseBillingParams(queryToSearchParams(query)) });
  const billed = v.chart.columns.length > 0, unbilled = v.unbilledByMedia.length > 0;
  // The page's two cards: billed and unbilled stacked per period (never the sum), and unbilled balance by media.
  const charts: ReportChart[] = [
    ...(billed ? [{ title: v.chart.title, unit: "BDT Mn", kind: "columns" as const, table: 3, label: 0, series: [2, 3], colors: [null, AMBER_500] }] : []),
    ...(unbilled ? [{ title: "Unbilled balance by media", unit: "BDT Mn", kind: "bars" as const, table: 2, label: 0, series: [1], colors: [AMBER_500] }] : []),
  ];
  const report: Report = {
    title: OVERVIEW_TITLE,
    subtitle: OVERVIEW_SUBLINE,
    business: business?.name ?? null,
    filters: [`Business: ${business?.name ?? "All"}`, v.fyLabel],
    downloadedOn: today,
    keys: overviewKeys(v),
    tables: [
      groupTable("By media", "Media", v.byMedia),
      groupTable("By business", "Business", v.byBusiness),
      {
        title: "Unbilled by media",
        columns: [col("Media"), col("Unbilled (BDT Mn)", "dec"), col("Billed (BDT Mn)", "dec")],
        rows: v.unbilledByMedia.map((r) => ({ cells: [r.name, r.unbilled, r.billed] })),
      },
      {
        title: "Billed vs unbilled",
        columns: [col("Period"), col("PO value (BDT Mn)", "dec"), col("Billed (BDT Mn)", "dec"), col("Unbilled (BDT Mn)", "dec"), col("Billed + unbilled (BDT Mn)", "dec"), col("Lines", "int")],
        rows: v.chart.columns.map((c) => ({ cells: [c.label, c.po, c.billed, c.unbilled, c.total, c.lines] })),
      },
    ],
    ...(charts.length ? { charts } : {}),
  };
  return report;
};

// ---- 5.2 ----

function vendorKeys(v: VendorView): ReportKey[] {
  const c = v.cards;
  if (!c) return [];
  const mn = (label: string, value: number): ReportKey => ({ label, value, unit: "BDT Mn", kind: "dec" });
  const n = (label: string, value: number): ReportKey => ({ label, value, unit: "", kind: "int" });
  return [
    mn("PO value", c.po), mn("Billed", c.billed), { label: "Billed % of PO value", value: frac(c.billedPct), unit: "", kind: "pct" }, mn("Unbilled balance", c.unbilled),
    n("PO / invoice lines", c.lines), n("Lines open", c.openLines), { label: "Share of all POs", value: frac(c.share), unit: "", kind: "pct" },
    n("Rank", c.rank), n("Vendors", c.of),
  ];
}

function statementTable(v: VendorView): ReportTable | null {
  const st = v.statement;
  if (!st || !v.vendor) return null;
  const t = st.total;
  const rows: ReportRow[] = st.lines.map((l) => ({
    cells: [l.month, l.po, l.invoice, l.business, l.brands, l.media, bdt(l.poAmount), bdt(l.billed), bdt(l.unbilled), bdt(l.asf), bdt(l.vat), bdt(l.running)],
  }));
  rows.push({ cells: ["Total", "", "", "", "", "", bdt(t.poAmount), bdt(t.billed), bdt(t.unbilled), bdt(t.asf), bdt(t.vat), null], total: true });
  return {
    title: `Statement ${v.vendor}`,
    columns: [
      col("Month"), col("PO no."), col("Invoice"), col("Business"), col("Brand(s)"), col("Media"),
      col("PO amount (BDT)", "dec"), col("Billed (BDT)", "dec"), col("Unbilled (BDT)", "dec"), col("ASF (BDT)", "dec"), col("VAT (BDT)", "dec"), col("Running unbilled (BDT)", "dec"),
    ],
    rows,
  };
}

export const vendorReport: ReportBuilder = async ({ store, business, query, today }) => {
  const { active, catalog } = await load(store);
  if (!active || !billingHasReport(active)) return null;
  const v = vendorStatement({ bl: active.data.bl, businessOf: catalog.businessOf, brandOf: catalog.brandOf, business, params: parseBillingParams(queryToSearchParams(query)) });
  const vendors: ReportTable = {
    title: "Vendors",
    columns: [col("Vendor"), col("Lines", "int"), col("PO value (BDT Mn)", "dec"), col("Billed (BDT Mn)", "dec"), col("Unbilled (BDT Mn)", "dec"), col("Billed %", "pct")],
    rows: v.vendors.map((x) => ({ cells: [x.name, x.lines, x.po, x.billed, x.unbilled, frac(x.pct)] })),
  };
  const report: Report = {
    title: VENDOR_TITLE,
    subtitle: VENDOR_SUBLINE,
    business: business?.name ?? null,
    filters: [`Business: ${business?.name ?? "All"}`, v.fyLabel, ...(v.vendor ? [`Vendor: ${v.vendor}`] : [])],
    downloadedOn: today,
    keys: vendorKeys(v),
    tables: [vendors, statementTable(v)].filter((t): t is ReportTable => t !== null),
  };
  return report;
};

// ---- 5.3 ----

const AMOUNT = new Set<number>(SHEET_NUMBER_COLUMNS);

/** The columns the PDF shows of the wide master sheet (the Excel download has all 22). */
const SHEET_MAIN = [
  "SL", "Media/ Vendor", "Business", "Brand", "Month", "Media", "PO Number", "PO Amount (incl. VAT) (BDT)", "Bill Amount (BDT)", "Unbilled Amount (BDT)",
];

function sheetTable(v: SheetView): ReportTable {
  const columns = v.columns.map((c, i): ReportColumn =>
    AMOUNT.has(i) ? col(`${c.heading} (BDT)`, "dec") : i === RAW.SL ? col(c.heading, "serial") : i === RAW.BILL_QTY ? col(c.heading, "pct") : col(c.heading));
  // His cell as it is: an amount stays a number (his text in an amount column, such as "-", stays text), Bill qty is a
  // fraction, every other column is his text.
  const rows: ReportRow[] = v.raw.map((r) => ({
    cells: columns.map((c, i) => {
      const x = r[i];
      if (x == null) return null;
      if (c.kind === "text") return String(x);
      return typeof x === "number" ? x : String(x);
    }),
  }));
  rows.push({ cells: columns.map((c, i) => (AMOUNT.has(i) ? v.totals[i] : i === RAW.VENDOR ? SHEET_TOTALS_LABEL : null)), total: true });
  return { title: "Master sheet", columns, rows, main: SHEET_MAIN };
}

export const sheetReport: ReportBuilder = async ({ store, business, query, today }) => {
  const { active, catalog } = await load(store);
  if (!active || !sheetHasReport(active)) return null;
  // Every row: the page's 100-line cut (and its Show all link) does not apply to a download.
  const v = billingSheet({
    br: active.data.br, businessOf: catalog.businessOf, brandOf: catalog.brandOf, business, params: { ...parseSheetParams(queryToSearchParams(query)), all: true },
  });
  const report: Report = {
    title: SHEET_TITLE,
    subtitle: SHEET_SUBLINE,
    business: business?.name ?? null,
    filters: [`Business: ${business?.name ?? "All"}`, v.fyLabel, `Search: ${v.q || "none"}`, `Unbilled only: ${v.unbilled ? "Yes" : "No"}`],
    downloadedOn: today,
    keys: [
      { label: "Lines", value: v.matched, unit: "", kind: "int" },
    ],
    tables: [sheetTable(v)],
  };
  return report;
};
