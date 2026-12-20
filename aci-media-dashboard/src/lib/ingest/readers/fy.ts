import { pad2, readNum, round, xstr } from "../cells";
import { colLetter, issues } from "../issues";
import { currentFyStart, fyName, fyReadNote, fyStartInName } from "../../fy";
import { ReadError, type ReaderContext, type ReadResult } from "../read-result";
import type { Workbook } from "../workbook";

/** Line-by-line port of his parseFY (template.html 607-616). Spend is in BDT Mn.
 *  Differs from his parseFY on purpose: it keeps 6 decimals instead of 4, so page totals match the cells of his file. */

export type FyRow = { biz: string; b: string; med: string; m: number[]; py: number };

/** The warning when the file has no business summary table: the businesses are his standard order, not the file's. */
export const FY_STANDARD_ORDER = "Business summary table not found; used the standard business order";
const FYM = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun"];
const f2 = (n: number): string => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function readFy(wb: Workbook, ctx?: ReaderContext): ReadResult<FyRow[]> {
  let ws = null;
  for (const s of wb.sheets) if (/final report/i.test(s.name) && s.visible) { ws = wb.sheet(s.name); break; }
  if (!ws) ws = wb.sheet(wb.sheets.findIndex((s) => s.visible));
  if (!ws) throw new ReadError("No visible report sheet was found.");
  let hr = 0;
  for (let r = 1; r <= 10; r++) if (/^brand$/i.test(xstr(ws.v(r, 1)))) { hr = r; break; }
  if (!hr) throw new ReadError(`The header row ("Brand · Media · July…") wasn't found in sheet "${ws.name}".`);
  const names: string[] = [];
  for (let r = hr + 1; r <= ws.maxRow; r++) {
    if (/^business$/i.test(xstr(ws.v(r, 1)))) {
      for (let q = r + 1; q <= ws.maxRow; q++) { const n = xstr(ws.v(q, 1)); if (!n || /^total$/i.test(n)) break; names.push(n); }
      break;
    }
  }
  const groups = names.length ? names : ["Toiletries", "Hygiene", "Salt", "Foods", "Electrolyte", "Commodity"];
  const out: FyRow[] = [];
  const iss = issues("manual");
  const colName = (c: number) => xstr(ws.v(hr, c)) || colLetter(c);
  let g = 0, b: string | null = null;
  for (let r = hr + 1; r <= ws.maxRow; r++) {
    const a = xstr(ws.v(r, 1));
    if (/^grand total$/i.test(a)) break;
    if (/^total$/i.test(a)) { g++; b = null; continue; }
    if (a) b = a;
    let med = xstr(ws.v(r, 2));
    const at = { row: r };
    const cells = [...Array.from({ length: 12 }, (_, i) => i + 3), 16].map((c) => ({ c, v: ws.v(r, c), rn: readNum(ws.v(r, c)) }));
    if (!med || !b) {
      if (cells.some((x) => x.rn.n !== 0 || x.rn.junk)) iss.missingName(at, b ? "media" : "brand");
      continue;
    }
    if (med === "Press") med = "Print";
    for (const x of cells) if (x.rn.junk) iss.badNumber(at, colName(x.c), x.v);
    const mv = cells.slice(0, 12).map((x) => round(x.rn.n, 6));
    out.push({ biz: groups[g] || "Others", b, med, m: mv, py: round(cells[12].rn.n, 6) });
  }
  const rows = out.filter((r) => r.m.some((v) => v) || r.py);
  if (!rows.length) throw new ReadError("No brand rows with values were found.");
  const tot = rows.reduce((t, r) => t + r.m.reduce((a, c) => a + c, 0), 0);
  const nm = FYM.filter((_, i) => rows.some((r) => r.m[i])).length;

  // The FY: the sheet name's "2026-27", else the file name's, else today's (Dhaka); the last two say so in a note.
  const fyMatch = ws.name.match(/(\d{4})-(\d{2})/);
  const named = fyMatch ? null : fyStartInName(ctx?.fileName ?? "", true);
  const startYear = fyMatch ? Number(fyMatch[1]) : named ?? currentFyStart(ctx?.now ?? new Date());
  const months: string[] = [];
  FYM.forEach((_, i) => {
    if (!rows.some((r) => r.m[i])) return;
    const calMonth = ((i + 6) % 12) + 1; // Jul=7 ... Dec=12, Jan=1 ... Jun=6
    months.push(`${i < 6 ? startYear : startYear + 1}-${pad2(calMonth)}`);
  });
  const warnings = names.length ? [] : [FY_STANDARD_ORDER];
  if (!fyMatch) warnings.unshift(fyReadNote(startYear, named !== null));
  return {
    type: "fy",
    datasetKey: "fy",
    label: fyMatch ? `FY spend, FY ${fyMatch[1]}-${fyMatch[2]}` : `FY spend, FY ${fyName(startYear)}`,
    summary: `${new Set(rows.map((r) => r.b)).size} brands · ${groups.length} business groups · FY spend ${f2(tot)} Mn over ${nm} months`,
    months,
    rowCount: rows.length,
    data: rows,
    warnings: [...warnings, ...iss.lines()],
  };
}
