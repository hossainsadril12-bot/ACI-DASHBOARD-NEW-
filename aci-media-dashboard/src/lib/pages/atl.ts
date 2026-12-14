import { brandInScope, hasBrandLimit, inScope, type BusinessScope } from "@/lib/business-scope";
import type { AtlCategory, AtlRow } from "@/lib/ingest/readers/atl";
import { monthLabel } from "@/lib/ingest/cells";
import { isMonth } from "@/lib/month";
import { normName } from "@/lib/names-normal";
import { applyCompetitors, mergeRows, type CompetitorRule } from "@/lib/pages/atl-competitors";
import { formatMn } from "@/lib/pages/fy-spend";
import { r6, sum, tidy } from "@/lib/pages/numbers";

// 2.1 ATL Media Performance: his TV category files as the page's numbers. Pure; the page only renders this.
// Values stay as stored (sp whole BDT, sov/soe fractions); rounding happens at display.

export type AtlSource = { slug: string; data: AtlCategory; fileName: string | null };
/** `from` is the category the detail form was on when sent: a different `cat` means the category changed, so the
 *  detail month and focus go back to their defaults (spec: changing the category resets them). */
export type AtlParams = { month: string | null; cat: string | null; cmonth: string | null; focus: string | null; from: string | null };

const SLUG_RE = /^[a-z0-9-]{1,60}$/;
const MAX_FOCUS = 120;

/** The address parameters, allowlisted by shape: strings only; anything else is null (the view then uses its default). */
export function parseAtlParams(sp: Record<string, string | string[] | undefined>): AtlParams {
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const month = (k: string) => (isMonth(str(k)) ? str(k) : null);
  const focus = tidy(str("focus"));
  const slug = (k: string) => (SLUG_RE.test(str(k)) ? str(k) : null);
  return {
    month: month("month"),
    cat: slug("cat"),
    cmonth: month("cmonth"),
    focus: focus && focus.length <= MAX_FOCUS ? focus : null,
    from: slug("from"),
  };
}

export type OwnLine = { name: string; grp: number; ngrp: number; acd: number; sp: number; sov: number; soe: number; reach: number; spots: number; cprp: number };
type MonthOpt = { key: string; label: string };
export type AtlView = {
  empty: "no-data" | "no-business" | null;
  categoryCount: number;
  overview: {
    month: string; monthLabel: string; months: MonthOpt[]; // newest first
    rows: { slug: string; name: string; business: string; state: "on-air" | "not-on-air" | "no-data";
            latestLabel: string | null; own: OwnLine | null; rank: number | null; onAir: number;
            leader: { name: string; sov: number; ours: boolean } | null; categorySp: number; selected: boolean }[];
  };
  detail: {
    slug: string; title: string; sub: string;
    categories: { business: string; items: { slug: string; name: string }[] }[];
    month: string; monthLabel: string; months: MonthOpt[]; // newest first
    focus: { key: string; label: string; ours: boolean }; focusOptions: MonthOpt[]; // first option key "" = ours
    cards: { grp: number; ngrp: number; acd: number; sp: number; categorySp: number; sov: number; rank: number; onAir: number;
             soe: number; reach: number; spots: number; cprp: number } | null; // null = focus not on air
    notOnAir: { competitors: number; categorySp: number } | null;
    grpSeries: { label: string; grp: number }[]; // last 16 months
    grpCut: boolean;                             // more than 16 months exist
    sovLines: { name: string; tone: "focus" | "c1" | "c2" | "c3"; points: { label: string; sov: number }[] }[];
    set: { name: string; tag: "ours" | "aci" | null; grp: number; acd: number; sp: number; sov: number; soe: number; reach: number; spots: number; cprp: number }[];
    setTotal: { grp: number; sp: number; spots: number };
    /** rank: the real SOV rank, hidden competitors counted and our variants as one entry (ours matches the overview, and
     *  the cards when our brand is the focus). Sorted by rank, then each row's own SOV, so the ranks read in order. */
    ranking: { name: string; sov: number; grp: number; sp: number; tone: "focus" | "aci" | "other"; rank: number }[];
    /** A hidden competitor is on air this month (so the lists leave a brand out). */
    hiddenOnAir: boolean;
  } | null;
};
export type AtlInput = {
  sources: AtlSource[];
  catalog: { atl: { slug: string; name: string; businessSlug: string; ownBrands: string[]; hidden: boolean }[];
             businesses: { slug: string; name: string }[];
             brandOf: (name: string) => { id?: number; name: string } | null;
             /** Each TV category's competitors: rename, hide and skip rules applied to its numbers. None = as filed. */
             competitors?: CompetitorRule[] };
  business: BusinessScope;
  params: AtlParams;
};

