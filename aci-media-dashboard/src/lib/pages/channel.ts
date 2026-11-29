import type { ChannelSheet } from "@/lib/ingest/readers/channel";
import { fyMonthLabels, fyName, type ChannelKey } from "@/lib/manual/rules";
import { dayLabel } from "@/lib/month";
import { formatMn } from "@/lib/pages/fy-spend";
import { r6, sum } from "@/lib/pages/numbers";

// 4.1 to 4.3 Channel Wise Spend: one sheet of the channel dataset as the page's numbers. Pure; the page only renders this.

export type { ChannelKey };

export const CHANNEL_PAGES: Record<ChannelKey, { code: string; title: string; href: string; sub: string; noun: string; plural: string }> = {
  elec: { code: "4.1", title: "Electronic Media", href: "/channel/electronic", sub: "TV spend by channel", noun: "Channel", plural: "Channels" },
  dig: { code: "4.2", title: "Digital Media", href: "/channel/digital", sub: "Digital spend by platform", noun: "Platform", plural: "Platforms" },
  press: { code: "4.3", title: "Press & Radio", href: "/channel/press-radio", sub: "Newspaper and radio spend by name", noun: "Newspaper / station", plural: "Newspapers / stations" },
};

/** The `rows` address parameter, allowlisted: only "spend" narrows the table; anything else means all. */
export function parseRowsParam(v: unknown): "all" | "spend" {
  return v === "spend" ? "spend" : "all";
}

/** Whole BDT with en-US grouping; 0 is "0" (the page shows "–" itself), never "-0". */
export function formatBdt(n: number): string {
  const r = Math.round(n);
  return (r === 0 ? 0 : r).toLocaleString("en-US");
}

export type ChannelView = {
  fyLabel: string;
  monthLabels: string[];
  reported: number;
  lastLabel: string | null;
  prevLabel: string | null;
  listed: number;
  withSpend: number;
  /** BDT Mn. */
  cards: { fytd: number; last: number | null; changePct: number | null; top: { name: string; total: number; share: number } | null };
  /** Whole BDT (stored precision), after the rows filter; m null = not reported; mn in BDT Mn. */
  rows: { sl: string; name: string; m: (number | null)[]; total: number; pct: number; mn: number }[];
  /** Whole BDT, over the shown rows; mn is the grand total in BDT Mn. */
  totals: { m: (number | null)[]; total: number; mn: number };
  /** Whole %, null = not reported. */
  contribution: (number | null)[];
  /** Biggest month cell in the shown rows, whole BDT. */
  maxCell: number;
  /** Reported months, BDT Mn. */
  chart: { label: string; value: number }[];
  /** Rows with spend, biggest first; value in BDT Mn, pct to 1 decimal. */
  share: { name: string; value: number; pct: number }[];
  /** Whole BDT. */
  footnote: { name: string; sum: number; sheetTotal: number | null }[];
  empty: boolean;
};

/** Rounded half away from zero to `d` decimals, never -0. */
const roundAway = (x: number, d = 0) => {
  const p = 10 ** d;
  const a = Math.round(Math.abs(x) * p) / p;
  return a === 0 ? 0 : Math.sign(x) * a;
};
const mn = (bdt: number) => bdt / 1e6;
const share = (part: number, whole: number, d: number) => (whole ? roundAway((part / whole) * 100, d) : 0);

export function channelView(input: { sheet: ChannelSheet; fyStart: number; rows: "all" | "spend" }): ChannelView {
  const { sheet, fyStart } = input;
  const monthLabels = fyMonthLabels(fyStart);
  const cells = sheet.rows.map((r) => monthLabels.map((_, i) => r.m[i] ?? 0));
  const reported = monthLabels.reduce((k, _, i) => (cells.some((m) => m[i] !== 0) ? i + 1 : k), 0);
  const idx = Array.from({ length: reported }, (_, i) => i);
  const monthCol = (rows: number[][], i: number) => r6(sum(rows.map((m) => m[i])));

  const all = sheet.rows.map((r, k) => {
    const m = monthLabels.map((_, i) => (i < reported ? cells[k][i] : null));
    return { sl: r.sl == null ? "" : String(r.sl), name: r.n, m, total: r6(sum(idx.map((i) => cells[k][i]))), spend: cells[k].some((x) => x !== 0) };
  });
  const fytd = r6(sum(all.map((r) => r.total)));
  const monthTotals = idx.map((i) => monthCol(cells, i));

  const shown = input.rows === "spend" ? all.filter((r) => r.spend) : all;
  const shownCells = shown.map((r) => r.m.map((x) => x ?? 0));
  const totalsM = monthLabels.map((_, i) => (i < reported ? monthCol(shownCells, i) : null));
  const totalsTotal = r6(sum(totalsM.map((x) => x ?? 0)));

  const ranked = all.filter((r) => r.spend).sort((a, b) => b.total - a.total); // stable: equal rows keep sheet order
  const last = reported ? monthTotals[reported - 1] : null;
  const prev = reported > 1 ? monthTotals[reported - 2] : 0;

  return {
    fyLabel: fyName(fyStart),
    monthLabels,
    reported,
    lastLabel: reported ? monthLabels[reported - 1] : null,
    prevLabel: reported > 1 ? monthLabels[reported - 2] : null,
    listed: all.length,
    withSpend: ranked.length,
    cards: {
      fytd: mn(fytd),
      last: last === null ? null : mn(last),
      changePct: last !== null && prev ? roundAway(((last - prev) / prev) * 100) : null,
      top: ranked.length ? { name: ranked[0].name, total: mn(ranked[0].total), share: share(ranked[0].total, fytd, 0) } : null,
    },
    rows: shown.map(({ sl, name, m, total }) => ({ sl, name, m, total, pct: share(total, fytd, 1), mn: mn(total) })),
    totals: { m: totalsM, total: totalsTotal, mn: mn(totalsTotal) },
    contribution: totalsM.map((x) => (x === null ? null : share(x, totalsTotal, 0))),
    maxCell: Math.max(0, ...shownCells.flat()),
    chart: idx.map((i) => ({ label: monthLabels[i], value: mn(monthTotals[i]) })),
    share: ranked.map((r) => ({ name: r.name, value: mn(r.total), pct: share(r.total, fytd, 1) })),
    footnote: sheet.notes.map((n) => ({
      name: String(n[0] ?? ""),
      sum: typeof n[1] === "number" ? n[1] : 0,
      sheetTotal: typeof n[2] === "number" ? n[2] : null,
    })),
    empty: all.length === 0,
  };
}

