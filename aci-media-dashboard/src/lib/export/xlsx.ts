import * as XLSX from "xlsx";
import { downloadedLine, sheetNames, type ColumnKind, type Report, type ReportValue } from "./report";

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

// cellXfs index: 0 normal; 1 bold text; 2 int; 3 bold int; 4 dec; 5 bold dec; 6 pct; 7 bold pct; 8 date; 9 bold date; 10 dec4; 11 bold dec4
const STYLE_OF: Record<ColumnKind, number> = { text: 0, int: 2, dec: 4, pct: 6, date: 8, dec4: 10 };

const STYLES =
  HEAD +
  `<styleSheet xmlns="${NS}">` +
  '<numFmts count="4"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="0.0%"/><numFmt numFmtId="166" formatCode="d mmm yyyy"/><numFmt numFmtId="167" formatCode="0.0000"/></numFmts>' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="12">' +
  [0, 0, 3, 3, 164, 164, 165, 165, 166, 166, 167, 167]
    .map((f, i) => `<xf numFmtId="${f}" fontId="${i % 2}" fillId="0" borderId="0" xfId="0"${f ? ' applyNumberFormat="1"' : ""}${i % 2 ? ' applyFont="1"' : ""}/>`)
    .join("") +
  "</cellXfs>" +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  "</styleSheet>";

function esc(s: string): string {
  // remove characters outside XML 1.0, then escape
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function colRef(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function serial(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  return (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000;
}

function textCell(ref: string, s: string, style: number): string {
  return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${esc(s)}</t></is></c>`;
}

function cell(ref: string, v: ReportValue, kind: ColumnKind, bold: boolean): string {
  if (v === null) return "";
  const b = bold ? 1 : 0;
  if (typeof v === "string") {
    if (kind === "date") {
      const n = serial(v);
      if (n !== null) return `<c r="${ref}" s="${STYLE_OF.date + b}"><v>${n}</v></c>`;
    }
    return textCell(ref, v, b);
  }
  if (!Number.isFinite(v)) return "";
  if (kind === "text") return textCell(ref, String(v), b);
  return `<c r="${ref}" s="${STYLE_OF[kind] + b}"><v>${v}</v></c>`;
}

type Cells = string; // one row, already built <c> strings joined
function sheetXml(rows: Cells[], widths: number[], frozen: boolean): string {
  const views = frozen
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
  const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const data = rows.map((r, i) => `<row r="${i + 1}">${r}</row>`).join("");
  return HEAD + `<worksheet xmlns="${NS}">${views}${cols}<sheetData>${data}</sheetData></worksheet>`;
}

function summarySheet(r: Report): string {
  const rows: Cells[] = [];
  rows.push(textCell("A1", r.title, 1));
  rows.push(textCell("A2", r.subtitle, 0));
  for (const f of r.filters) rows.push(textCell(`A${rows.length + 1}`, f, 0));
  rows.push(textCell(`A${rows.length + 1}`, downloadedLine(r.downloadedOn), 0));
  rows.push("");
  const h = rows.length + 1;
  rows.push(textCell(`A${h}`, "Key number", 1) + textCell(`B${h}`, "Value", 1) + textCell(`C${h}`, "Unit", 1));
  for (const k of r.keys) {
    const n = rows.length + 1;
    rows.push(textCell(`A${n}`, k.label, 0) + cell(`B${n}`, k.value, k.kind, false) + textCell(`C${n}`, k.unit, 0));
  }
  return sheetXml(rows, [34, 16, 12], false);
}

function tableSheet(t: Report["tables"][number]): string {
  const rows: Cells[] = [];
  rows.push(t.columns.map((c, i) => textCell(`${colRef(i)}1`, c.heading, 1)).join(""));
  for (const row of t.rows) {
    const n = rows.length + 1;
    rows.push(t.columns.map((c, i) => cell(`${colRef(i)}${n}`, row.cells[i] ?? null, c.kind, !!row.total)).join(""));
  }
  const widths = t.columns.map((c, i) => {
    let len = c.heading.length;
    for (const row of t.rows) {
      const v = row.cells[i];
      if (typeof v === "string") len = Math.max(len, v.length);
    }
    return Math.min(60, Math.max(8, len + 2));
  });
  return sheetXml(rows, widths, true);
}

export function reportXlsx(r: Report): Uint8Array {
  const names = ["Summary", ...sheetNames(r.tables.map((t) => t.title))];
  const sheets = [summarySheet(r), ...r.tables.map(tableSheet)];

  const contentTypes =
    HEAD +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") +
    "</Types>";
  const rootRels =
    HEAD + `<Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${REL_NS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const workbook =
    HEAD +
    `<workbook xmlns="${NS}" xmlns:r="${REL_NS}"><sheets>` +
    names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
    "</sheets></workbook>";
  const wbRels =
    HEAD +
    `<Relationships xmlns="${PKG_REL}">` +
    sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL_NS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
    `<Relationship Id="rId${sheets.length + 1}" Type="${REL_NS}/styles" Target="styles.xml"/></Relationships>`;

  const c = XLSX.CFB.utils.cfb_new({ type: "zip" } as never);
  const add = (path: string, body: string) => XLSX.CFB.utils.cfb_add(c, `/${path}`, Buffer.from(body, "utf8"));
  add("[Content_Types].xml", contentTypes);
  add("_rels/.rels", rootRels);
  add("xl/workbook.xml", workbook);
  add("xl/_rels/workbook.xml.rels", wbRels);
  add("xl/styles.xml", STYLES);
  sheets.forEach((s, i) => add(`xl/worksheets/sheet${i + 1}.xml`, s));
  const buf = XLSX.CFB.write(c, { fileType: "zip", type: "buffer", compression: true } as never) as Buffer;
  return new Uint8Array(buf);
}