const SERIES_MONTHS = 16;
const TONES = ["c1", "c2", "c3"] as const;

/** A category as shown: catalog identity, our brands as a normName set, its competitor rules applied to the data,
 *  hidden competitors as a normName set (off every brand list, still in totals, SOV and rank), months ascending.
 *  `hasMine`: false only when the person has a brand list for its business and none of its own brands is on it (the
 *  category is then hidden). */
type Cat = { slug: string; name: string; businessSlug: string; business: string; own: Set<string>; hasMine: boolean; hidden: Set<string>; data: AtlCategory; fileNo: number | null; months: string[] };

const onAir = (r: AtlRow) => r.grp > 0 || r.sp > 0;
const rowsOf = (c: Cat, m: string) => (c.data.months[m] ?? []).filter(onAir);
/** "Oct'26"; "" when there is no month (a file with nothing on air). */
const label = (m: string) => (m ? monthLabel(m) : "");
const opt = (m: string): MonthOpt => ({ key: m, label: label(m) });

/** One row's CPRP: his cell; where it is blank but spend and NGRP are both on air, spend ÷ NGRP (his own definition),
 *  so a card or set row does not show "–" one month and a value the next. */
const cprpOf = (r: AtlRow) => (r.cprp > 0 ? r.cprp : r.sp > 0 && r.ngrp > 0 ? r.sp / r.ngrp : 0);

/** Several rows of one brand (our variants) as one line: sums, largest reach, GRP-weighted ACD, CPRP = spend ÷ NGRP
 *  (his own CPRP cells are spend ÷ NGRP). A single row keeps his cells, CPRP as `cprpOf`. */
function combine(name: string, rows: AtlRow[]): OwnLine {
  if (rows.length === 1) {
    const r = rows[0];
    return { name, grp: r.grp, ngrp: r.ngrp, acd: r.acd, sp: r.sp, sov: r.sov, soe: r.soe, reach: r.reach, spots: r.spots, cprp: cprpOf(r) };
  }
  const { b, ...merged } = mergeRows(`${name} (all variants)`, rows);
  return { name: b, ...merged };
}

/** The other rows ahead of the focus in SOV order: higher SOV, or tied and higher in the sheet (the focus rows count
 *  as one, at the first one's place). */
function aheadOf(rows: AtlRow[], isFocus: (r: AtlRow) => boolean, sov: number): AtlRow[] {
  const at = rows.findIndex(isFocus);
  return rows.filter((r, i) => !isFocus(r) && (r.sov > sov || (r.sov === sov && i < at)));
}

/** The focus rows' SOV position among the month's rows on air: one more than the rows ahead of it. */
const rankOf = (rows: AtlRow[], isFocus: (r: AtlRow) => boolean, sov: number) => 1 + aheadOf(rows, isFocus, sov).length;

/** The N of "rank n of N": the month's rows on air with the focus rows (our variants) counted as one entry, as rank does. */
const entriesOf = (rows: AtlRow[], isFocus: (r: AtlRow) => boolean) => rows.filter((r) => !isFocus(r)).length + (rows.some(isFocus) ? 1 : 0);

/** The highest-SOV row, the first in sheet order on a tie. */
function leaderOf(rows: AtlRow[]): AtlRow | null {
  return rows.reduce<AtlRow | null>((best, r) => (!best || r.sov > best.sov ? r : best), null);
}

