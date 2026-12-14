/** The longest business, brand or category name the lists take (spaces squeezed). Pure, so client code can use it. */
export const MAX_NAME_CHARS = 120;

/** The one name normaliser: trim, collapse whitespace, lower-case. Pure, so client code can use it. */
export function normName(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

const NOT_NAMES = new Set(["", "others", "total", "all"]);

/** Blank, "Others", "Total" or "All" (by normName): a row that is never a brand or competitor name. Pure, so client code can use it. */
export const isNotName = (s: string) => NOT_NAMES.has(normName(s));
