/**
 * The PowerPoint slide planner. Pure: no pptxgenjs, no fs. It turns a Report into slides and decides every rule:
 * slide order, key cards per slide, the bar and row caps, main columns, text size, column widths, row heights and
 * the note lines. The writer only places what this plan says. Inches everywhere; text widths from the Measure (points).
 */
import { mainColumnIndexes, downloadedLine, type ColumnKind, type Report, type ReportChart, type ReportTable } from "./report";
import { pdfCell } from "./pdf-format";
import { wrapText, type Measure } from "./pdf-plan";
import { seriesColor } from "./chart-colors";
import { xmlSafe } from "./xml-safe";

export const SLIDE = { width: 13.333, height: 7.5, margin: 0.5 } as const; // inches
export const PT = 72; // points per inch
export const TABLE_SIZES = [12, 11, 10, 9, 8] as const;
export const ROW_LIMIT = 15;
export const BAR_LIMIT = 15;
export const KEYS_PER_SLIDE = 8;
export const KEYS_PER_ROW = 4;
export const TABLE_TOP = 1.15; // inches: table y
export const TABLE_BOTTOM = 6.55; // inches: table must end above this (note line and footer below)
export const CELL_PAD_X = 0.08; // inches each side
export const CELL_PAD_Y = 0.04; // inches top and bottom
export const LINE = 1.2; // line height as a multiple of the font size
export const SPARE = 1.1; // width multiplier for a swapped font

export type PptxKey = { label: string; value: string; unit: string };
export type PptxSeries = { name: string; color: string; values: number[] };
export type PptxColumn = { heading: string; align: "left" | "right"; width: number }; // width in inches
export type PptxRow = { cells: string[]; total: boolean; height: number }; // height in inches
export type PptxSlide =
  | { kind: "cover"; title: string; subtitle: string; business: string; filters: string[]; downloaded: string }
  | { kind: "keys"; keys: PptxKey[] }
  | { kind: "chart"; title: string; unit: string; chartKind: "columns" | "bars" | "lines"; labels: string[];
      series: PptxSeries[]; pointColors: string[] | null; format: string; note: string | null }
  | { kind: "table"; title: string; size: number; columns: PptxColumn[]; headerHeight: number; rows: PptxRow[];
      note: string | null };
export type PptxPlan = { slides: PptxSlide[]; footerLeft: string };

const NUMERIC: ReadonlySet<ColumnKind> = new Set(["int", "dec", "dec4", "pct"]);
const FORMAT: Record<ColumnKind, string> = { int: "#,##0", dec: "#,##0.00", dec4: "0.0000", pct: "0%", text: "General", date: "General", serial: "0" };
const x = xmlSafe;
const commas = (n: number) => n.toLocaleString("en-US");
const CONTENT = SLIDE.width - 2 * SLIDE.margin;

export function tableNote(shownRows: number, allRows: number, shownCols: number, allCols: number): string | null {
  const rows = shownRows < allRows, cols = shownCols < allCols;
  const r = `First ${commas(shownRows)} of ${commas(allRows)} rows`, c = `${commas(shownCols)} of ${commas(allCols)} columns`;
  if (rows && cols) return `${r} and ${c}. Everything is in the Excel download.`;
  if (rows) return `${r}. Full list in the Excel download.`;
  if (cols) return `${c}. All columns in the Excel download.`;
  return null;
}

export function barNote(shown: number, all: number): string | null {
  return shown < all ? `First ${commas(shown)} of ${commas(all)} items. Full list in the Excel download.` : null;
}

const inches = (pt: number) => pt / PT;
const textWidth = (s: string, size: number, bold: boolean, m: Measure) => inches(m.width(s, size, bold)) * SPARE;
const widestWord = (s: string, size: number, bold: boolean, m: Measure) =>
  Math.max(0, ...s.split(" ").filter(Boolean).map((w) => textWidth(w, size, bold, m)));
const lineHeight = (size: number) => inches(size * LINE);

function chartSlide(r: Report, c: ReportChart): PptxSlide | null {
  const t = r.tables[c.table];
  if (!t) return null;
  const all = t.rows.filter((row) => !row.total);
  if (all.length === 0) return null;
  const rows = c.kind === "bars" ? all.slice(0, BAR_LIMIT) : all;
  const labelKind = t.columns[c.label].kind;
  const series = c.series.map((s, i) => {
    const name = x(t.columns[s].heading);
    return { name, color: seriesColor(c, name, i), values: rows.map((row) => (typeof row.cells[s] === "number" && Number.isFinite(row.cells[s]) ? (row.cells[s] as number) : 0)) };
  });
  const pointColors = c.kind === "bars" && c.labelColors && c.series.length === 1 ? rows.map((_, i) => c.labelColors![i] ?? series[0].color) : null;
  return {
    kind: "chart", title: x(c.title), unit: x(c.unit), chartKind: c.kind,
    labels: rows.map((row) => x(pdfCell(row.cells[c.label], labelKind))),
    series, pointColors, format: FORMAT[t.columns[c.series[0]].kind],
    note: c.kind === "bars" ? barNote(rows.length, all.length) : null,
  };
}

