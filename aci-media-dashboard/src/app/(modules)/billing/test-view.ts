import type { BillboardRow } from "@/lib/ingest/readers/billboard";
import type { BillingData } from "@/lib/ingest/readers/billing";
import { BL, RAW, billingOverview, billingSheet, vendorStatement, type BillingParams, type Business, type SheetParams } from "@/lib/pages/billing";
import { oohBills, type OohParams } from "@/lib/pages/ooh-bills";

// Small datasets for the 5.1 to 5.4 render tests. The components only render the views; the numbers are the
// builder's own tests' job, so these figures are picked to make the printed text easy to check by hand.

type Cell = BillingData["bl"][number][number];
type Spec = {
  vendor: string; biz: string; brand: string; month: string | null; monthText: string; media: string; mediaRaw: string; po: string; inv: string;
  poAmt: number; billed: number; unbilled: number; asf: number; vat: number;
};

function line(o: Partial<Spec>): Cell[] {
  const s: Spec = {
    vendor: "Alpha Media", biz: "Toiletries", brand: "Savlon Soap", month: "2026-08", monthText: "Aug'26", media: "TV", mediaRaw: "TVC", po: "P1", inv: "I1",
    poAmt: 0, billed: 0, unbilled: 0, asf: 0, vat: 0, ...o,
  };
  const r: Cell[] = Array(19).fill(null);
  r[BL.VENDOR] = s.vendor; r[BL.BIZ_GROUP] = "Others"; r[BL.BIZ] = s.biz; r[BL.BRAND] = s.brand; r[BL.MONTH] = s.month; r[BL.MONTH_TEXT] = s.monthText;
  r[BL.MEDIA] = s.media; r[BL.MEDIA_RAW] = s.mediaRaw; r[BL.PO] = s.po; r[BL.INVOICE] = s.inv;
  r[BL.PO_AMOUNT] = s.poAmt; r[BL.BILLED] = s.billed; r[BL.UNBILLED] = s.unbilled; r[BL.ASF] = s.asf; r[BL.VAT] = s.vat;
  r[BL.REMIT_TAX] = 0; r[BL.NET_BILL] = 0; r[BL.SPLIT] = 0; r[BL.NOTE] = "";
  return r;
}

/** FY 2026-27: Alpha Media (Jul, Aug), Beta Ads (Sep), a vendor whose name holds markup (Oct). FY 2025-26: one Beta Ads line. */
export const LINES: Cell[][] = [
  line({ po: "P1", inv: "I1", poAmt: 2_000_000, billed: 1_500_000, unbilled: 500_000, asf: 100_000, vat: 200_000 }),
  line({ biz: "Hygiene", brand: "Freedom", month: "2026-07", monthText: "Jul'26", media: "Digital", mediaRaw: "Digital", po: "P2", inv: "I2", poAmt: 1_000_000, billed: 1_000_000 }),
  line({ vendor: "Beta Ads", biz: "Foods", brand: "Mustard Oil", month: "2026-09", monthText: "Sep'26", media: "Print", mediaRaw: "Newspaper", po: "P3", inv: "I3", poAmt: 3_500_000, billed: 1_000_000, unbilled: 2_000_000, vat: 100_000 }),
  line({ vendor: "Gamma <b>Ads</b>", biz: "Rice", brand: "Rice", month: "2026-10", monthText: "Oct'26", media: "Digital", mediaRaw: "Digital", po: "P5", inv: "I5" }),
  line({ vendor: "Beta Ads", month: "2025-12", monthText: "Dec'25", media: "Radio", mediaRaw: "Radio", po: "P4", inv: "I4", poAmt: 800_000, billed: 800_000 }),
];

const LISTED: Record<string, { slug: string; name: string }> = { toiletries: { slug: "toiletries", name: "Toiletries" }, hygiene: { slug: "hygiene", name: "Hygiene" } };
export const businessOf = (name: string) => LISTED[name.toLowerCase()] ?? null;
export const brandOf = () => null;

export const P = (p: Partial<BillingParams> = {}): BillingParams => ({ fy: null, vendor: null, ...p });
export const overviewView = (p: Partial<BillingParams> = {}, business: Business = null) =>
  billingOverview({ bl: LINES, businessOf, brandOf, business, params: P(p) });
export const vendorView = (p: Partial<BillingParams> = {}, business: Business = null) =>
  vendorStatement({ bl: LINES, businessOf, brandOf, business, params: P(p) });
export const SALT: Business = { slug: "salt", name: "Salt" };

// ---- 5.3: his Master sheet as it is -------------------------------------------------------------------------------

