import { SHEET_NUMBER_COLUMNS } from "@/lib/pages/billing";

// The 5.3 Columns menu: which of the 22 sheet columns this browser hides. Columns are kept by number (0 to 21), since
// the headings follow his file. The table is always drawn with every column; a column is hidden by a class on a scope
// around it (`bs-hide-N`), so the server markup never changes with the ticks.

export const SHEET_COLUMNS_KEY = "aci-billing-sheet-columns";
export const SHEET_COLUMN_COUNT = 22;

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

// Written out in full so Tailwind finds every class in the source.
const COLUMN_CLASSES = [
  "[.bs-hide-0_&]:hidden", "[.bs-hide-1_&]:hidden", "[.bs-hide-2_&]:hidden", "[.bs-hide-3_&]:hidden", "[.bs-hide-4_&]:hidden", "[.bs-hide-5_&]:hidden",
  "[.bs-hide-6_&]:hidden", "[.bs-hide-7_&]:hidden", "[.bs-hide-8_&]:hidden", "[.bs-hide-9_&]:hidden", "[.bs-hide-10_&]:hidden", "[.bs-hide-11_&]:hidden",
  "[.bs-hide-12_&]:hidden", "[.bs-hide-13_&]:hidden", "[.bs-hide-14_&]:hidden", "[.bs-hide-15_&]:hidden", "[.bs-hide-16_&]:hidden", "[.bs-hide-17_&]:hidden",
  "[.bs-hide-18_&]:hidden", "[.bs-hide-19_&]:hidden", "[.bs-hide-20_&]:hidden", "[.bs-hide-21_&]:hidden",
];
const LABEL_CLASSES = [
  "hidden [.bs-label-0_&]:inline", "hidden [.bs-label-1_&]:inline", "hidden [.bs-label-2_&]:inline", "hidden [.bs-label-3_&]:inline",
  "hidden [.bs-label-4_&]:inline", "hidden [.bs-label-5_&]:inline", "hidden [.bs-label-6_&]:inline", "hidden [.bs-label-7_&]:inline",
  "hidden [.bs-label-8_&]:inline", "hidden [.bs-label-9_&]:inline", "hidden [.bs-label-10_&]:inline", "hidden [.bs-label-11_&]:inline",
  "hidden [.bs-label-12_&]:inline", "hidden [.bs-label-13_&]:inline", "hidden [.bs-label-14_&]:inline", "hidden [.bs-label-15_&]:inline",
  "hidden [.bs-label-16_&]:inline", "hidden [.bs-label-17_&]:inline", "hidden [.bs-label-18_&]:inline", "hidden [.bs-label-19_&]:inline",
  "hidden [.bs-label-20_&]:inline", "hidden [.bs-label-21_&]:inline",
];

/** The class on every cell of column `i`: hidden while the scope carries `bs-hide-i`. */
export const columnClass = (i: number): string => COLUMN_CLASSES[i];
/** The class on the totals label in text column `i`: shown only while the scope carries `bs-label-i`. */
export const labelClass = (i: number): string => LABEL_CLASSES[i];

/** The scope's classes: one `bs-hide-N` per hidden column, and `bs-label-N` for the first text column still shown,
 *  where the totals row prints its label. */
export function scopeClass(hidden: readonly number[]): string {
  const label = Array.from({ length: SHEET_COLUMN_COUNT }, (_, i) => i).find((i) => !hidden.includes(i) && !SHEET_NUMBER_COLUMNS.includes(i));
  return [...hidden.map((i) => `bs-hide-${i}`), ...(label === undefined ? [] : [`bs-label-${label}`])].join(" ");
}
