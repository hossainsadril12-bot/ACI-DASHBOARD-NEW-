import { monthLabel, round, xstr } from "../cells";
import { NeedsBusinessError, ReadError, type ReaderContext, type ReadResult } from "../read-result";
import type { CellValue, Workbook } from "../workbook";
import { currentFyStart, fyMonths, fyName } from "../../fy";
import { isBrandName } from "../brands";

/** Line-by-line port of his parseDigital (template.html 583-605). Spend is in USD. */

const PLATFORMS = ["Meta", "YouTube", "TikTok"] as const;
type Platform = (typeof PLATFORMS)[number];

export type DigitalAd = {
  bz: string; p: Platform; b: string; m: string | null;
  content?: string; link?: string; bid?: string;
  reach?: number; imp?: number; views?: number; eng?: number; clicks?: number; freq?: number; spend?: number; v25?: number; v100?: number;
  p2: string;
};
export type DigitalRawRow = { bz: string; m: string | null; r: (string | number | null)[] };
export type DigitalData = { dig: DigitalAd[]; raw: Record<Platform, DigitalRawRow[]> };

/** His sheet's headings per platform: the raw rows hold their cells in this order (the 2.2 tables show them as is). */
export const DCOLS: Record<Platform, string[]> = {
  Meta: ["Brand", "Month", "Content Type", "Content Link", "Bid Type", "Reach", "Impressions", "CPM", "ThruPlays", "CPV", "Video Play at % 25%", "Video Play at % 50%", "Video Play at % 75%", "Video Play at % 95%", "Video Play at % 100%", "Post Engagements", "CPE", "Clicks", "CTR", "CPC", "Frequency", "VTR (6/10/15 Sec)", "Spent (USD)"],
  YouTube: ["Brand", "Month", "Content Type", "Content Link", "Bid Type", "Impressions", "CPM", "TrueView", "CPV", "Video Play at % 25%", "Video Play at % 50%", "Video Play at % 75%", "Video Play at % 100%", "Clicks", "CTR", "CPC", "Unique User", "Avg. Imp. Freq. /User", "Spent (USD)"],
  TikTok: ["Brand", "Month", "Content Type", "Content Link", "Objectives", "Reach", "Impressions", "CPM", "Video views", "CPV", "Video Plays at % 25%", "Video Plays at % 50%", "Video Plays at % 75%", "Video Plays at % 100%", "Clicks", "CTR", "CPC", "Frequency", "Cost"],
};
const DAL: Record<string, string[]> = {
  content: ["content type"], link: ["content link"], bid: ["bid type", "objectives"], reach: ["reach", "unique user"], imp: ["impressions"],
  views: ["thruplays", "trueview", "video views"], eng: ["post engagements"], clicks: ["clicks"], freq: ["frequency", "avg. imp. freq. /user"], spend: ["spent (usd)", "cost"],
};
const MONTH_KEYS = ["jul", "aug", "sep", "oct", "nov", "dec", "jan", "feb", "mar", "apr", "may", "jun"] as const;
const TOTAL = /^(grand )?total$/i;
/** His line 598-602 fill for an empty Content Type, with " - " where his code wrote an en dash (the dash is his code's, not his sheet's). */
const TVC = "Master TVC - ";

/**
 * The FY start a file name holds ("FY_26-27", "FY 26-27", "FY2026-27", "FY 2026-2027", "2026-27"), when its two years
 * are one FY and it starts in 2020 to 2099; else null. "FY" must start a word ("_" counts as a break), so "Notify" is not one.
 */
function fyStartInName(fileName: string): number | null {
  const m = fileName.match(/(?<![a-z])fy[\s_-]*(\d{4}|\d{2})\s*[-_]\s*(\d{4}|\d{2})(?!\d)/i) ?? fileName.match(/(?<!\d)(\d{4})-(\d{2})(?!\d)/);
  if (!m) return null;
  const start = m[1].length === 2 ? 2000 + Number(m[1]) : Number(m[1]);
  const end = Number(m[2]);
  const oneFy = m[2].length === 4 ? end === start + 1 : (start + 1) % 100 === end;
  return oneFy && start >= 2020 && start <= 2099 ? start : null;
}

/** For a month cell without a year: month name to "YYYY-MM" in the FY the file is about, from its name, else the FY
 *  the upload falls in (Dhaka). */
