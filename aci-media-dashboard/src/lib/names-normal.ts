/** The longest business, brand or category name the lists take (spaces squeezed). Pure, so client code can use it. */
export const MAX_NAME_CHARS = 120;

/** The one name normaliser: trim, collapse whitespace, lower-case. Pure, so client code can use it. */
export function normName(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

const NOT_NAMES = new Set(["", "others", "total", "all"]);

/** Blank, "Others", "Total" or "All" (by normName): a row that is never a brand or competitor name. Pure, so client code can use it. */
export const isNotName = (s: string) => NOT_NAMES.has(normName(s));

// U+200C / U+200D (zero-width non-joiner / joiner) are part of Bangla spelling.
const OK_CHAR = /^[\p{L}\p{M}\p{N} &'\-.()/+\u200C\u200D]$/u;
const WORDISH = /^[\p{L}\p{M}\p{N}]$/u;

/** Why a new name looks odd (a stray symbol, a symbol at an end, a digit inside a word, only digits), or null. Pure. */
export function oddNameReason(name: string): string | null {
  const s = name.trim().replace(/\s+/g, " ");
  if (!s) return null;
  for (const ch of s) if (!OK_CHAR.test(ch)) return ch === "," ? "Looks odd: has a comma" : `Looks odd: has the symbol ${ch}`;
  const chars = [...s], first = chars[0], last = chars[chars.length - 1];
  const firstOk = WORDISH.test(first) || (first === "(" && s.includes(")"));
  const lastOk = WORDISH.test(last) || (last === ")" && s.includes("("));
  if (!firstOk || !lastOk) return "Looks odd: starts or ends with a symbol";
  if (/\p{L}\p{N}+\p{L}/u.test(s)) return "Looks odd: a number inside a word";
  if (/^[\p{N} ]+$/u.test(s)) return "Looks odd: only numbers";
  return null;
}
