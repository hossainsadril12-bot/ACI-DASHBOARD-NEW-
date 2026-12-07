export type ColumnKind = "text" | "int" | "dec" | "dec4" | "pct" | "date";
export type ReportColumn = { heading: string; kind: ColumnKind };
/** Numbers are raw (BDT, BDT Mn, counts as the heading says); pct is a fraction (0.25 = 25%); date is "YYYY-MM-DD". */
export type ReportValue = string | number | null;
export type ReportRow = { cells: ReportValue[]; total?: boolean };
export type ReportTable = { title: string; columns: ReportColumn[]; rows: ReportRow[] };
export type ReportKey = { label: string; value: ReportValue; unit: string; kind: ColumnKind };
export type Report = {
  title: string; // the page h1, e.g. "OOH Media Performance"
  subtitle: string; // the page subtitle
  business: string | null; // the business name in view, null = All
  filters: string[]; // in words, e.g. ["Business: Salt", "FY 2026-27"]
  downloadedOn: string; // "YYYY-MM-DD", today in Dhaka
  keys: ReportKey[];
  tables: ReportTable[];
};

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const words = (s: string) => s.replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean).join("-");

export function reportFileName(r: Pick<Report, "title" | "business" | "downloadedOn">, ext: "xlsx" | "csv"): string {
  return `MediaMind_${words(r.title) || "Report"}_${(r.business && words(r.business)) || "All"}_${r.downloadedOn}.${ext}`;
}

export function downloadedLine(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `Downloaded ${d} ${MON[m - 1]} ${y}`;
}

/** "Summary" and "History" are reserved and taken first by the writer. */
export function sheetNames(titles: string[]): string[] {
  const used = new Set(["summary", "history"]);
  return titles.map((t, i) => {
    const base = t.replace(/[[\]:*?/\\]+/g, " ").replace(/\s+/g, " ").trim().replace(/^'+|'+$/g, "").slice(0, 31).trim().replace(/^'+|'+$/g, "") || `Table ${i + 1}`;
    let name = base;
    let n = 2;
    while (used.has(name.toLowerCase())) {
      const suf = ` ${n++}`;
      name = base.slice(0, 31 - suf.length).trim().replace(/^'+|'+$/g, "") + suf;
    }
    used.add(name.toLowerCase());
    return name;
  });
}