/** The widths at this size: fill the content width; wrap only when the natural widths do not fit; null if even words do not fit. */
function widthsAt(heads: string[], cells: string[][], totals: boolean[], size: number, m: Measure): number[] | null {
  const pad = 2 * CELL_PAD_X;
  const natural = heads.map((h, i) => pad + Math.max(textWidth(h, size, true, m), ...cells.map((row, j) => textWidth(row[i], size, totals[j], m))));
  const min = heads.map((h, i) => pad + Math.max(widestWord(h, size, true, m), ...cells.map((row, j) => widestWord(row[i], size, totals[j], m))));
  const sumN = natural.reduce((a, b) => a + b, 0), sumM = min.reduce((a, b) => a + b, 0);
  if (sumN <= CONTENT) return natural.map((w) => (w * CONTENT) / sumN);
  if (sumM > CONTENT) return null;
  const k = (CONTENT - sumM) / (sumN - sumM);
  return min.map((w, i) => w + (natural[i] - w) * k);
}

function heightOf(texts: string[], widths: number[], size: number, bold: boolean, m: Measure): number {
  const lines = Math.max(1, ...texts.map((s, i) => wrapText(s, Math.max(0.01, widths[i] - 2 * CELL_PAD_X) * PT / SPARE, size, bold, m).length));
  return lines * lineHeight(size) + 2 * CELL_PAD_Y;
}

type Layout = { headerHeight: number; rows: PptxRow[] };

/** Drop non-total rows from the end (keeping the totals and at least one row) until the table fits in `room`. */
function dropRowsToFit(l: Layout, room: number): Layout {
  const total = (rows: PptxRow[]) => l.headerHeight + rows.reduce((a, r) => a + r.height, 0);
  const body = l.rows.filter((r) => !r.total);
  const totals = l.rows.filter((r) => r.total);
  let keep = body.length;
  while (keep > 1 && total([...body.slice(0, keep), ...totals]) > room) keep -= 1;
  return { headerHeight: l.headerHeight, rows: [...body.slice(0, keep), ...totals] };
}

function tableSlide(t: ReportTable): ((m: Measure) => PptxSlide) | null {
  const nonTotal = t.rows.filter((row) => !row.total);
  if (nonTotal.length === 0) return null;
  return (m) => {
    const cols = mainColumnIndexes(t);
    const heads = cols.map((i) => x(t.columns[i].heading));
    const align = cols.map((i) => (NUMERIC.has(t.columns[i].kind) ? "right" : "left") as "left" | "right");
    const text = (row: { cells: ReportTable["rows"][number]["cells"] }) => cols.map((i) => x(pdfCell(row.cells[i] ?? null, t.columns[i].kind)));
    const chosen = [...nonTotal.slice(0, ROW_LIMIT), ...t.rows.filter((row) => row.total)];
    const cells = chosen.map(text);
    const room = TABLE_BOTTOM - TABLE_TOP;
    const layout = (size: number, widths: number[]): Layout => ({
      headerHeight: heightOf(heads, widths, size, true, m),
      rows: chosen.map((r, j) => ({ cells: cells[j], total: !!r.total, height: heightOf(cells[j], widths, size, !!r.total, m) })),
    });
    const used = (l: Layout) => l.headerHeight + l.rows.reduce((a, r) => a + r.height, 0);
    const last = TABLE_SIZES[TABLE_SIZES.length - 1];

    let size: number = last;
    let widths: number[] | null = null;
    let result: Layout | null = null;
    for (const s of TABLE_SIZES) {
      const w = widthsAt(heads, cells, chosen.map((r) => !!r.total), s, m);
      if (!w) continue;
      const l = layout(s, w);
      if (used(l) <= room || s === last) {
        size = s; widths = w; result = s === last ? dropRowsToFit(l, room) : l;
        break;
      }
    }
    if (!widths || !result) {
      // Words wider than the slide even at 8 pt: use 8 pt and equal widths; wrapText cuts long words.
      widths = heads.map(() => CONTENT / heads.length);
      result = dropRowsToFit(layout(last, widths), room);
      size = last;
    }
    const w = widths;
    return {
      kind: "table", title: x(t.title), size,
      columns: heads.map((h, i) => ({ heading: h, align: align[i], width: w[i] })),
      headerHeight: result.headerHeight, rows: result.rows,
      note: tableNote(result.rows.filter((r) => !r.total).length, nonTotal.length, cols.length, t.columns.length),
    };
  };
}

export function planPptx(r: Report, m: Measure): PptxPlan {
  const slides: PptxSlide[] = [{
    kind: "cover", title: x(r.title), subtitle: x(r.subtitle), business: x(r.business ?? "All businesses"),
    filters: r.filters.map(x), downloaded: x(downloadedLine(r.downloadedOn)),
  }];
  const keys = r.keys.map((k) => ({ label: x(k.label), value: x(pdfCell(k.value, k.kind)), unit: x(k.unit) }));
  for (let i = 0; i < keys.length; i += KEYS_PER_SLIDE) slides.push({ kind: "keys", keys: keys.slice(i, i + KEYS_PER_SLIDE) });
  for (const c of r.charts ?? []) {
    const s = chartSlide(r, c);
    if (s) slides.push(s);
  }
  for (const t of r.tables) {
    const s = tableSlide(t);
    if (s) slides.push(s(m));
  }
  return { slides, footerLeft: x(`Media Mind · ${r.title} · ${r.business ?? "All businesses"}`) };
}
