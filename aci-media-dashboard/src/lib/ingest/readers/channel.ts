import { isBlank, monthLabel, pad2, readNum, round, xstr } from "../cells";
import { colLetter, issues } from "../issues";
import { ReadError, type ReadResult } from "../read-result";
import type { Sheet, Workbook } from "../workbook";

/** Line-by-line port of his parseChannel (template.html 618-623). Spend is in whole BDT. */

export type ChannelRow = { sl: unknown; n: string; m: number[] };
export type ChannelSheet = { rows: ChannelRow[]; notes: unknown[][] };
export type ChannelData = Record<"elec" | "dig" | "press", ChannelSheet>;

const SHEETS = [["Electronic", "elec"], ["Digital", "dig"], ["Press & Radio", "press"]] as const;
const f2 = (n: number): string => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MON_LABEL = /^([a-z]{3})[a-z]*\s*['’]?\s*(\d{2,4})$/i;
const MON_NUM: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** "Electronic x Mn · Digital y Mn · Press & Radio z Mn": the upload's summary line. Manual Entry uses it too. */
export function channelSummary(data: ChannelData): string {
  const T = (k: keyof ChannelData) => data[k].rows.reduce((t, r) => t + r.m.reduce((a, b) => a + b, 0), 0);
  return `Electronic ${f2(T("elec") / 1e6)} Mn · Digital ${f2(T("dig") / 1e6)} Mn · Press & Radio ${f2(T("press") / 1e6)} Mn`;
}

/** "Channel Cost, Jul'26 to Nov'26" for sorted "YYYY-MM" months; "Channel Cost" for none. */
export const channelLabel = (months: string[]): string =>
  months.length ? `Channel Cost, ${monthLabel(months[0])} to ${monthLabel(months[months.length - 1])}` : "Channel Cost";

/** A header cell as "YYYY-MM": a real Excel date (as the ATL reader reads one), or text like "July'26"; else null. */
function headerMonth(ws: Sheet, r: number, c: number): string | null {
  const cell = ws.cell(r, c);
  if (cell.date) return `${cell.date.getUTCFullYear()}-${pad2(cell.date.getUTCMonth() + 1)}`;
  const mm = xstr(cell.v).match(MON_LABEL);
  const mon = mm ? MON_NUM[mm[1].toLowerCase()] : undefined;
  if (!mm || !mon) return null;
  return `${mm[2].length === 2 ? 2000 + Number(mm[2]) : Number(mm[2])}-${pad2(mon)}`;
}

/** The column's name for a warning: its month label, "Total" for column 15, else its letter. */
function colName(ws: Sheet, c: number): string {
  const h = headerMonth(ws, 2, c) ?? headerMonth(ws, 1, c);
  return h ? monthLabel(h) : c === 15 ? "Total" : colLetter(c);
}

export function readChannel(wb: Workbook): ReadResult<ChannelData> {
  const out = {} as ChannelData;
  const warn: string[] = [];
  const iss = issues("manual");
  const headers: (string | null)[][] = [];
  for (const [sh, key] of SHEETS) {
    const ws = wb.sheet(sh);
    if (!ws) { warn.push(`No "${sh}" sheet`); out[key] = { rows: [], notes: [] }; continue; }
    const rows: ChannelRow[] = [], notes: unknown[][] = [];
    for (let r = 3; r <= ws.maxRow; r++) {
      const a = ws.v(r, 1), b = ws.v(r, 2);
      if (/^(total|contribution)$/i.test(xstr(a))) continue;
      const at = { row: r, sheet: sh };
      const cells = Array.from({ length: 13 }, (_, i) => ({ c: i + 3, v: ws.v(r, i + 3), rn: readNum(ws.v(r, i + 3)) }));
      if (isBlank(b)) {
        if (cells.some((x) => x.rn.n !== 0 || x.rn.junk)) iss.missingName(at, "channel name");
        continue;
      }
      for (const x of cells) if (x.rn.junk) iss.badNumber(at, colName(ws, x.c), x.v);
      const m = cells.slice(0, 12).map((x) => round(x.rn.n, 6));
      const st = cells[12].rn.n, s = m.reduce((t, v) => t + v, 0);
      if (Math.abs(s - st) > 1) notes.push([xstr(b), Math.round(s), typeof cells[12].v === "number" ? cells[12].v : null]);
      rows.push({ sl: a, n: xstr(b), m });
    }
    out[key] = { rows, notes };
    if (!headers.length || key === "elec") {
      // The real file has the month labels in row 2 (row 1 is blank); synthetic files may use row 1. The row with the
      // most month cells wins (row 2 on a tie), so a stray date in row 1 cannot beat his row 2 labels.
      const [r1, r2] = [1, 2].map((hr) => Array.from({ length: 12 }, (_, i) => headerMonth(ws, hr, i + 3)));
      const count = (h: (string | null)[]) => h.filter(Boolean).length;
      headers[0] = count(r1) > count(r2) ? r1 : r2;
    }
  }
  if (!out.elec.rows.length && !out.dig.rows.length && !out.press.rows.length) throw new ReadError("None of the Electronic, Digital or Press & Radio sheets had rows.");

  // Months: the header months (columns 3-14), kept when any sheet has a non-zero value in that column.
  const allRows = [...out.elec.rows, ...out.dig.rows, ...out.press.rows];
  const months: string[] = [];
  (headers[0] ?? []).forEach((m, i) => {
    if (m && allRows.some((r) => r.m[i])) months.push(m);
  });
  months.sort();
  const rowCount = allRows.length;
  return {
    type: "channel",
    datasetKey: "channel",
    label: channelLabel(months),
    summary: channelSummary(out),
    months,
    rowCount,
    data: out,
    warnings: [...warn, ...iss.lines()],
  };
}
