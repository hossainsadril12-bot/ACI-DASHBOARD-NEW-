/**
 * The PDF layout planner. Pure: no pdfkit, no fs. It turns a Report into pages of positioned blocks
 * (header, key numbers, charts, table titles, table row runs, notes), deciding every layout rule:
 * the row cap, main columns, text size, column widths, wrapping and page breaks. The renderer only
 * draws what this plan says. Text widths come from the Measure it is given.
 */
import { mainColumnIndexes, type ColumnKind, type Report, type ReportChart, type ReportKey, type ReportTable } from "./report";
import { pdfCell } from "./pdf-format";

export type Measure = { width(text: string, size: number, bold: boolean): number };
export const PAGE = { width: 841.89, height: 595.28, margin: 36, footer: 24 } as const;
export const CONTENT_WIDTH = PAGE.width - 2 * PAGE.margin;
export const CONTENT_BOTTOM = PAGE.height - PAGE.margin - PAGE.footer;
export const TABLE_SIZES = [8, 7.5, 7, 6.5] as const;
export const ROW_CAP = 200;

/** A filter chip: its text (cut with an ellipsis if wider than the page), x from the content left, and outer width. */
export type PlannedChip = { text: string; x: number; width: number };
export type PlannedRow = { cells: string[][]; total: boolean; height: number };
export type PdfBlock =
  | { kind: "header"; y: number; height: number; chips: PlannedChip[][] }
  | { kind: "keys"; y: number; height: number; keys: ReportKey[] }
  | { kind: "charts"; y: number; height: number; charts: ReportChart[] }
  | { kind: "tableTitle"; y: number; height: number; title: string }
  | { kind: "tableRows"; y: number; height: number; table: number; size: number; columns: number[];
      widths: number[]; align: ("left" | "right")[]; header: string[][]; headerHeight: number; rows: PlannedRow[] }
  | { kind: "note"; y: number; height: number; text: string };
export type PdfPlan = { pages: { blocks: PdfBlock[] }[]; footerLeft: string };

export const CHIP_SIZE = 7.5;
export const CHIP_PAD = 12; // 6 left + 6 right
export const CHIP_GAP = 6;
export const CHIP_ROW = 18; // chip height 16 + 2
const HEADER_BASE = 62;
const HEADER_WITH_CHIPS = 84; // base plus the first chip row
const GAP = 14;
const TIGHT_GAP = 4;
const PAD = 8; // 4 left + 4 right
const WANT_CAP = 180;
const KEYS_PER_ROW = 5;
const KEY_HEIGHT = 52;
const TITLE_HEIGHT = 18;
const NOTE_HEIGHT = 14;
const TALL_CHART = 260;
const NUMERIC_KINDS: ReadonlySet<ColumnKind> = new Set(["int", "dec", "dec4", "pct"]);

const commas = (n: number) => n.toLocaleString("en-US");

export function limitNote(shownRows: number, allRows: number, shownCols: number, allCols: number): string | null {
  const parts: string[] = [];
  if (shownRows < allRows) parts.push(`${commas(shownRows)} of ${commas(allRows)} rows`);
  if (shownCols < allCols) parts.push(`${commas(shownCols)} of ${commas(allCols)} columns`);
  return parts.length ? `Showing ${parts.join(" and ")}. The Excel download has them all.` : null;
}

/** Break at spaces; a word wider than the width is cut into the most characters that fit per line. */
export function wrapText(text: string, width: number, size: number, bold: boolean, m: Measure): string[] {
  if (text === "") return [""];
  const fits = (s: string) => m.width(s, size, bold) <= width;
  const lines: string[] = [];
  let line = "";
  const push = (s: string) => { lines.push(s); line = ""; };
  for (const word of text.split(" ").filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (fits(joined)) { line = joined; continue; }
    if (line) push(line);
    let rest = word;
    while (rest.length > 0 && !fits(rest)) {
      let n = 1;
      while (n < rest.length && fits(rest.slice(0, n + 1))) n++;
      push(rest.slice(0, n));
      rest = rest.slice(n);
    }
    line = rest;
  }
  if (line || lines.length === 0) lines.push(line);
  return lines;
}

const rowHeight = (lines: number, size: number) => lines * size * 1.3 + 6;