function fyMonthMap(ctx: ReaderContext): { monk: Record<string, string>; note: string } {
  const named = fyStartInName(ctx.fileName);
  const start = named ?? currentFyStart(ctx.now ?? new Date());
  const months = fyMonths(start);
  const monk = Object.fromEntries(MONTH_KEYS.map((k, i) => [k, months[i]]));
  return { monk, note: `Months read as FY ${fyName(start)} (${named !== null ? "from the file name" : "from today's date"})` };
}

/** A month name, then maybe a year ("Jul'26", " July '26 ", "Sept'26", "Jul’26", "Jul 2026", "July'26\n\n"). */
const MONTH_CELL = /^([a-z]+)\.?[\s'‘’`-]*(\d{4}|\d{2})?(?!\d)/i;
const WITH_YEAR = "Months read from the month cells";

/** A month cell as "YYYY-MM": its own year when it has one, else its month in the fallback FY; null when not a month. */
function cellMonth(text: string, monk: Record<string, string>): { m: string; fromCell: boolean } | null {
  const hit = text.toLowerCase().match(MONTH_CELL);
  if (!hit) return null;
  const k = hit[1].slice(0, 3);
  const i = (MONTH_KEYS as readonly string[]).indexOf(k);
  if (i < 0) return null;
  if (!hit[2]) return { m: monk[k], fromCell: false };
  const year = hit[2].length === 2 ? 2000 + Number(hit[2]) : Number(hit[2]);
  return { m: `${year}-${monk[k].slice(5)}`, fromCell: true };
}

/** A cell as a number the way his reader reads one: a number as is, text like "1,234" or "0.34 USD" by its first number. */
export const xnum = (v: CellValue): number | null => {
  if (typeof v === "number") return v;
  if (typeof v === "string") { const m = v.replace(/,/g, "").match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; }
  return null;
};

/** His brand name rules (template.html), except that his "every Savlon is Savlon Soap" rule only covers names that are not
 *  on his brand list: "Savlon Handwash" stays as written (before any " - "), and the catalog then names it. */
export function dNorm(b: string): string {
  const l = b.toLowerCase();
  const head = b.split(" - ")[0].replace(/\s+/g, " ").trim();
  if (l.includes("savlon") && !l.includes("savlon men")) return isBrandName(head) ? head : "Savlon Soap";
  if (l.includes("skinzen")) return "SkinZen";
  if (l.includes("shinex")) return "Shinex";
  if (l.includes("neem")) return "Neem";
  if (l.includes("septex") || l.includes("spetex")) return "Septex";
  if (l.startsWith("wonder")) return "Wonder";
  return b.split(" - ")[0].trim();
}

/** Every brand named in column A of the three platform sheets, normalised the way his reader names them. */
export function digitalBrands(wb: Workbook): string[] {
  const out: string[] = [];
  for (const plat of PLATFORMS) {
    const ws = wb.sheet(plat);
    if (!ws) continue;
    let start = 2; // his parseDigital: row 2 holding numbers is the percentage sub-header, data starts at row 3
    for (let c = 1; c <= ws.maxCol; c++) if (typeof ws.v(2, c) === "number") { start = 3; break; }
    for (let r = start; r <= ws.maxRow; r++) {
      const s = xstr(ws.v(r, 1));
      if (s && !TOTAL.test(s)) out.push(dNorm(s));
    }
  }
  return out;
}

/** Reads one business's Digital file. The business comes from the caller. */
export function readDigital(wb: Workbook, ctx: ReaderContext): ReadResult<DigitalData> {
  if (!ctx.business) throw new NeedsBusinessError("Pick the business.");
  const { slug, name: biz } = ctx.business;

  const dig: DigitalAd[] = [];
  const raw: DigitalData["raw"] = { Meta: [], YouTube: [], TikTok: [] };
  const { monk: MONK, note } = fyMonthMap(ctx);
  const warn: string[] = [];
  let usedFy = false;
  for (const plat of PLATFORMS) {
    const ws = wb.sheet(plat);
    if (!ws) { warn.push(`No "${plat}" sheet`); continue; }
    const h: Record<string, number> = {};
    let last: string | null = null;
    for (let c = 1; c <= ws.maxCol; c++) {
      const a = ws.v(1, c), b = ws.v(2, c);
      if (a != null && xstr(a)) last = xstr(a);
      const k = typeof b === "number" && last ? `${last} ${Math.round(b * 100)}%` : a != null && xstr(a) ? xstr(a) : null;
      if (k && !(k.toLowerCase() in h)) h[k.toLowerCase()] = c;
    }
    const m: Record<string, number> = {};
    for (const [k, al] of Object.entries(DAL)) for (const a of al) if (a in h) { m[k] = h[a]; break; }
    for (const [hk, c] of Object.entries(h)) {
      if (hk.includes("play") && / 25%$/.test(hk) && !m.v25) m.v25 = c;
      if (hk.includes("play") && / 100%$/.test(hk) && !m.v100) m.v100 = c;
    }
    let start = 2;
    for (let c = 1; c <= ws.maxCol; c++) if (typeof ws.v(2, c) === "number") { start = 3; break; }
    const sp = h["spent (usd)"] || h["cost"], im = h["impressions"];
    let b: string | null = null, mo: string | null = null, moFy = false, n = 0;
    for (let r = start; r <= ws.maxRow; r++) {
      const bv = ws.v(r, 1), mv = ws.v(r, 2);
      if (bv != null && xstr(bv)) { if (TOTAL.test(xstr(bv))) continue; b = xstr(bv); }
      const cm = mv != null && xstr(mv) ? cellMonth(xstr(mv), MONK) : null;
      if (cm) { mo = cm.m; moFy = !cm.fromCell; }
      const s_ = sp ? ws.v(r, sp) : null, i_ = im ? ws.v(r, im) : null;
      if (typeof s_ !== "number" && typeof i_ !== "number") continue;
      if (mo && moFy) usedFy = true;
      const o: Record<string, unknown> = { bz: biz, p: plat, b, m: mo };
      for (const [k, c] of Object.entries(m)) {
        const v = ws.v(r, c);
        if (["content", "link", "bid"].includes(k)) { if (v != null && xstr(v)) o[k] = xstr(v); }
        else { const nv = xnum(v); if (nv != null) o[k] = nv; }
      }
      const mm = (b || "").match(/\(([^)]+)\)|\|\s*(.+)$| - (.+)$/);
      if (mm && !o.content && (b || "").toLowerCase().includes("savlon")) o.content = TVC + (mm[1] || mm[2] || mm[3]).trim();
      if (mm && !o.content && (b || "").includes(" - ")) o.content = TVC + b!.split(" - ")[1].trim();
      const lk = ((o.link as string | undefined) || "").toLowerCase();
      o.p2 = plat === "Meta" && lk.includes("facebook") ? "Facebook" : plat === "Meta" && lk.includes("instagram") ? "Instagram" : plat;
      o.b = dNorm(b || "");
      dig.push(o as DigitalAd);
      const row = DCOLS[plat].map((k) => {
        const c = h[k.toLowerCase()];
        let v: CellValue = c ? ws.v(r, c) : null;
        if (k === "Brand") v = b;
        if (k === "Month") v = mv != null && xstr(mv) ? xstr(mv) : null;
        if (typeof v === "number") v = round(v, 6);
        if (typeof v === "string") v = v.trim() || null;
        return v as string | number | null;
      });
      if (!row[2] && mm && (b || "").toLowerCase().includes("savlon")) row[2] = TVC + (mm[1] || mm[2] || mm[3]).trim();
      row[0] = dNorm(b || "");
      raw[plat].push({ bz: biz, m: mo, r: row });
      n++;
    }
    if (!n) warn.push(`${plat}: no rows with spend or impressions`);
  }
  if (!dig.length) throw new ReadError("No ad rows were found in the Meta, YouTube or TikTok sheets.");
  warn.unshift(usedFy ? note : WITH_YEAR);
  if (dig.some((o) => !o.m)) warn.push(`${dig.filter((o) => !o.m).length} rows have no month`);
  const spend = dig.reduce((t, o) => t + (o.spend || 0), 0);
  const months = [...new Set(dig.map((o) => o.m).filter((x): x is string => !!x))].sort();
  return {
    type: "digital",
    datasetKey: `digital:${slug}`,
    label: months.length ? `Digital, ${biz}, ${monthLabel(months[0])} to ${monthLabel(months[months.length - 1])}` : `Digital, ${biz}`,
    summary: `${biz}: ${dig.length} ads · $${Math.round(spend).toLocaleString("en-US")} spend · ${months.map(monthLabel).join(", ")}`,
    months,
    rowCount: dig.length,
    data: { dig, raw },
    warnings: warn,
  };
}
