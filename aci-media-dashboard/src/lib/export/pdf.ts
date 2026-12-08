/**
 * The PDF renderer. It draws the plan from pdf-plan.ts with pdfkit and makes no layout decisions of its own:
 * every text is placed at an absolute position with `lineBreak: false`, so pdfkit never wraps or adds a page.
 * Fonts (DM Sans, plus Noto Sans Bengali for Bangla runs) are read on first use and cached; nothing runs on import.
 */
import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { downloadedLine, type Report, type ReportChart, type ReportTable } from "./report";
import { pdfCell } from "./pdf-format";
import { CHIP_ROW, CHIP_SIZE, CONTENT_WIDTH, PAGE, planPdf, type Measure, type PdfBlock } from "./pdf-plan";

export const PDF_MIME = "application/pdf";

const C = { text: "#374151", muted: "#6b7280", heading: "#1e293b", rule: "#d1d5db", border: "#e5e7eb", head: "#f3f4f6", chip: "#9ca3af" };
const NAMED: Record<string, string> = {
  tv: "#0d9488", digital: "#e11d48", print: "#f59e0b", press: "#f59e0b", ooh: "#0284c7", radio: "#7c3aed",
  meta: "#1d4ed8", youtube: "#dc2626", tiktok: "#1f2937",
};
const PALETTE = ["#5b4bd8", "#2bb3a3", "#e0a33a", "#d2455a", "#3f86c9", "#6b7280", "#8b5cf6", "#14b8a6"];

const unitless = (name: string) => name.replace(/\s*\((?:BDT Mn|BDT|USD)\)\s*$/i, "").trim();

export function seriesColor(c: ReportChart, name: string, i: number): string {
  return NAMED[unitless(name).toLowerCase()] ?? c.colors?.[i] ?? PALETTE[i % PALETTE.length];
}

// ---- fonts and text runs ----

type FontName = "dm" | "dm-bold" | "bn" | "bn-bold";
const FONT_FILES: Record<FontName, string> = {
  dm: "dm-sans-400.woff", "dm-bold": "dm-sans-700.woff", bn: "noto-sans-bengali-400.woff", "bn-bold": "noto-sans-bengali-700.woff",
};
let fontData: Record<FontName, Buffer> | null = null;
function fonts(): Record<FontName, Buffer> {
  if (!fontData) {
    const read = (f: string) => fs.readFileSync(path.join(process.cwd(), "assets/fonts", f));
    fontData = { dm: read(FONT_FILES.dm), "dm-bold": read(FONT_FILES["dm-bold"]), bn: read(FONT_FILES.bn), "bn-bold": read(FONT_FILES["bn-bold"]) };
  }
  return fontData;
}

type Doc = InstanceType<typeof PDFDocument>;
function newDoc(info?: Record<string, string>): Doc {
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 0, autoFirstPage: false, ...(info ? { info } : {}) });
  const f = fonts();
  (Object.keys(f) as FontName[]).forEach((k) => doc.registerFont(k, f[k]));
  return doc;
}

// Bengali block, ZWNJ/ZWJ (keep conjuncts shaped) and the dandas.
const BANGLA = /([\u0980-\u09FF\u200C\u200D\u0964\u0965]+)/;
const runsOf = (s: string) => s.split(BANGLA).filter((r) => r !== "").map((r) => ({ r, bn: BANGLA.test(r) }));
const fontFor = (bn: boolean, bold: boolean): FontName => (bn ? (bold ? "bn-bold" : "bn") : bold ? "dm-bold" : "dm");

const WIDTH_BASE = 100;
function makeMeasure(doc: Doc): Measure {
  const cache = new Map<string, number>();
  const run = (r: string, bn: boolean, bold: boolean) => {
    const key = `${bn ? 1 : 0}${bold ? 1 : 0}${r}`;
    let w = cache.get(key);
    if (w === undefined) {
      w = doc.font(fontFor(bn, bold)).fontSize(WIDTH_BASE).widthOfString(r, { lineBreak: false });
      if (cache.size > 50000) cache.clear();
      cache.set(key, w);
    }
    return w;
  };
  return { width: (text, size, bold) => runsOf(text).reduce((a, p) => a + (run(p.r, p.bn, bold) * size) / WIDTH_BASE, 0) };
}

