// The shape of his Master sheet as 5.3 shows it. Imports nothing, so the Columns menu (a client island) can use it
// without pulling the billing builders into the browser.

/** The `br.r` columns: his 22 Master columns as readBilling keeps them, then the reader's two hidden fields. */
export const RAW = {
  SL: 0, VENDOR: 1, BIZ: 2, BRAND: 3, MONTH_TEXT: 4, MEDIA: 5, PO: 6, PO_EX_VAT: 7, PO_AMOUNT: 8, INVOICE: 9, BILLED: 10, NET_BILL: 11,
  ASF: 12, REMIT_TAX: 13, ADD_COST: 14, VAT: 15, UNBILLED: 16, CHALAN: 17, BILL_QTY: 18, CHEQUE: 19, REMARKS: 20, LOCATION: 21,
  BIZ_GROUP: 22, // his fixed grouping; not used (the catalog decides)
  MONTH: 23, // "YYYY-MM", or null when the month text can't be read
} as const;
/** The sheet columns 5.3 shows (SL to Location). */
export const SHEET_COLUMN_COUNT = 22;
/** The 9 amount columns: right-aligned, grouped, and totalled. */
export const SHEET_NUMBER_COLUMNS: readonly number[] = [RAW.PO_EX_VAT, RAW.PO_AMOUNT, RAW.BILLED, RAW.NET_BILL, RAW.ASF, RAW.REMIT_TAX, RAW.ADD_COST, RAW.VAT, RAW.UNBILLED];