export function atlView(input: AtlInput): AtlView {
  const { sources, catalog, business, params } = input;
  const bizIndex = new Map(catalog.businesses.map((b, i) => [b.slug, i]));
  const bizName = (slug: string) => catalog.businesses.find((b) => b.slug === slug)?.name ?? slug;
  const entries = new Map(catalog.atl.filter((a) => !a.hidden).map((a) => [a.slug, a]));
  const rulesFor = (slug: string) => (catalog.competitors ?? []).filter((x) => x.atlSlug === slug);

  // Categories with a visible catalog entry, then the Business filter.
  const listed: Cat[] = sources.flatMap((s) => {
    const e = entries.get(s.slug);
    if (!e) return [];
    const ownNames = e.ownBrands.length ? e.ownBrands : s.data.own;
    // Competitor rules never touch any ACI own brand of the category, whoever is looking.
    const { data, hidden } = applyCompetitors(s.data, new Set(ownNames.map(normName)), rulesFor(e.slug));
    // Decision 2: for a person limited to some brands of this business, only their brands are "ours".
    const limited = hasBrandLimit(business, e.businessSlug);
    const mine = limited ? ownNames.filter((b) => brandInScope(business, e.businessSlug, catalog.brandOf(b)?.id)) : ownNames;
    const n = s.fileName?.match(/^\s*(\d+)/);
    return [{
      slug: e.slug, name: e.name, businessSlug: e.businessSlug, business: bizName(e.businessSlug),
      own: new Set(mine.map(normName)), hasMine: !limited || mine.length > 0, hidden, data, fileNo: n ? Number(n[1]) : null,
      months: Object.keys(data.months).filter((m) => data.months[m].some(onAir)).sort(),
    }];
  });
  const bi = (c: Cat) => bizIndex.get(c.businessSlug) ?? Number.MAX_SAFE_INTEGER;
  listed.sort((a, b) => bi(a) - bi(b)
    || (a.fileNo === null ? 1 : 0) - (b.fileNo === null ? 1 : 0)
    || (a.fileNo ?? 0) - (b.fileNo ?? 0)
    || a.name.localeCompare(b.name, "en"));
  const cats = listed.filter((c) => inScope(business, c.businessSlug) && c.hasMine);

  const emptyOverview = { month: "", monthLabel: "", months: [], rows: [] };
  if (!listed.length) return { empty: "no-data", categoryCount: 0, overview: emptyOverview, detail: null };
  if (!cats.length) return { empty: "no-business", categoryCount: 0, overview: emptyOverview, detail: null };

  const isOwn = (c: Cat) => (r: AtlRow) => c.own.has(normName(r.b));
  /** On the brand lists: every brand but a hidden competitor (whose numbers still count in totals, SOV and rank). */
  const isListed = (c: Cat) => (b: string) => !c.hidden.has(normName(b));
  const isAci = (c: Cat, b: string) => !c.own.has(normName(b)) && catalog.brandOf(b) !== null;
  /** A brand as shown: its official catalog name, else as written in the file. The file's name stays the key. */
  const nameOf = (b: string) => catalog.brandOf(b)?.name ?? b;
  const detailCat = cats.find((c) => c.slug === params.cat) ?? cats[0];

  // ---- Overview ----
  const allMonths = [...new Set(cats.flatMap((c) => c.months))].sort().reverse();
  const month = params.month && allMonths.includes(params.month) ? params.month : allMonths[0] ?? "";
  const rows = cats.map((c) => {
    const rs = rowsOf(c, month);
    const latest = c.months[c.months.length - 1];
    const base = { slug: c.slug, name: c.name, business: c.business, latestLabel: latest ? monthLabel(latest) : null, selected: c === detailCat };
    if (!rs.length) return { ...base, state: "no-data" as const, own: null, rank: null, onAir: 0, leader: null, categorySp: 0 };
    const mine = rs.filter(isOwn(c));
    const own = mine.length ? combine(c.name, mine) : null;
    const rank = own ? rankOf(rs, isOwn(c), own.sov) : null;
    // At rank #1 our line leads (our variants count as one, as in rank). Below #1 the leader is the top listed
    // competitor ahead of us in rank order, none when only hidden ones are ahead, so it never ranks below us.
    // Not on air: the top listed competitor.
    const other = leaderOf((own ? aheadOf(rs, isOwn(c), own.sov) : rs).filter((r) => !isOwn(c)(r) && isListed(c)(r.b)));
    const leader = own && rank === 1
      ? { name: mine.length === 1 ? nameOf(mine[0].b) : own.name, sov: own.sov, ours: true }
      : other ? { name: nameOf(other.b), sov: other.sov, ours: false } : null;
    return {
      ...base,
      state: own ? ("on-air" as const) : ("not-on-air" as const),
      own,
      rank,
      onAir: entriesOf(rs, isOwn(c)),
      leader,
      categorySp: r6(sum(rs.map((r) => r.sp))),
    };
  });

  // ---- Detail ----
  const c = detailCat;
  const switched = params.from !== null && params.from !== c.slug;
  const askedMonth = switched ? null : params.cmonth;
  const askedFocus = switched ? null : params.focus;
  const cmonth = askedMonth && c.months.includes(askedMonth) ? askedMonth : c.months[c.months.length - 1] ?? "";
  const seen = new Set(c.months.flatMap((m) => rowsOf(c, m).map((r) => normName(r.b))));
  // The listed brands seen on air: the focus choices and competitor lines (a hidden focus falls back to ours).
  const brands = c.data.brands.filter((b) => seen.has(normName(b)) && isListed(c)(b));
  const focusBrand = askedFocus ? brands.find((b) => normName(b) === normName(askedFocus)) ?? null : null;
  const isFocus = focusBrand ? (r: AtlRow) => normName(r.b) === normName(focusBrand) : isOwn(c);
  const focusName = focusBrand ? nameOf(focusBrand) : c.name;
  const focusLine = (m: string) => { const f = rowsOf(c, m).filter(isFocus); return f.length ? combine(focusName, f) : null; };

  const rs = rowsOf(c, cmonth);
  const categorySp = r6(sum(rs.map((r) => r.sp)));
  const f = focusLine(cmonth);
  const cards = f ? { grp: f.grp, ngrp: f.ngrp, acd: f.acd, sp: f.sp, categorySp, sov: f.sov, rank: rankOf(rs, isFocus, f.sov), onAir: entriesOf(rs, isFocus), soe: f.soe, reach: f.reach, spots: f.spots, cprp: f.cprp } : null;

  const span = c.months.slice(-SERIES_MONTHS);
  const sovOf = (m: string, pick: (r: AtlRow) => boolean) => r6(sum(rowsOf(c, m).filter(pick).map((r) => r.sov)));
  // Competitors are ranked by spend over the shown months only, among brands on air in them, so no line is a flat 0
  // drawn from spend before the window.
  const shown = span.flatMap((m) => rowsOf(c, m));
  const shownSp = (b: string) => sum(shown.filter((r) => normName(r.b) === normName(b)).map((r) => r.sp));
  const inWindow = new Set(shown.map((r) => normName(r.b)));
  const competitors = brands
    .filter((b) => inWindow.has(normName(b)) && !c.own.has(normName(b)) && normName(b) !== normName(focusBrand ?? ""))
    .map((b) => ({ b, sp: shownSp(b) }))
    .sort((x, y) => y.sp - x.sp)
    .slice(0, TONES.length);

  const first = c.months[0], last = c.months[c.months.length - 1];
  const sub = [
    c.data.category ? `Category: ${c.data.category}` : "",
    c.data.tg ? `TG ${c.data.tg}` : "",
    c.data.pop > 0 ? `population ${(c.data.pop / 1e6).toLocaleString("en-US", { maximumFractionDigits: 1 })} Mn` : "",
    !first ? "" : first === last ? monthLabel(first) : `${monthLabel(first)} to ${monthLabel(last)}`,
  ].filter(Boolean).join(" · ");

  const categories: NonNullable<AtlView["detail"]>["categories"] = [];
  for (const x of cats) {
    const g = categories[categories.length - 1];
    const item = { slug: x.slug, name: x.name };
    if (g && g.business === x.business) g.items.push(item); else categories.push({ business: x.business, items: [item] });
  }

  const tag = (b: string) => (c.own.has(normName(b)) ? ("ours" as const) : isAci(c, b) ? ("aci" as const) : null);
  const listedRows = rs.filter((r) => isListed(c)(r.b));
  const set = [...listedRows].sort((a, b) => b.grp - a.grp).map((r) => ({ name: nameOf(r.b), tag: tag(r.b), grp: r.grp, acd: r.acd, sp: r.sp, sov: r.sov, soe: r.soe, reach: r.reach, spots: r.spots, cprp: cprpOf(r) }));
  const tone = (r: AtlRow) => (isFocus(r) ? ("focus" as const) : isOwn(c)(r) || isAci(c, r.b) ? ("aci" as const) : ("other" as const));
  // Each ranking row's real SOV rank: the month's rows on air (hidden ones included) with our variants as one entry,
  // their SOV summed, at the first one's place; then rankOf. Ours matches the overview, and the cards when our brand is
  // the focus.
  const mineNow = rs.filter(isOwn(c));
  const ownEntry = mineNow.length ? { ...mineNow[0], sov: combine(c.name, mineNow).sov } : null;
  const entryRows = rs.flatMap((r) => (!isOwn(c)(r) ? [r] : r === mineNow[0] && ownEntry ? [ownEntry] : []));
  const rankIn = (r: AtlRow) => {
    const e = isOwn(c)(r) ? ownEntry! : r;
    return rankOf(entryRows, (x) => x === e, e.sov);
  };

  return {
    empty: null,
    categoryCount: cats.length,
    overview: { month, monthLabel: label(month), months: allMonths.map(opt), rows },
    detail: {
      slug: c.slug, title: c.name, sub, categories,
      month: cmonth, monthLabel: label(cmonth), months: [...c.months].reverse().map(opt),
      focus: { key: focusBrand ?? "", label: focusName, ours: !focusBrand || c.own.has(normName(focusBrand)) },
      focusOptions: [{ key: "", label: `${c.name} (ours)` }, ...brands.map((b) => ({ key: b, label: nameOf(b) }))],
      cards,
      notOnAir: cards ? null : { competitors: rs.filter((r) => !isFocus(r)).length, categorySp },
      grpSeries: span.map((m) => ({ label: monthLabel(m), grp: focusLine(m)?.grp ?? 0 })),
      grpCut: c.months.length > SERIES_MONTHS,
      sovLines: [
        { name: focusName, tone: "focus" as const, points: span.map((m) => ({ label: monthLabel(m), sov: sovOf(m, isFocus) })) },
        ...competitors.map((x, i) => ({ name: nameOf(x.b), tone: TONES[i], points: span.map((m) => ({ label: monthLabel(m), sov: sovOf(m, (r) => normName(r.b) === normName(x.b)) })) })),
      ],
      set,
      setTotal: { grp: r6(sum(rs.map((r) => r.grp))), sp: categorySp, spots: r6(sum(rs.map((r) => r.spots))) },
      ranking: listedRows.map((r) => ({ name: nameOf(r.b), sov: r.sov, grp: r.grp, sp: r.sp, tone: tone(r), rank: rankIn(r) }))
        .sort((a, b) => a.rank - b.rank || b.sov - a.sov),
      hiddenOnAir: rs.some((r) => !isListed(c)(r.b)),
    },
  };
}