// ---- Page text: the copy and geometry the components print, kept here so it is tested once. ----

export const ZERO = "–"; // the single-character marker for a 0 in a reported month, as in his file and Manual Entry
/** A BDT Mn figure with no unit; the unit is in the card's sub line. Same rounding as formatMn. */
export const mnNum = (n: number) => formatMn(n).replace(/ BDT Mn$/, "");

/** The publish day in Dhaka: "11 Nov 2026". */
export const updatedDay = (d: Date): string => dayLabel(d);

/** "TV spend by channel · FY 2026-27 · BDT · updated 11 Nov 2026". */
export function channelSubline(key: ChannelKey, fyLabel: string, createdAt: Date): string {
  return `${CHANNEL_PAGES[key].sub} · FY ${fyLabel} · BDT · updated ${updatedDay(createdAt)}`;
}

/** The FY card's note: "Jul'26 to Oct'26 · FY 2026-27", one month alone, or "No spend yet". */
export function spanNote(v: ChannelView): string {
  if (!v.lastLabel) return "No spend yet";
  const span = v.reported > 1 ? `${v.monthLabels[0]} to ${v.lastLabel}` : v.lastLabel;
  return `${span} · FY ${v.fyLabel}`;
}

/** The last month card's note: "▲ 12% vs Sep'26", "▼ 8% vs Sep'26", or "" with nothing to compare. */
export function changeNote(v: ChannelView): string {
  const p = v.cards.changePct;
  if (p === null || !v.prevLabel) return "";
  return `${p > 0 ? "▲ " : p < 0 ? "▼ " : ""}${Math.abs(p)}% vs ${v.prevLabel}`;
}

/** The top row card's note: "4.12 BDT Mn · 18% of total". */
export function topNote(top: NonNullable<ChannelView["cards"]["top"]>): string {
  return `${formatMn(top.total)} · ${top.share}% of total`;
}

/** A month cell: blank when not reported, the dash for exactly 0, else whole BDT. */
export function cellText(x: number | null): string {
  return x === null ? "" : x === 0 ? ZERO : formatBdt(x);
}

/** A share to 1 decimal: "18.0%". */
export const pctText = (p: number): string => `${p.toFixed(1)}%`;

/** A chart column for screen readers: "Oct'26: 1.60 BDT Mn". */
export const columnText = (c: ChannelView["chart"][number]): string => `${c.label}: ${formatMn(c.value)}`;

/** A share bar for screen readers: "Somoy TV: 3.00 BDT Mn, 82.2% of total". */
export const shareText = (s: ChannelView["share"][number]): string => `${s.name}: ${formatMn(s.value)}, ${pctText(s.pct)} of total`;

/** Bar lengths as a % of the biggest value (0 when nothing is above 0). */
export function barScale(values: number[]): number[] {
  const max = Math.max(0, ...values);
  return values.map((x) => (max && x > 0 ? r6((x / max) * 100) : 0));
}

/** Accent strength (percent, 1 decimal) of a month cell: 8% plus up to 55% by its share of the biggest cell; null for blank, 0 or no max. */
export function tintPct(v: number | null, maxCell: number): number | null {
  if (!maxCell || v === null || v <= 0) return null;
  return Math.round((0.08 + (0.55 * v) / maxCell) * 1000) / 10;
}

/** The table footnote, only when his sheet has notes. */
export function footnoteText(v: ChannelView): string | null {
  if (!v.footnote.length) return null;
  const names = v.footnote.map((f) => `${f.name} (${formatBdt(f.sum)})`).join(", ");
  return `Totals here add up every month. In the sheet, the Total column is blank or different for ${names}.`;
}