export function chartHeight(c: ReportChart, r: Report): number {
  if (c.kind !== "bars") return 220;
  const n = (r.tables[c.table]?.rows ?? []).filter((row) => !row.total).length;
  return Math.min(CONTENT_BOTTOM - PAGE.margin, Math.max(220, 50 + n * 12));
}

function keptRows(t: ReportTable) {
  let nonTotal = 0;
  return t.rows.filter((row) => {
    if (row.total) return true;
    return nonTotal++ < ROW_CAP;
  });
}

const widestWord = (text: string, size: number, bold: boolean, m: Measure) =>
  Math.max(0, ...text.split(" ").filter(Boolean).map((w) => m.width(w, size, bold)));

/** Pick the largest size whose widths fit, and the widths (summing to CONTENT_WIDTH). */
function fitColumns(heads: string[], cells: string[][], totals: boolean[], m: Measure): { size: number; widths: number[] } {
  const cols = heads.length;
  let min: number[] = [];
  for (const size of TABLE_SIZES) {
    min = [];
    const want: number[] = [];
    for (let c = 0; c < cols; c++) {
      let mn = widestWord(heads[c], size, true, m);
      let whole = 0;
      cells.forEach((row, r) => {
        mn = Math.max(mn, widestWord(row[c], size, totals[r], m));
        whole = Math.max(whole, m.width(row[c], size, totals[r]));
      });
      mn += PAD;
      min.push(mn);
      want.push(Math.max(mn, Math.min(WANT_CAP, whole + PAD)));
    }
    const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
    if (sum(want) <= CONTENT_WIDTH) return { size, widths: share(want, want, CONTENT_WIDTH - sum(want)) };
    if (sum(min) <= CONTENT_WIDTH) {
      const extra = want.map((w, i) => w - min[i]);
      return { size, widths: share(min, extra, CONTENT_WIDTH - sum(min)) };
    }
  }
  const total = min.reduce((x, y) => x + y, 0);
  return { size: TABLE_SIZES[TABLE_SIZES.length - 1], widths: min.map((w) => (w * CONTENT_WIDTH) / total) };
}

/** base plus `free` shared in proportion to `weights` (equally if every weight is 0). */
function share(base: number[], weights: number[], free: number): number[] {
  const tw = weights.reduce((x, y) => x + y, 0);
  return base.map((b, i) => b + (tw > 0 ? (free * weights[i]) / tw : free / base.length));
}

/** Page cursor: `bottom` is where the last block on the current page ends; empty pages start at the margin. */
function makeCursor() {
  const pages: { blocks: PdfBlock[] }[] = [{ blocks: [] }];
  let bottom = PAGE.margin;
  const page = () => pages[pages.length - 1];
  const fresh = () => page().blocks.length === 0;
  const newPage = () => { pages.push({ blocks: [] }); bottom = PAGE.margin; };
  const startFor = (gap: number) => (fresh() ? PAGE.margin : bottom + gap);
  const fits = (h: number, gap: number) => startFor(gap) + h <= CONTENT_BOTTOM + 0.001;
  /** Start a new page unless the block fits; return its y. */
  const reserve = (h: number, gap: number) => {
    if (!fits(h, gap) && !fresh()) newPage();
    return startFor(gap);
  };
  const place = (b: PdfBlock) => { page().blocks.push(b); bottom = b.y + b.height; };
  return { pages, fresh, newPage, fits, reserve, place, startFor };
}

function planCharts(r: Report, cur: ReturnType<typeof makeCursor>) {
  const charts = r.charts ?? [];
  for (let i = 0; i < charts.length; ) {
    const first = charts[i];
    const group = [first];
    const h1 = chartHeight(first, r);
    let height = h1;
    if (h1 <= TALL_CHART && i + 1 < charts.length) {
      const h2 = chartHeight(charts[i + 1], r);
      if (h2 <= TALL_CHART) { group.push(charts[i + 1]); height = Math.max(h1, h2); }
    }
    i += group.length;
    cur.place({ kind: "charts", y: cur.reserve(height, GAP), height, charts: group });
  }
}