// ---- Display text: the one place values are rounded ----------------------------------------------------------------

type Detail = NonNullable<AtlView["detail"]>;
export type SovLine = Detail["sovLines"][number];

/** The single-character marker for an empty or zero cell. */
export const ZERO = "–";
// r6 first, so a stored 0.2345 (234.49999… after × 1000) rounds half up as written, to 23.5%.
const half = (n: number) => Math.round(r6(n));
const whole = (n: number) => half(n).toLocaleString("en-US");
const plural = (n: number, one: string, many = `${one}s`) => `${whole(n)} ${half(n) === 1 ? one : many}`;
/** GRP, NGRP and spots: whole numbers. */
export const grpText = whole;
/** CPRP: whole BDT. */
export const bdtText = whole;
/** Spend stored in whole BDT, shown as BDT Mn with 2 decimals, without the unit (the column or sub line names it). */
export const mnNum = (bdt: number) => formatMn(bdt / 1e6).replace(/ BDT Mn$/, "");
/** SOV and SOE (stored as fractions): a percent with 1 decimal. */
export const pctText = (f: number) => `${(half(f * 1000) / 10).toFixed(1)}%`;
/** Reach and the leader's SOV: a whole percent. */
export const wholePct = (f: number) => `${half(f * 100)}%`;
/** Average commercial duration: 1 decimal, without the unit (the set table's column names it). */
export const acdNum = (n: number) => (half(n * 10) / 10).toFixed(1);
/** Average commercial duration: 1 decimal, seconds. */
export const acdText = (n: number) => `${acdNum(n)} s`;

