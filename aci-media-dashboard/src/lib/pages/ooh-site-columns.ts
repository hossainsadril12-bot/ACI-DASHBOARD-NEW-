// The 2.3 sites table's Columns menu: which columns this browser hides. Location (cell 3) and the admin's Edit cell are
// always shown and are not listed. The table is always drawn with every column; a column is hidden by a class on a
// scope around it (`oc-hide-<id>`), whose rules hide that cell of every row, as the billing sheet does (5.3).

export type OohColumnId = "sl" | "photo" | "division" | "brand" | "size" | "vendor" | "business" | "status" | "period" | "cost" | "perMonth" | "fy" | "pin";
export const OOH_COLUMN_IDS: readonly OohColumnId[] = ["sl", "photo", "division", "brand", "size", "vendor", "business", "status", "period", "cost", "perMonth", "fy", "pin"];
export const OOH_DEFAULT_HIDDEN: readonly OohColumnId[] = ["sl", "size", "vendor", "period", "perMonth"];
export const OOH_COLUMNS_KEY = "aci-ooh-sites-columns";

const isId = (x: unknown): x is OohColumnId => typeof x === "string" && (OOH_COLUMN_IDS as readonly string[]).includes(x);
const inOrder = (xs: Iterable<OohColumnId>) => { const set = new Set(xs); return OOH_COLUMN_IDS.filter((id) => set.has(id)); };

/** The stored hidden columns in menu order. Nothing stored, or anything that is not a list of known ids, gives the default. */
export function parseOohHidden(raw: string | null): OohColumnId[] {
  if (!raw) return [...OOH_DEFAULT_HIDDEN];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) && v.every(isId) ? inOrder(v) : [...OOH_DEFAULT_HIDDEN];
  } catch {
    return [...OOH_DEFAULT_HIDDEN];
  }
}

/** The stored value, or null when there is none or the browser will not read it. Never throws. */
export function readOohColumns(storage: Pick<Storage, "getItem"> | null): string | null {
  try {
    return storage ? storage.getItem(OOH_COLUMNS_KEY) : null;
  } catch {
    return null;
  }
}

/** Stores the hidden columns; false when there is no storage or the browser refuses. Never throws. */
export function writeOohColumns(storage: Pick<Storage, "setItem"> | null, hidden: readonly OohColumnId[]): boolean {
  if (!storage) return false;
  try {
    storage.setItem(OOH_COLUMNS_KEY, JSON.stringify(hidden));
    return true;
  } catch {
    return false;
  }
}

/** Shows (`on`) or hides one column. */
export function toggleOohColumn(hidden: readonly OohColumnId[], id: OohColumnId, on: boolean): OohColumnId[] {
  return on ? hidden.filter((h) => h !== id) : inOrder([...hidden, id]);
}

/** The scope's rules: while the scope carries `oc-hide-<id>`, that column's heading and cell of every row is hidden.
 *  Written out in full so Tailwind finds every class in the source. Positions: Location is 3 and never hidden. */
export const OOH_HIDE_RULES = [
  "[&.oc-hide-sl_tr>:nth-child(1)]:hidden", "[&.oc-hide-photo_tr>:nth-child(2)]:hidden", "[&.oc-hide-division_tr>:nth-child(4)]:hidden",
  "[&.oc-hide-brand_tr>:nth-child(5)]:hidden", "[&.oc-hide-size_tr>:nth-child(6)]:hidden", "[&.oc-hide-vendor_tr>:nth-child(7)]:hidden",
  "[&.oc-hide-business_tr>:nth-child(8)]:hidden", "[&.oc-hide-status_tr>:nth-child(9)]:hidden", "[&.oc-hide-period_tr>:nth-child(10)]:hidden",
  "[&.oc-hide-cost_tr>:nth-child(11)]:hidden", "[&.oc-hide-perMonth_tr>:nth-child(12)]:hidden", "[&.oc-hide-fy_tr>:nth-child(13)]:hidden",
  "[&.oc-hide-pin_tr>:nth-child(14)]:hidden",
].join(" ");

export const oohScopeClass = (hidden: readonly OohColumnId[]): string => hidden.map((id) => `oc-hide-${id}`).join(" ");