let measureDoc: Promise<Measure> | null = null;
/** The real measure the renderer draws with: run-split DM Sans / Noto Sans Bengali at the given size and weight. */
export function pdfMeasure(): Promise<Measure> {
  measureDoc ??= Promise.resolve().then(() => {
    const doc = newDoc();
    doc.addPage(); // font() needs a page to hold the font resource
    return makeMeasure(doc);
  });
  return measureDoc;
}

// ---- drawing helpers ----

type Ctx = { doc: Doc; m: Measure };
type TextOpts = { size: number; bold?: boolean; color?: string; align?: "left" | "right" | "center"; maxWidth?: number };

function width(ctx: Ctx, s: string, size: number, bold = false) {
  return ctx.m.width(s, size, bold);
}

/** Cut with an ellipsis so the text fits maxWidth (charts and key labels only). */
function cut(ctx: Ctx, s: string, maxW: number, size: number, bold = false): string {
  if (width(ctx, s, size, bold) <= maxW) return s;
  let t = s;
  while (t.length > 0 && width(ctx, `${t}…`, size, bold) > maxW) t = t.slice(0, -1);
  return t ? `${t}…` : "";
}

/** Draw a single line at absolute x (left edge, right edge or centre per align) and y (top of the line). */
function text(ctx: Ctx, s: string, x: number, y: number, o: TextOpts): number {
  const bold = !!o.bold;
  const w = width(ctx, s, o.size, bold);
  let cx = o.align === "right" ? x - w : o.align === "center" ? x - w / 2 : x;
  ctx.doc.fillColor(o.color ?? C.text);
  for (const p of runsOf(s)) {
    ctx.doc.font(fontFor(p.bn, bold)).fontSize(o.size);
    ctx.doc.text(p.r, cx, y, { lineBreak: false });
    cx += width(ctx, p.r, o.size, bold);
  }
  return w;
}

const hline = (doc: Doc, x1: number, x2: number, y: number, w: number, color: string) =>
  doc.lineWidth(w).strokeColor(color).moveTo(x1, y).lineTo(x2, y).stroke();

// ---- blocks ----

function drawHeader(ctx: Ctx, r: Report, b: Extract<PdfBlock, { kind: "header" }>) {
  const x = PAGE.margin;
  const y = b.y;
  text(ctx, "Media Mind · ACI Limited", x, y, { size: 8, color: C.muted });
  text(ctx, r.title, x, y + 12, { size: 18, bold: true, color: C.heading });
  text(ctx, downloadedLine(r.downloadedOn), x + CONTENT_WIDTH, y + 18, { size: 8, color: C.muted, align: "right" });
  text(ctx, r.subtitle, x, y + 36, { size: 9, color: C.text });
  b.chips.forEach((row, ri) => {
    const cy = y + 50 + ri * CHIP_ROW;
    for (const c of row) {
      ctx.doc.roundedRect(x + c.x, cy, c.width, 16, 8).lineWidth(0.5).strokeColor(C.chip).stroke();
      text(ctx, c.text, x + c.x + 6, cy + 4.5, { size: CHIP_SIZE, color: C.text });
    }
  });
}

function drawKeys(ctx: Ctx, b: Extract<PdfBlock, { kind: "keys" }>) {
  const gap = 8;
  const cw = (CONTENT_WIDTH - 4 * gap) / 5;
  b.keys.forEach((k, i) => {
    const x = PAGE.margin + i * (cw + gap);
    ctx.doc.roundedRect(x, b.y, cw, b.height, 4).lineWidth(0.75).strokeColor(C.border).stroke();
    text(ctx, cut(ctx, k.label, cw - 16, 7.5), x + 8, b.y + 8, { size: 7.5, color: C.muted });
    const v = pdfCell(k.value, k.kind);
    const vw = text(ctx, v, x + 8, b.y + 21, { size: 14, bold: true, color: C.heading });
    if (k.unit) text(ctx, cut(ctx, k.unit, Math.max(10, cw - 20 - vw), 7.5), x + 8 + vw + 4, b.y + 27, { size: 7.5, color: C.muted });
  });
}

const numOf = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