export function atlSubtitle(count: number): string {
  return `TV competitive monitoring across ${plural(count, "category", "categories")} · GRP, spend, share of voice (SOV) and share of spend (SOE)`;
}

/** The /atl address: the allowlisted pairs in a fixed order, empty ones left out, values encoded. */
export function atlHref(p: { month?: string; cat?: string; cmonth?: string; focus?: string }, hash?: string): string {
  const pairs = (["month", "cat", "cmonth", "focus"] as const).filter((k) => p[k]).map((k) => `${k}=${encodeURIComponent(p[k]!)}`);
  return `/atl${pairs.length ? `?${pairs.join("&")}` : ""}${hash ? `#${hash}` : ""}`;
}

/** The merged overview cell of a category with no rows that month. */
export function noDataText(month: string, latest: string | null): string {
  if (!month) return "No TV monitoring yet";
  return `No TV monitoring for ${month}${latest ? ` · latest ${latest}` : ""}`;
}

export function cardNotes(c: NonNullable<Detail["cards"]>) {
  return {
    grp: `NGRP ${grpText(c.ngrp)} · ACD ${acdText(c.acd)}`,
    spend: `category ${formatMn(c.categorySp / 1e6)}`,
    sov: `rank ${c.rank} of ${plural(c.onAir, "brand")} on air`,
    soe: "of category TV spend",
    reach: plural(c.spots, "spot"),
    cprp: "BDT per rating point",
  };
}

