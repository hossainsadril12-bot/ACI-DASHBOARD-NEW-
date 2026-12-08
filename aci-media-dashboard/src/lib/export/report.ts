/** serial is a whole number shown with no thousands comma (an SL number). */
export type ColumnKind = "text" | "int" | "dec" | "dec4" | "pct" | "date" | "serial";
export type ReportColumn = { heading: string; kind: ColumnKind };
/** Numbers are raw (BDT, BDT Mn, counts as the heading says); pct is a fraction (0.25 = 25%); date is "YYYY-MM-DD". */
export type ReportValue = string | number | null;
export type ReportRow = { cells: ReportValue[]; total?: boolean };
export type ReportTable = {
  title: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  main?: string[]; // headings the PDF shows; absent = every column
};
export type ChartKind = "columns" | "bars" | "lines";
export type ReportChart = {
  title: string; // the page's chart title, e.g. "Monthly spend by media"
  unit: string; // e.g. "BDT Mn"
  kind: ChartKind; // columns and bars stack their series; lines draw one line per series
  table: number; // index into report.tables
  label: number; // column index of the category labels (a text or date column)
  series: number[]; // column indexes of the series (int, dec, dec4 or pct columns), at least one
  colors?: (string | null)[]; // per series "#rrggbb"; null or absent = the writer's colour
  labelColors?: (string | null)[]; // one-series bars only: per non-total row "#rrggbb" (5.4 status colours)
};
export type ReportKey = { label: string; value: ReportValue; unit: string; kind: ColumnKind };
export type Report = {
  title: string; // the page h1, e.g. "OOH Media Performance"
  subtitle: string; // the page subtitle
  business: string | null; // the business name in view, null = All
  filters: string[]; // in words, e.g. ["Business: Salt", "FY 2026-27"]
  downloadedOn: string; // "YYYY-MM-DD", today in Dhaka
  keys: ReportKey[];
  tables: ReportTable[];
  charts?: ReportChart[];
};

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const words = (s: string) => s.replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean).join("-");
const NUMERIC: ReadonlySet<ColumnKind> = new Set(["int", "dec", "dec4", "pct"]);

export function reportFileName(r: Pick<Report, "title" | "business" | "downloadedOn">, ext: "xlsx" | "csv" | "pdf" | "pptx"): string {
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

/** Every way a chart can fail to point at real data; [] when all charts are drawable. Builder tests assert []. */
export function chartProblems(r: Report): string[] {
  const out: string[] = [];
  for (const c of r.charts ?? []) {
    const p = (m: string) => out.push(`Chart "${c.title}": ${m}`);
    const t = r.tables[c.table];
    if (!t) { p(`table ${c.table} does not exist`); continue; }
    const lk = t.columns[c.label]?.kind;
    if (lk !== "text" && lk !== "date") p(`label column ${c.label} is not text or date`);
    if (c.series.length === 0) p("no series");
    for (const s of c.series) if (!NUMERIC.has(t.columns[s]?.kind as ColumnKind)) p(`series column ${s} is not a number column`);
    if (c.colors && c.colors.length !== c.series.length) p(`${c.colors.length} colours for ${c.series.length} series`);
    if (c.labelColors) {
      if (c.series.length !== 1) p("label colours need one series");
      else {
        const n = t.rows.filter((row) => !row.total).length;
        if (c.labelColors.length !== n) p(`${c.labelColors.length} label colours for ${n} rows`);
      }
    }
  }
  return out;
}

/** The columns the PDF shows: the main headings in the table's own order; every column when main is absent. */
export function mainColumnIndexes(t: ReportTable): number[] {
  const all = t.columns.map((_, i) => i);
  if (!t.main) return all;
  const want = new Set(t.main);
  return all.filter((i) => want.has(t.columns[i].heading));
}
