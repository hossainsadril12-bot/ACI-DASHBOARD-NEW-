/**
 * The PowerPoint writer: places a planPptx plan with pptxgenjs. Native charts (editable in PowerPoint) and native
 * tables. All layout decisions are in pptx-plan.ts; this file only maps them to pptxgenjs calls.
 */
import PptxGenJS from "pptxgenjs";
import { pdfMeasure } from "./pdf";
import { CELL_PAD_X, CELL_PAD_Y, KEYS_PER_ROW, SLIDE, TABLE_TOP, planPptx, type PptxSlide } from "./pptx-plan";
import type { Report } from "./report";
import { xmlSafe } from "./xml-safe";

export const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

const FONT = "DM Sans";
const C = { text: "374151", title: "1e293b", muted: "6b7280", rule: "d1d5db", border: "e5e7eb", head: "f3f4f6", chip: "9ca3af" };
const hex = (c: string) => c.replace(/^#/, "").toUpperCase();
const M = SLIDE.margin;
const W = SLIDE.width - 2 * M;

type Slide = ReturnType<PptxGenJS["addSlide"]>;

function title(s: Slide, text: string) {
  s.addText(text, { x: M, y: 0.4, w: W, h: 0.5, fontFace: FONT, fontSize: 22, bold: true, color: C.title, margin: 0 });
}

function footer(s: Slide, left: string, n: number, total: number) {
  s.addShape("line", { x: M, y: 6.95, w: W, h: 0, line: { color: C.rule, width: 0.75 } });
  s.addText(left, { x: M, y: 7.0, w: W - 1.2, h: 0.3, fontFace: FONT, fontSize: 9, color: C.muted, margin: 0 });
  s.addText(`${n} / ${total}`, { x: M + W - 1.2, y: 7.0, w: 1.2, h: 0.3, fontFace: FONT, fontSize: 9, color: C.muted, align: "right", margin: 0 });
}

function note(s: Slide, text: string | null, y: number) {
  if (text) s.addText(text, { x: M, y, w: W, h: 0.3, fontFace: FONT, fontSize: 10, color: C.muted, margin: 0 });
}

function cover(s: Slide, p: Extract<PptxSlide, { kind: "cover" }>) {
  s.addText("Media Mind · ACI Limited", { x: M, y: 1.6, w: W, h: 0.35, fontFace: FONT, fontSize: 14, color: C.muted, margin: 0 });
  s.addText(p.title, { x: M, y: 2.0, w: W, h: 0.9, fontFace: FONT, fontSize: 40, bold: true, color: C.title, margin: 0 });
  s.addText(p.subtitle, { x: M, y: 2.95, w: W, h: 0.45, fontFace: FONT, fontSize: 16, color: C.text, margin: 0 });
  s.addText(p.business, { x: M, y: 3.55, w: W, h: 0.4, fontFace: FONT, fontSize: 16, bold: true, color: C.text, margin: 0 });
  // Chips: one text box each, outlined, laid out left to right and wrapping to a new line at the content width.
  let x = M, y = 4.15;
  for (const f of p.filters) {
    const w = Math.min(W, 0.3 + f.length * 0.085); // 11 pt DM Sans averages about 0.085 in per character
    if (x > M && x + w > M + W) { x = M; y += 0.42; }
    s.addText(f, { x, y, w, h: 0.32, fontFace: FONT, fontSize: 11, color: C.text, align: "center", valign: "middle",
      line: { color: C.chip, width: 0.75 }, rectRadius: 0.08, shape: "roundRect", margin: 0 });
    x += w + 0.12;
  }
  s.addText(p.downloaded, { x: M, y: y + 0.6, w: W, h: 0.3, fontFace: FONT, fontSize: 11, color: C.muted, margin: 0 });
}

function keys(s: Slide, p: Extract<PptxSlide, { kind: "keys" }>) {
  title(s, "Key numbers");
  const gap = 0.25, w = (W - gap * (KEYS_PER_ROW - 1)) / KEYS_PER_ROW, h = 1.6;
  p.keys.forEach((k, i) => {
    const x = M + (i % KEYS_PER_ROW) * (w + gap), y = 1.3 + Math.floor(i / KEYS_PER_ROW) * (h + gap);
    s.addShape("rect", { x, y, w, h, fill: { color: "FFFFFF" }, line: { color: C.border, width: 0.75 } });
    s.addText(k.label, { x: x + 0.2, y: y + 0.18, w: w - 0.4, h: 0.4, fontFace: FONT, fontSize: 12, color: C.muted, margin: 0 });
    s.addText(k.value, { x: x + 0.2, y: y + 0.6, w: w - 0.4, h: 0.55, fontFace: FONT, fontSize: 24, bold: true, color: C.title, margin: 0, fit: "shrink" });
    s.addText(k.unit, { x: x + 0.2, y: y + 1.15, w: w - 0.4, h: 0.3, fontFace: FONT, fontSize: 11, color: C.muted, margin: 0 });
  });
}

function chart(pptx: PptxGenJS, s: Slide, p: Extract<PptxSlide, { kind: "chart" }>) {
  title(s, p.title);
  s.addText(p.unit, { x: M, y: 0.92, w: W, h: 0.3, fontFace: FONT, fontSize: 12, color: C.muted, margin: 0 });
  // The types only allow catAxisOrientation "minMax", so horizontal bars are reversed here: PowerPoint draws the
  // first category at the bottom, and the page shows the first row at the top.
  const flip = p.chartKind === "bars";
  const ord = <T,>(a: T[]) => (flip ? [...a].reverse() : a);
  const labels = ord(p.labels);
  const data = p.series.map((ser) => ({ name: ser.name, labels, values: ord(ser.values) }));
  const common = {
    x: M, y: 1.3, w: W, h: p.note ? 5.25 : 5.5,
    showLegend: p.series.length > 1, legendPos: "b" as const, legendFontFace: FONT, legendFontSize: 11,
    dataLabelFontFace: FONT, catAxisLabelFontFace: FONT, catAxisLabelFontSize: 10, valAxisLabelFontFace: FONT, valAxisLabelFontSize: 10,
    catAxisLabelColor: C.text, valAxisLabelColor: C.text, valAxisLabelFormatCode: p.format,
    valGridLine: { color: C.border, size: 0.5 }, catGridLine: { style: "none" as const },
  };
  if (p.chartKind === "lines") {
    s.addChart(pptx.ChartType.line, data, { ...common, chartColors: p.series.map((x) => hex(x.color)), lineSize: 2, lineDataSymbolSize: 6 });
  } else {
    s.addChart(pptx.ChartType.bar, data, {
      ...common,
      barDir: p.chartKind === "columns" ? "col" : "bar",
      barGrouping: "stacked", barGapWidthPct: 60,
      chartColors: (p.pointColors ? ord(p.pointColors) : p.series.map((x) => x.color)).map(hex),
    });
  }
  note(s, p.note, 6.6);
}

function table(s: Slide, p: Extract<PptxSlide, { kind: "table" }>) {
  title(s, p.title);
  const cell = (t: string, i: number, bold: boolean, head: boolean) => ({
    text: t,
    options: { bold, align: head ? ("left" as const) : p.columns[i].align, valign: "top" as const,
      fill: head ? { color: C.head } : undefined },
  });
  const rows = [
    p.columns.map((c, i) => cell(c.heading, i, true, true)),
    ...p.rows.map((r) => r.cells.map((t, i) => cell(t, i, r.total, false))),
  ];
  s.addTable(rows, {
    x: M, y: TABLE_TOP, w: W, colW: p.columns.map((c) => c.width), rowH: [p.headerHeight, ...p.rows.map((r) => r.height)],
    fontFace: FONT, fontSize: p.size, color: C.text, border: { type: "solid", pt: 0.5, color: C.border },
    margin: [CELL_PAD_Y, CELL_PAD_X, CELL_PAD_Y, CELL_PAD_X], autoPage: false,
  });
  const used = p.headerHeight + p.rows.reduce((a, r) => a + r.height, 0);
  note(s, p.note, TABLE_TOP + used + 0.1);
}

export async function reportPptx(r: Report): Promise<Buffer> {
  const plan = planPptx(r, await pdfMeasure());
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = xmlSafe(r.title);
  pptx.company = "ACI Limited";
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };
  const total = plan.slides.length;
  plan.slides.forEach((p, i) => {
    const s = pptx.addSlide();
    s.background = { color: "FFFFFF" };
    if (p.kind === "cover") cover(s, p);
    else {
      if (p.kind === "keys") keys(s, p);
      else if (p.kind === "chart") chart(pptx, s, p);
      else table(s, p);
      footer(s, plan.footerLeft, i + 1, total);
    }
  });
  const out = await pptx.write({ outputType: "STREAM", compression: true });
  return Buffer.from(out as ArrayBuffer);
}