export function notOnAirText(d: Pick<Detail, "monthLabel" | "notOnAir">): string {
  const n = d.notOnAir ?? { competitors: 0, categorySp: 0 };
  return `No TV activity in ${d.monthLabel || "this file"} · ${plural(n.competitors, "competitor brand")} on air, ${formatMn(n.categorySp / 1e6)} spend`;
}

export function grpChartSub(d: Pick<Detail, "grpCut">): string {
  return `Gross rating points delivered${d.grpCut ? ` · last ${SERIES_MONTHS} months` : ""}`;
}

/** The GRP chart's line when the focus had no GRP in any shown month. */
export function grpEmptyText(d: { focus: { label: string }; grpSeries: { label: string }[] }): string {
  const s = d.grpSeries;
  const span = !s.length ? "" : s.length === 1 ? ` in ${s[0].label}` : ` in ${s[0].label} to ${s[s.length - 1].label}`;
  return `No TV activity · ${d.focus.label} was not on air${span}`;
}

/** One SOV line for screen readers: "Lux: Aug'26 100.0%, Sep'26 40.0%". */
export const sovLineText = (l: SovLine) => `${l.name}: ${l.points.map((p) => `${p.label} ${pctText(p.sov)}`).join(", ")}`;

export const rankingTitle = (r: Detail["ranking"][number]) => `GRP ${grpText(r.grp)} · Spend ${formatMn(r.sp / 1e6)}`;

// ---- SOV line chart geometry ---------------------------------------------------------------------------------------

const PLOT = { baseWidth: 320, perMonth: 48, height: 200, left: 40, right: 12, top: 12, bottom: 28 };
const at1 = (n: number) => Math.round(n * 10) / 10;

/** Inline SVG coordinates for the SOV lines: the y axis tops out at the highest SOV rounded up to 10% (at least 10%).
 *  The drawing is shown at its natural `width` (its text at full size); a long history scrolls inside its card. */
export function sovPlot(lines: SovLine[]) {
  const n = Math.max(0, ...lines.map((l) => l.points.length));
  const width = Math.max(PLOT.baseWidth, n * PLOT.perMonth);
  const plotW = width - PLOT.left - PLOT.right;
  const plotH = PLOT.height - PLOT.top - PLOT.bottom;
  const high = Math.max(0, ...lines.flatMap((l) => l.points.map((p) => p.sov)));
  const top = Math.min(1, Math.max(0.1, Math.ceil(r6(high * 10)) / 10));
  const x = (i: number) => at1(PLOT.left + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1)));
  const y = (sov: number) => at1(PLOT.top + plotH * (1 - sov / top));
  return {
    width, height: PLOT.height, top, left: PLOT.left, right: width - PLOT.right, bottom: PLOT.top + plotH,
    ticks: [0, top / 2, top].map((t) => ({ y: y(t), label: wholePct(t) })),
    labels: (lines[0]?.points ?? []).map((p, i) => ({ x: x(i), label: p.label })),
    lines: lines.map((l) => {
      const dots = l.points.map((p, i) => ({ x: x(i), y: y(p.sov), title: `${l.name} · ${p.label}: ${pctText(p.sov)}` }));
      return { name: l.name, tone: l.tone, dots, points: dots.map((d) => `${d.x},${d.y}`).join(" ") };
    }),
  };
}
