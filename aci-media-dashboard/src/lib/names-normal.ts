/** The longest business, brand or category name the lists take (spaces squeezed). Pure, so client code can use it. */
export const MAX_NAME_CHARS = 120;

/** The one name normaliser: trim, collapse whitespace, lower-case. Pure, so client code can use it. */
export function normName(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}
