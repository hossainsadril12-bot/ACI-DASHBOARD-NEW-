import type { Report, ReportColumn, ReportKey, ReportRow, ReportTable } from "@/lib/export/report";
import type { BillboardData } from "@/lib/ingest/readers/billboard";
import { OOH_HEADINGS, oohBills, oohSubline, oohTotalLabel, parseOohParams, type OohDate, type OohView } from "@/lib/pages/ooh-bills";
import { getCatalog } from "@/store/catalog";
import { getActiveData } from "@/store/datasets";
import { queryToSearchParams, type ReportBuilder } from "../pages";

// 5.4 OOH Media Bill Details as a report: the same recipe as the page (the active billboard bills, the catalog, the
// page's own parser), with every bill (the page's 60-bill cut does not apply). Cards and charts are BDT Mn; the bills
// table is BDT. A date he typed as text is written as that text; a readable date is a real date.

export const OOH_BILLS_TITLE = "OOH Media Bill Details";

const col = (heading: string, kind: ReportColumn["kind"] = "text"): ReportColumn => ({ heading, kind });
const dateCell = (d: OohDate): string | null => d.iso ?? (d.text || null);

/** 5.4 shows its Download menu exactly when the builder returns a report: the dataset has at least one bill. */
export const oohBillsHasReport = (active: { data: BillboardData } | null | undefined): boolean => !!active && active.data.rows.length > 0;

function keys(v: OohView): ReportKey[] {
  const c = v.cards;
  const mn = (label: string, value: number): ReportKey => ({ label, value, unit: "BDT Mn", kind: "dec" });
  return [
    { label: "Bills", value: c.bills, unit: "", kind: "int" }, { label: "Not yet paid", value: c.open, unit: "", kind: "int" },
    mn("PO amount", c.po), mn("Bill amount", c.billed), mn("Paid", c.paid), mn("Awaiting payment", c.awaiting), mn("PO balance after these bills", c.balance),
  ];
}

function billsTable(v: OohView): ReportTable {
  // SL, then the three BDT columns (PO Amount, Bill Amount, Bill Difference) carry the unit in the heading.
  const money = new Set([4, 5, 6]);
  const kinds: ReportColumn["kind"][] = ["int", "text", "text", "text", "dec", "dec", "dec", "date", "date", "text", "text", "date", "date", "text", "text", "text", "text", "text"];
  const columns = OOH_HEADINGS.map((h, i) => col(money.has(i) ? `${h} (BDT)` : h, kinds[i]));
  const rows: ReportRow[] = v.rows.map((r) => ({
    cells: [
      r.sl, r.vendor, r.po, r.bill, r.poAmount, r.billAmount, r.diff, dateCell(r.start), dateCell(r.end), r.business, r.brand,
      dateCell(r.submit), dateCell(r.payReq), r.billNote, r.cheque, r.location, r.comments, r.status,
    ],
  }));
  const t = v.total;
  rows.push({ cells: [oohTotalLabel(t.bills), "", "", "", t.poAmount, t.billAmount, t.diff, ...Array<null>(11).fill(null)], total: true });
  return { title: "Bills", columns, rows };
}

export const oohBillsReport: ReportBuilder = async ({ store, business, query, today }) => {
  const [active, catalog] = await Promise.all([getActiveData<BillboardData>(store, "billboard"), getCatalog(store)]);
  if (!active || !oohBillsHasReport(active)) return null;
  // Every bill: the page's 60-bill cut (and its Show all link) does not apply to a download.
  const v = oohBills({
    data: active.data, businessOf: catalog.businessOf, brandOf: catalog.brandOf, business, params: { ...parseOohParams(queryToSearchParams(query)), all: true },
  });
  const status = v.chips.find((c) => c.active)?.label.replace(/ \(\d+\)$/, "") ?? "All";
  const report: Report = {
    title: OOH_BILLS_TITLE,
    subtitle: oohSubline(active.createdAt),
    business: business?.name ?? null,
    filters: [`Business: ${business?.name ?? "All"}`, v.fyLabel, `Status: ${status}`, `Search: ${v.q || "none"}`],
    downloadedOn: today,
    keys: keys(v),
    tables: [
      {
        title: "By status",
        columns: [col("Status"), col("Bill amount (BDT Mn)", "dec"), col("Bills", "int")],
        rows: v.byStatus.map((s) => ({ cells: [s.status, s.amount, s.count] })),
      },
      {
        title: "By vendor",
        columns: [col("Vendor"), col("Paid (BDT Mn)", "dec"), col("Awaiting payment (BDT Mn)", "dec"), col("Total (BDT Mn)", "dec")],
        rows: v.byVendor.map((x) => ({ cells: [x.name, x.paid, x.awaiting, x.total] })),
      },
      billsTable(v),
    ],
  };
  return report;
};