function planTable(r: Report, ti: number, cur: ReturnType<typeof makeCursor>, m: Measure) {
  const t = r.tables[ti];
  if (t.rows.length === 0) return;
  const rows = keptRows(t);
  const columns = mainColumnIndexes(t);
  const heads = columns.map((c) => t.columns[c].heading);
  const text = rows.map((row) => columns.map((c) => pdfCell(row.cells[c] ?? null, t.columns[c].kind)));
  const totals = rows.map((row) => !!row.total);
  const { size, widths } = fitColumns(heads, text, totals, m);
  const align = columns.map((c) => (NUMERIC_KINDS.has(t.columns[c].kind) ? "right" as const : "left" as const));
  const wrap = (s: string, c: number, bold: boolean) => wrapText(s, Math.max(1, widths[c] - PAD), size, bold, m);
  const header = heads.map((h, c) => wrap(h, c, true));
  const headerHeight = rowHeight(Math.max(1, ...header.map((l) => l.length)), size);
  const planned: PlannedRow[] = text.map((row, r2) => {
    const cells = row.map((s, c) => wrap(s, c, totals[r2]));
    return { cells, total: totals[r2], height: rowHeight(Math.max(1, ...cells.map((l) => l.length)), size) };
  });

  // Title only if the title, the header and the first row fit together.
  const first = planned[0].height;
  const need = TITLE_HEIGHT + TIGHT_GAP + headerHeight + first;
  const titleY = cur.reserve(need, GAP);
  cur.place({ kind: "tableTitle", y: titleY, height: TITLE_HEIGHT, title: t.title });

  // A title alone on its page (the first row is taller than a page): keep the rows with it.
  const titleOnly = () => cur.pages[cur.pages.length - 1].blocks.length === 1;
  let next = 0;
  let gap = TIGHT_GAP;
  while (next < planned.length) {
    const avail = () => CONTENT_BOTTOM - cur.startFor(gap);
    if (!titleOnly() && !cur.fresh() && headerHeight + planned[next].height > avail() + 0.001) { cur.newPage(); }
    const y = cur.startFor(gap);
    const room = CONTENT_BOTTOM - y;
    const part: PlannedRow[] = [];
    let used = headerHeight;
    while (next < planned.length) {
      const h = planned[next].height;
      if (part.length > 0 && used + h > room + 0.001) break;
      part.push(planned[next++]);
      used += h;
    }
    cur.place({ kind: "tableRows", y, height: used, table: ti, size, columns, widths, align, header, headerHeight, rows: part });
    if (next < planned.length) cur.newPage();
    gap = GAP;
  }

  const dataRows = (list: { total?: boolean }[]) => list.filter((x) => !x.total).length; // totals are never hidden
  const note = limitNote(dataRows(rows), dataRows(t.rows), columns.length, t.columns.length);
  if (note) cur.place({ kind: "note", y: cur.reserve(NOTE_HEIGHT, TIGHT_GAP), height: NOTE_HEIGHT, text: note });
}

/** Filter chips in rows that wrap at the content width; one chip never exceeds the page. */
function planChips(filters: string[], m: Measure): PlannedChip[][] {
  const rows: PlannedChip[][] = [];
  let cx = 0;
  for (const f of filters) {
    let label = f;
    const maxLabel = CONTENT_WIDTH - CHIP_PAD;
    if (m.width(label, CHIP_SIZE, false) > maxLabel) {
      while (label.length > 0 && m.width(`${label}…`, CHIP_SIZE, false) > maxLabel) label = label.slice(0, -1);
      label = label ? `${label}…` : "";
    }
    const width = m.width(label, CHIP_SIZE, false) + CHIP_PAD;
    if (rows.length === 0 || (cx > 0 && cx + width > CONTENT_WIDTH)) { rows.push([]); cx = 0; }
    rows[rows.length - 1].push({ text: label, x: cx, width });
    cx += width + CHIP_GAP;
  }
  return rows;
}

export function planPdf(r: Report, m: Measure): PdfPlan {
  const cur = makeCursor();
  const chips = planChips(r.filters, m);
  const headerHeight = chips.length === 0 ? HEADER_BASE : HEADER_WITH_CHIPS + CHIP_ROW * (chips.length - 1);
  cur.place({ kind: "header", y: PAGE.margin, height: headerHeight, chips });
  for (let i = 0; i < r.keys.length; i += KEYS_PER_ROW) {
    cur.place({ kind: "keys", y: cur.reserve(KEY_HEIGHT, GAP), height: KEY_HEIGHT, keys: r.keys.slice(i, i + KEYS_PER_ROW) });
  }
  planCharts(r, cur);
  r.tables.forEach((_, ti) => planTable(r, ti, cur, m));
  return { pages: cur.pages, footerLeft: `Media Mind · ${r.title} · ${r.business ?? "All businesses"}` };
}
