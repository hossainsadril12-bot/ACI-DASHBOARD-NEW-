import { monthLabel, pad2 } from "./ingest/cells";

// FY (July to June) helpers. Pure and low-level: readers and Manual Entry's rules both import them from here.

/** "YYYY-MM-DD" of a moment in Dhaka. */
export const dhakaDate = (now: Date): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/** The start year of the FY a moment falls in, in Dhaka. */
export function currentFyStart(now: Date): number {
  const [y, m] = dhakaDate(now).split("-").map(Number);
  return m >= 7 ? y : y - 1;
}

/** The 12 months of an FY, "YYYY-MM", Jul to Jun. */
export const fyMonths = (fyStart: number): string[] =>
  Array.from({ length: 12 }, (_, i) => (i < 6 ? `${fyStart}-${pad2(i + 7)}` : `${fyStart + 1}-${pad2(i - 5)}`));
/** "Jul'26" … "Jun'27". */
export const fyMonthLabels = (fyStart: number): string[] => fyMonths(fyStart).map(monthLabel);
/** "2026-27". */
export const fyName = (fyStart: number): string => `${fyStart}-${pad2((fyStart + 1) % 100)}`;
