import { SHEET_COLUMN_COUNT, SHEET_NUMBER_COLUMNS } from "./billing-sheet-shape";

// The 5.3 Columns menu: which of the 22 sheet columns this browser hides. Columns are kept by number (0 to 21), since
// the headings follow his file. The table is always drawn with every column; a column is hidden by a class on a scope
// around it (`bs-hide-N`), so the server markup never changes with the ticks. The scope's own rules hide the Nth cell
// of every row, so no cell carries a class for it (Show all draws thousands of rows).

export { SHEET_COLUMN_COUNT };
export const SHEET_COLUMNS_KEY = "aci-billing-sheet-columns";

const isColumn = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < SHEET_COLUMN_COUNT;
const inOrder = (xs: Iterable<number>) => [...new Set(xs)].sort((a, b) => a - b);

/** The stored hidden columns in column order. Nothing stored, anything that is not a list of column numbers, or a list
 *  that hides every column gives the default: every column shown. */
export function parseSheetHidden(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v) || !v.every(isColumn)) return [];
    const hidden = inOrder(v);
    return hidden.length >= SHEET_COLUMN_COUNT ? [] : hidden;
  } catch {
    return [];
  }
}

/** The stored value, or null when there is none or the browser will not read it. Never throws. */
export function readSheetColumns(storage: Pick<Storage, "getItem"> | null): string | null {
  try {
    return storage ? storage.getItem(SHEET_COLUMNS_KEY) : null;
  } catch {
    return null;
  }
}

/** Stores the hidden columns; false when there is no storage or the browser refuses. Never throws. */
export function writeSheetColumns(storage: Pick<Storage, "setItem"> | null, hidden: readonly number[]): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SHEET_COLUMNS_KEY, JSON.stringify(hidden));
    return true;
  } catch {
    return false;
  }
}

/** Shows (`on`) or hides one column; the last column shown stays on. */
export function toggleSheetColumn(hidden: readonly number[], i: number, on: boolean): number[] {
  const next = on ? hidden.filter((h) => h !== i) : inOrder([...hidden, i]);
  return next.length >= SHEET_COLUMN_COUNT ? [...hidden] : next;
}

/** The scope's rules, one per column: while the scope carries `bs-hide-N`, the (N+1)th heading and cell of every row
 *  is hidden. Written out in full so Tailwind finds every class in the source. */
export const SHEET_HIDE_RULES = [
  "[&.bs-hide-0_tr>:nth-child(1)]:hidden", "[&.bs-hide-1_tr>:nth-child(2)]:hidden", "[&.bs-hide-2_tr>:nth-child(3)]:hidden",
  "[&.bs-hide-3_tr>:nth-child(4)]:hidden", "[&.bs-hide-4_tr>:nth-child(5)]:hidden", "[&.bs-hide-5_tr>:nth-child(6)]:hidden",
  "[&.bs-hide-6_tr>:nth-child(7)]:hidden", "[&.bs-hide-7_tr>:nth-child(8)]:hidden", "[&.bs-hide-8_tr>:nth-child(9)]:hidden",
  "[&.bs-hide-9_tr>:nth-child(10)]:hidden", "[&.bs-hide-10_tr>:nth-child(11)]:hidden", "[&.bs-hide-11_tr>:nth-child(12)]:hidden",
  "[&.bs-hide-12_tr>:nth-child(13)]:hidden", "[&.bs-hide-13_tr>:nth-child(14)]:hidden", "[&.bs-hide-14_tr>:nth-child(15)]:hidden",
  "[&.bs-hide-15_tr>:nth-child(16)]:hidden", "[&.bs-hide-16_tr>:nth-child(17)]:hidden", "[&.bs-hide-17_tr>:nth-child(18)]:hidden",
  "[&.bs-hide-18_tr>:nth-child(19)]:hidden", "[&.bs-hide-19_tr>:nth-child(20)]:hidden", "[&.bs-hide-20_tr>:nth-child(21)]:hidden",
  "[&.bs-hide-21_tr>:nth-child(22)]:hidden",
].join(" ");
const LABEL_CLASSES = [
  "hidden [.bs-label-0_&]:inline", "hidden [.bs-label-1_&]:inline", "hidden [.bs-label-2_&]:inline", "hidden [.bs-label-3_&]:inline",
  "hidden [.bs-label-4_&]:inline", "hidden [.bs-label-5_&]:inline", "hidden [.bs-label-6_&]:inline", "hidden [.bs-label-7_&]:inline",
  "hidden [.bs-label-8_&]:inline", "hidden [.bs-label-9_&]:inline", "hidden [.bs-label-10_&]:inline", "hidden [.bs-label-11_&]:inline",
  "hidden [.bs-label-12_&]:inline", "hidden [.bs-label-13_&]:inline", "hidden [.bs-label-14_&]:inline", "hidden [.bs-label-15_&]:inline",
  "hidden [.bs-label-16_&]:inline", "hidden [.bs-label-17_&]:inline", "hidden [.bs-label-18_&]:inline", "hidden [.bs-label-19_&]:inline",
  "hidden [.bs-label-20_&]:inline", "hidden [.bs-label-21_&]:inline",
];

/** The class on the totals label in text column `i`: shown only while the scope carries `bs-label-i`. */
export const labelClass = (i: number): string => LABEL_CLASSES[i];

/** The first text column still shown, where the totals row prints its label; null when every text column is hidden. */
export function labelColumn(hidden: readonly number[]): number | null {
  return Array.from({ length: SHEET_COLUMN_COUNT }, (_, i) => i).find((i) => !hidden.includes(i) && !SHEET_NUMBER_COLUMNS.includes(i)) ?? null;
}

/** The scope's classes: one `bs-hide-N` per hidden column, and `bs-label-N` for the label column (labelColumn). */
export function scopeClass(hidden: readonly number[]): string {
  const label = labelColumn(hidden);
  return [...hidden.map((i) => `bs-hide-${i}`), ...(label === null ? [] : [`bs-label-${label}`])].join(" ");
}

/** The phone card's own title column on a row (ROW_TITLE in components/ui/table-phone.ts; not imported, so this
 *  client island's helpers import only the sheet's shape). */
const ROW_TITLE = "data-phone-row-title";
/** The sheet table's own phone title column (labelTable's default: the sheet passes none). */
const TABLE_TITLE = 0;

type TotalsRow = { getAttribute(name: string): string | null; setAttribute(name: string, value: string): void; removeAttribute(name: string): void };

/** Points the totals row's phone card title at the label column, so the card keeps "Column totals" as its title when
 *  SL is hidden. One query per Columns change, no style reads (the sheet has 65,000 cells). The table's phone watcher
 *  sees the attribute change and relabels the card. No label column, or the label column is the table's own title (0,
 *  SL shown): no row title, the table's own again. Only a change is written: any write sets off that relabel of the
 *  whole table, so a fresh sheet with nothing hidden writes nothing. */
export function titleTotals(scope: { querySelector(selector: string): TotalsRow | null } | null, hidden: readonly number[]): void {
  const row = scope?.querySelector("tr[data-total-row]");
  if (!row) return;
  const label = labelColumn(hidden);
  const want = label === null || label === TABLE_TITLE ? null : String(label);
  if (row.getAttribute(ROW_TITLE) === want) return;
  if (want === null) row.removeAttribute(ROW_TITLE);
  else row.setAttribute(ROW_TITLE, want);
}
