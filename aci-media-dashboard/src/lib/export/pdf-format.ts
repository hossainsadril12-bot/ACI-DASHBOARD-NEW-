import type { ColumnKind, ReportValue } from "./report";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fixed = (n: number, d: number, group: boolean) =>
  n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: group });

/** A report value as the PDF shows it: the screen's number look, not Excel's raw numbers. */
export function pdfCell(v: ReportValue, kind: ColumnKind): string {
  if (v === null) return "";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "";
    switch (kind) {
      case "int": return fixed(Math.round(v), 0, true);
      case "serial": return fixed(Math.round(v), 0, false);
      case "dec": return fixed(v, 2, true);
      case "dec4": return fixed(v, 4, false);
      case "pct": return `${fixed(v * 100, 1, false)}%`;
      default: return String(v);
    }
  }
  if (kind === "date") {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (m) return `${Number(m[3])} ${MON[Number(m[2]) - 1]} ${m[1]}`;
  }
  return v;
}
