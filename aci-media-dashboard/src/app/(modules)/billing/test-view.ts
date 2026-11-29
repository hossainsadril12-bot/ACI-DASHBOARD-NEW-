import type { BillingData } from "@/lib/ingest/readers/billing";
import { BL, billingOverview, vendorStatement, type BillingParams, type Business } from "@/lib/pages/billing";

// A small billing dataset for the 5.1 and 5.2 render tests. The components only render the views; the numbers are the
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
