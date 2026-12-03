import { monthLabel, pad2 } from "./ingest/cells";

// FY (July to June) helpers. Pure and low-level: readers and Manual Entry's rules both import them from here.

/** "YYYY-MM-DD" of a moment in Dhaka. */
export const dhakaDate = (now: Date): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/** The start year of the FY a "YYYY-MM-DD" date (or a "YYYY-MM" month) falls in: Jul to Dec belong to that year's FY, Jan to Jun to the one before. */
export function fyStartOfDate(date: string): number {
  const [y, m] = date.split("-").map(Number);
  return m >= 7 ? y : y - 1;
}

/** The start year of the FY a moment falls in, in Dhaka. */
export const currentFyStart = (now: Date): number => fyStartOfDate(dhakaDate(now));

/** The 12 months of an FY, "YYYY-MM", Jul to Jun. */
export const fyMonths = (fyStart: number): string[] =>
  Array.from({ length: 12 }, (_, i) => (i < 6 ? `${fyStart}-${pad2(i + 7)}` : `${fyStart + 1}-${pad2(i - 5)}`));
/** "Jul'26" … "Jun'27". */
export const fyMonthLabels = (fyStart: number): string[] => fyMonths(fyStart).map(monthLabel);
/** "2026-27". */
export const fyName = (fyStart: number): string => `${fyStart}-${pad2((fyStart + 1) % 100)}`;

/** The FY start of a year pair ("2026", "27" or "26", "2027"), when the two years are one FY starting in 2020 to 2099. */
function fyStartOfPair(a: string, b: string): number | null {
  const start = a.length === 2 ? 2000 + Number(a) : Number(a);
  const end = Number(b);
  const oneFy = b.length === 4 ? end === start + 1 : (start + 1) % 100 === end;
  return oneFy && start >= 2020 && start <= 2099 ? start : null;
}

/**
 * The FY start a file name holds ("FY_26-27", "FY 26-27", "FY2026-27", "FY 2026-2027", "2026-27"), when its two years
 * are one FY and it starts in 2020 to 2099; else null. "FY" must start a word ("_" counts as a break), so "Notify" is not one.
 * `shortPair` also accepts a bare "26-27".
 */
export function fyStartInName(fileName: string, shortPair = false): number | null {
  const m = fileName.match(/(?<![a-z])fy[\s_-]*(\d{4}|\d{2})\s*[-_]\s*(\d{4}|\d{2})(?!\d)/i)
    ?? fileName.match(/(?<!\d)(\d{4})-(\d{2})(?!\d)/)
    ?? (shortPair ? fileName.match(/(?<!\d)(\d{2})-(\d{2})(?!\d)/) : null);
  return m ? fyStartOfPair(m[1], m[2]) : null;
}

/** A reader's note on where the FY of month names without a year came from. */
export const fyReadNote = (fyStart: number, fromFileName: boolean): string =>
  `Months read as FY ${fyName(fyStart)} (${fromFileName ? "from the file name" : "from today's date"})`;
