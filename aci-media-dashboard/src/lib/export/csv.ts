import { downloadedLine, type ColumnKind, type Report, type ReportValue } from "./report";

export const CSV_TYPE = "text/csv; charset=utf-8";

function field(v: ReportValue, kind: ColumnKind): string {
  if (v === null) return "";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "";
    if (kind === "pct") return `${Math.round(v * 100 * 1e4) / 1e4}%`;
    return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6);
  }
  const t = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; // formula guard: Excel would run these
  return /[,"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

const text = (s: string) => field(s, "text");

export function reportCsv(r: Report): string {
  const lines: string[] = [text(r.title), text(r.subtitle), ...r.filters.map(text), text(downloadedLine(r.downloadedOn)), "", "Key numbers"];
  for (const k of r.keys) lines.push([text(k.label), field(k.value, k.kind), text(k.unit)].join(","));
  for (const t of r.tables) {
    lines.push("", text(t.title), t.columns.map((c) => text(c.heading)).join(","));
    for (const row of t.rows) lines.push(row.cells.map((v, i) => field(v, t.columns[i]?.kind ?? "text")).join(","));
  }
  return "\uFEFF" + lines.join("\r\n");
}