function drawChart(ctx: Ctx, c: ReportChart, t: ReportTable, x: number, y: number, w: number, h: number) {
  const names = c.series.map((s) => t.columns[s].heading);
  const colors = names.map((n, i) => seriesColor(c, n, i));
  const kindOf = t.columns[c.series[0]].kind;
  const rows = t.rows.filter((row) => !row.total);
  const labels = rows.map((row) => pdfCell(row.cells[c.label] ?? null, t.columns[c.label].kind));
  const vals = rows.map((row) => c.series.map((s) => numOf(row.cells[s])));
  const stacked = c.kind !== "lines";
  const val = (v: number | null) => (stacked ? Math.max(0, v ?? 0) : v);

  text(ctx, cut(ctx, c.title, w - 8, 9, true), x, y, { size: 9, bold: true, color: C.heading });
  if (c.unit) text(ctx, cut(ctx, c.unit, w - 8, 7), x, y + 12, { size: 7, color: C.muted });
  let top = y + 24;
  if (names.length > 1) {
    let lx = x;
    names.forEach((n, i) => {
      const label = unitless(n);
      if (lx + 6 + 3 + width(ctx, label, 7) > x + w) return;
      ctx.doc.rect(lx, top + 1.5, 6, 6).fill(colors[i]);
      lx += 9 + text(ctx, label, lx + 9, top, { size: 7, color: C.muted }) + 10;
    });
    top += 12;
  }
  if (rows.length === 0) return;

  const totalOf = (i: number) => vals[i].reduce<number>((a, v) => a + (val(v) ?? 0), 0);

  if (c.kind === "bars") {
    const labelW = Math.min(w * 0.3, Math.max(...labels.map((l) => width(ctx, l, 6.5))) + 6);
    const maxTotal = Math.max(...rows.map((_, i) => totalOf(i)), 0) || 1;
    const room = 44; // for the total after the longest bar
    const bx = x + labelW;
    const scale = (w - labelW - room) / maxTotal;
    const rowH = Math.min(14, (y + h - 4 - top) / rows.length);
    rows.forEach((_, i) => {
      const ry = top + i * rowH;
      text(ctx, cut(ctx, labels[i], labelW - 6, 6.5), x, ry + (rowH - 8) / 2, { size: 6.5, color: C.text });
      let cx = bx;
      const bh = Math.min(rowH * 0.7, 9);
      vals[i].forEach((v, s) => {
        const len = (val(v) ?? 0) * scale;
        if (len <= 0) return;
        const fill = names.length === 1 && c.labelColors?.[i] ? c.labelColors[i]! : colors[s];
        ctx.doc.rect(cx, ry + (rowH - bh) / 2, len, bh).fill(fill);
        cx += len;
      });
      text(ctx, pdfCell(totalOf(i), kindOf), cx + 3, ry + (rowH - 8) / 2, { size: 6.5, color: C.muted });
    });
    return;
  }

  // columns and lines share the axis
  const all = vals.flat().map(val).filter((v): v is number => v !== null);
  const maxV = Math.max(0, ...(stacked ? rows.map((_, i) => totalOf(i)) : all));
  const minV = stacked ? 0 : Math.min(0, ...all);
  const step = niceStep((maxV - minV) / 4);
  const hi = Math.max(step, Math.ceil(maxV / step - 1e-9) * step);
  const lo = Math.floor(minV / step + 1e-9) * step;
  const x0 = x + 40;
  const x1 = x + w - 6;
  const pTop = top + 8;
  const pBottom = y + h - 14;
  const yOf = (v: number) => pBottom - ((v - lo) / (hi - lo)) * (pBottom - pTop);
  for (let g = lo; g <= hi + step * 1e-6; g += step) {
    hline(ctx.doc, x0, x1, yOf(g), 0.5, C.border);
    text(ctx, pdfCell(g, kindOf), x0 - 4, yOf(g) - 3.5, { size: 6.5, color: C.muted, align: "right" });
  }
  const slot = (x1 - x0) / rows.length;
  rows.forEach((_, i) => {
    text(ctx, cut(ctx, labels[i], slot - 1, 6.5), x0 + slot * (i + 0.5), pBottom + 3, { size: 6.5, color: C.muted, align: "center" });
  });
  if (stacked) {
    const bw = Math.min(slot * 0.62, 36);
    rows.forEach((_, i) => {
      let acc = 0;
      vals[i].forEach((v, s) => {
        const a = val(v) ?? 0;
        if (a <= 0) return;
        ctx.doc.rect(x0 + slot * (i + 0.5) - bw / 2, yOf(acc + a), bw, yOf(acc) - yOf(acc + a)).fill(colors[s]);
        acc += a;
      });
      text(ctx, pdfCell(acc, kindOf), x0 + slot * (i + 0.5), yOf(acc) - 9, { size: 6.5, color: C.muted, align: "center" });
    });
    return;
  }
  c.series.forEach((_, s) => {
    let open = false;
    ctx.doc.lineWidth(1.5).strokeColor(colors[s]);
    const pts: [number, number][] = [];
    rows.forEach((__, i) => {
      const v = vals[i][s];
      if (v === null) { open = false; return; }
      const px = x0 + slot * (i + 0.5);
      const py = yOf(v);
      if (open) ctx.doc.lineTo(px, py); else ctx.doc.moveTo(px, py);
      open = true;
      pts.push([px, py]);
      // stroke each run when it ends so a null breaks the line
      if (i + 1 >= rows.length || vals[i + 1][s] === null) ctx.doc.stroke();
    });
    pts.forEach(([px, py]) => ctx.doc.circle(px, py, 2).fill(colors[s]));
  });
}