type RawCell = BillingData["br"]["r"][number][number];
export const SHEET_HEADINGS = [
  "SL", "Media/ Vendor", "Business", "Brand", "Month", "Media", "PO Number", "PO Amount (W/H VAT)", "PO Amount (incl. VAT)", "Invoice No", "Bill Amount", "Net Bill",
  "ASF", "Remittance Tax", "ADD Cost", "VAT", "Unbilled Amount", "Chalan", "Bill qty", "Cheque No", "Remarks", "Location",
];
function raw(o: Partial<Record<keyof typeof RAW, RawCell>>): RawCell[] {
  const r: RawCell[] = Array(24).fill(null);
  const base = { SL: 1, VENDOR: "Alpha Media", BIZ: "Toiletries", BRAND: "Savlon Soap", MONTH_TEXT: "Aug'26", MEDIA: "TVC", PO: 2601000001, INVOICE: "I1", BIZ_GROUP: "Toiletries", MONTH: "2026-08" };
  for (const [k, v] of Object.entries({ ...base, ...o })) r[RAW[k as keyof typeof RAW]] = v ?? null;
  return r;
}
/** FY 2026-27: three lines (one from a vendor whose name holds markup); FY 2025-26: one line. */
export const SHEET_ROWS_FIXTURE: RawCell[][] = [
  raw({ SL: 1, PO_EX_VAT: 1000.5, PO_AMOUNT: 1150.25, BILLED: 1000, UNBILLED: 150.25, BILL_QTY: 1, REMARKS: "Provision pending", LOCATION: "Dhaka" }),
  raw({ SL: 2, VENDOR: "Beta Ads", BIZ: "Hygiene", BRAND: "Freedom", MEDIA: "Digital", INVOICE: "D277", PO_AMOUNT: 2000, BILLED: 2000, UNBILLED: 0, VAT: 300, BILL_QTY: 0.3549 }),
  raw({ SL: 3, VENDOR: "Gamma <b>Ads</b>", BIZ: "Foods", MEDIA: "Print", PO_AMOUNT: 500, UNBILLED: "-", NET_BILL: 1_234_567.891 }),
  raw({ SL: 4, MONTH: "2025-12", MONTH_TEXT: "Dec'25", PO_AMOUNT: 800, BILLED: 800 }),
];
export const SP = (p: Partial<SheetParams> = {}): SheetParams => ({ fy: null, q: null, unbilled: false, all: false, ...p });
export const sheetView = (p: Partial<SheetParams> = {}, business: Business = null) =>
  billingSheet({ br: { h: SHEET_HEADINGS, r: SHEET_ROWS_FIXTURE }, businessOf, brandOf, business, params: SP(p) });

// ---- 5.4: the billboard bills ---------------------------------------------------------------------------------------

export const LEGEND = ["Payment Done", "Cheque in Hand", "Finance/Audit", "Bill Error/DOC Problem", "Cheque in Counter"];
function bill(o: Partial<BillboardRow>): BillboardRow {
  return {
    sl0: null, v: "Ittadi Ad", po: "PO-1", bill: "B-1", poa: 0, ba: 0, diff: 0, st: "2026-08-01", en: "2026-08-31", sb: "2026-09-05", pr: null, stR: null, enR: null,
    biz: "Toiletries", bz: "Toiletries", b: "Savlon Soap", billc: null, chq: null, loc: "Dhaka", cm: "", show: "", status: "Payment Done", sl: 1, ...o,
  };
}
/** FY 2026-27 by submit date: sl 1 to 4; FY 2025-26: sl 5. */
export const BILLS: BillboardRow[] = [
  bill({ sl: 1, po: "2412001604", bill: "811/25", poa: 1_000_000, ba: 600_000, diff: 400_000, cm: "First Payment 50%" }),
  bill({ sl: 2, v: "Visiontec <i>Ltd</i>", biz: "Hygiene", b: "Freedom", poa: 500_000, ba: 500_000, status: "Finance/Audit", st: null, stR: "Aug'25", loc: "Tangail" }),
  bill({ sl: 3, v: "Visiontec <i>Ltd</i>", biz: "AI", b: "Mustard Oil", poa: 300_000, ba: 200_000, diff: 100_000, status: "Unmarked", st: "2026-04-01", en: "2026-03-31", pr: "2026-10-02" }),
  bill({ sl: 4, poa: 50_000, ba: 50_000, status: "Cheque in Hand", billc: "Full payment 100%", chq: 1234, sb: null, sbR: "5th Oct", sl0: 4 }),
  bill({ sl: 5, poa: 7_000, ba: 7_000, sb: "2026-06-30" }),
];
export const OP = (p: Partial<OohParams> = {}): OohParams => ({ fy: null, q: null, status: null, all: false, ...p });
export const oohView = (p: Partial<OohParams> = {}, business: Business = null, legendColors?: Record<string, string>) =>
  oohBills({ data: { legend: LEGEND, ...(legendColors ? { legendColors } : {}), rows: BILLS }, businessOf, brandOf, business, params: OP(p) });
