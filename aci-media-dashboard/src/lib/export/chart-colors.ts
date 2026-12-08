import type { ReportChart } from "./report";

/** Medium and platform colours, the same as the page's charts. Keys are lower-case names without a unit. */
const NAMED: Record<string, string> = {
  tv: "#0d9488", digital: "#e11d48", print: "#f59e0b", press: "#f59e0b", ooh: "#0284c7", radio: "#7c3aed",
  meta: "#1d4ed8", youtube: "#dc2626", tiktok: "#1f2937",
};
export const CHART_PALETTE = ["#5b4bd8", "#2bb3a3", "#e0a33a", "#d2455a", "#3f86c9", "#6b7280", "#8b5cf6", "#14b8a6"] as const;

export const unitless = (name: string) => name.replace(/\s*\((?:BDT Mn|BDT|USD)\)\s*$/i, "").trim();

/** A series colour for the PDF and the PowerPoint: named medium, then the chart's own, then the palette. */
export function seriesColor(c: ReportChart, name: string, i: number): string {
  return NAMED[unitless(name).toLowerCase()] ?? c.colors?.[i] ?? CHART_PALETTE[i % CHART_PALETTE.length];
}