function drawCharts(ctx: Ctx, r: Report, b: Extract<PdfBlock, { kind: "charts" }>) {
  const w = b.charts.length === 1 ? CONTENT_WIDTH : (CONTENT_WIDTH - 14) / 2;
  b.charts.forEach((c, i) => drawChart(ctx, c, r.tables[c.table], PAGE.margin + i * (w + 14), b.y, w, b.height));
}

function drawRows(ctx: Ctx, b: Extract<PdfBlock, { kind: "tableRows" }>) {
  const { size, widths, align } = b;
  const xs: number[] = [];
  widths.reduce((a, w) => { xs.push(a); return a + w; }, PAGE.margin);
  const lineH = size * 1.3;
  const cell = (lines: string[], c: number, y: number, bold: boolean) =>
    lines.forEach((l, li) => {
      const ty = y + 3 + li * lineH;
      if (align[c] === "right") text(ctx, l, xs[c] + widths[c] - 4, ty, { size, bold, align: "right" });
      else text(ctx, l, xs[c] + 4, ty, { size, bold });
    });
  ctx.doc.rect(PAGE.margin, b.y, CONTENT_WIDTH, b.headerHeight).fill(C.head);
  b.header.forEach((lines, c) => cell(lines, c, b.y, true));
  hline(ctx.doc, PAGE.margin, PAGE.margin + CONTENT_WIDTH, b.y + b.headerHeight, 0.5, C.border);
  let y = b.y + b.headerHeight;
  for (const row of b.rows) {
    if (row.total) hline(ctx.doc, PAGE.margin, PAGE.margin + CONTENT_WIDTH, y, 0.75, C.chip);
    row.cells.forEach((lines, c) => cell(lines, c, y, row.total));
    y += row.height;
    hline(ctx.doc, PAGE.margin, PAGE.margin + CONTENT_WIDTH, y, 0.5, C.border);
  }
}

function drawBlock(ctx: Ctx, r: Report, b: PdfBlock) {
  switch (b.kind) {
    case "header": return drawHeader(ctx, r, b);
    case "keys": return drawKeys(ctx, b);
    case "charts": return drawCharts(ctx, r, b);
    case "tableTitle": return void text(ctx, b.title, PAGE.margin, b.y + 2, { size: 10, bold: true, color: C.heading });
    case "tableRows": return drawRows(ctx, b);
    case "note": return void text(ctx, b.text, PAGE.margin, b.y + 2, { size: 7.5, color: C.muted });
  }
}

export async function reportPdf(r: Report): Promise<Buffer> {
  const doc = newDoc({ Title: r.title, Author: "Media Mind", Subject: r.filters.join(" · ") });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  try {
    const ctx: Ctx = { doc, m: makeMeasure(doc) };
    // The planner and the drawing use the same measure, so the plan's wrapping is what is drawn.
    doc.addPage();
    const plan = planPdf(r, ctx.m);
    plan.pages.forEach((pg, i) => {
      if (i > 0) doc.addPage();
      for (const b of pg.blocks) drawBlock(ctx, r, b);
      const fy = PAGE.height - PAGE.margin - 16;
      hline(doc, PAGE.margin, PAGE.margin + CONTENT_WIDTH, fy, 0.5, C.rule);
      text(ctx, plan.footerLeft, PAGE.margin, fy + 5, { size: 7, color: C.muted });
      text(ctx, `Page ${i + 1} of ${plan.pages.length}`, PAGE.margin + CONTENT_WIDTH, fy + 5, { size: 7, color: C.muted, align: "right" });
    });
    doc.end();
  } catch (e) {
    doc.end();
    await done.catch(() => undefined);
    throw e;
  }
  return done;
}
