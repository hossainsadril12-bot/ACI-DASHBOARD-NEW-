import type { AtlCategory, AtlRow } from "@/lib/ingest/readers/atl";
import { monthLabel } from "@/lib/ingest/cells";
import { isMonth } from "@/lib/month";
import { normName } from "@/lib/names-normal";
import { r6, sum, tidy } from "@/lib/pages/numbers";

// 2.1 ATL Media Performance: his TV category files as the page's numbers. Pure; the page only renders this.
// Values stay as stored (sp whole BDT, sov/soe fractions); rounding happens at display.

export type AtlSource = { slug: string; data: AtlCategory; fileName: string | null };
export type AtlParams = { month: string | null; cat: string | null; cmonth: string | null; focus: string | null };

const SLUG_RE = /^[a-z0-9-]{1,60}$/;
const MAX_FOCUS = 120;

/** The address parameters, allowlisted by shape: strings only; anything else is null (the view then uses its default). */
export function parseAtlParams(sp: Record<string, string | string[] | undefined>): AtlParams {
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const month = (k: string) => (isMonth(str(k)) ? str(k) : null);
  const focus = tidy(str("focus"));
  return {
    month: month("month"),
    cat: SLUG_RE.test(str("cat")) ? str("cat") : null,
    cmonth: month("cmonth"),
    focus: focus && focus.length <= MAX_FOCUS ? focus : null,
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
    ranking: { name: string; sov: number; grp: number; sp: number; tone: "focus" | "aci" | "other" }[];
  } | null;
};
export type AtlInput = {
  sources: AtlSource[];
  catalog: { atl: { slug: string; name: string; businessSlug: string; ownBrands: string[]; hidden: boolean }[];
             businesses: { slug: string; name: string }[];
             brandOf: (name: string) => { name: string } | null };
  business: { slug: string; name: string } | null;
  params: AtlParams;
};

const SERIES_MONTHS = 16;
const TONES = ["c1", "c2", "c3"] as const;

/** A category as shown: catalog identity, our brands as a normName set, months ascending. */
type Cat = { slug: string; name: string; businessSlug: string; business: string; own: Set<string>; data: AtlCategory; fileNo: number | null; months: string[] };

const onAir = (r: AtlRow) => r.grp > 0 || r.sp > 0;
const rowsOf = (c: Cat, m: string) => (c.data.months[m] ?? []).filter(onAir);
/** "Oct'26"; "" when there is no month (a file with nothing on air). */
const label = (m: string) => (m ? monthLabel(m) : "");
const opt = (m: string): MonthOpt => ({ key: m, label: label(m) });

/** Several rows of one brand (our variants) as one line: sums, largest reach, GRP-weighted ACD, CPRP = spend ÷ NGRP
 *  (his own CPRP cells are spend ÷ NGRP). A single row keeps his cells. */
function combine(name: string, rows: AtlRow[]): OwnLine {
  if (rows.length === 1) { const r = rows[0]; return { name, grp: r.grp, ngrp: r.ngrp, acd: r.acd, sp: r.sp, sov: r.sov, soe: r.soe, reach: r.reach, spots: r.spots, cprp: r.cprp }; }
  const grp = r6(sum(rows.map((r) => r.grp)));
  const ngrp = r6(sum(rows.map((r) => r.ngrp)));
  const sp = r6(sum(rows.map((r) => r.sp)));
  return {
    name: `${name} (all variants)`,
    grp, ngrp, sp,
    sov: r6(sum(rows.map((r) => r.sov))),
    soe: r6(sum(rows.map((r) => r.soe))),
    spots: r6(sum(rows.map((r) => r.spots))),
    reach: Math.max(...rows.map((r) => r.reach)),
    acd: grp ? r6(sum(rows.map((r) => r.acd * r.grp)) / grp) : 0,
    cprp: ngrp ? sp / ngrp : 0,
  };
}

/** The focus rows' SOV position among the month's rows on air: the focus rows count as one, ties go to the higher sheet row. */
function rankOf(rows: AtlRow[], isFocus: (r: AtlRow) => boolean, sov: number): number {
  const at = rows.findIndex(isFocus);
  return 1 + rows.filter((r, i) => !isFocus(r) && (r.sov > sov || (r.sov === sov && i < at))).length;
}

/** The highest-SOV row, the first in sheet order on a tie. */
function leaderOf(rows: AtlRow[]): AtlRow | null {
  return rows.reduce<AtlRow | null>((best, r) => (!best || r.sov > best.sov ? r : best), null);
}

export function atlView(input: AtlInput): AtlView {
  const { sources, catalog, business, params } = input;
  const bizIndex = new Map(catalog.businesses.map((b, i) => [b.slug, i]));
  const bizName = (slug: string) => catalog.businesses.find((b) => b.slug === slug)?.name ?? slug;
  const entries = new Map(catalog.atl.filter((a) => !a.hidden).map((a) => [a.slug, a]));

  // Categories with a visible catalog entry, then the Business filter.
  const listed: Cat[] = sources.flatMap((s) => {
    const e = entries.get(s.slug);
    if (!e) return [];
    const own = e.ownBrands.length ? e.ownBrands : s.data.own;
    const n = s.fileName?.match(/^\s*(\d+)/);
    return [{
      slug: e.slug, name: e.name, businessSlug: e.businessSlug, business: bizName(e.businessSlug),
      own: new Set(own.map(normName)), data: s.data, fileNo: n ? Number(n[1]) : null,
      months: Object.keys(s.data.months).filter((m) => s.data.months[m].some(onAir)).sort(),
    }];
  });
  const bi = (c: Cat) => bizIndex.get(c.businessSlug) ?? Number.MAX_SAFE_INTEGER;
  listed.sort((a, b) => bi(a) - bi(b)
    || (a.fileNo === null ? 1 : 0) - (b.fileNo === null ? 1 : 0)
    || (a.fileNo ?? 0) - (b.fileNo ?? 0)
    || a.name.localeCompare(b.name, "en"));
  const cats = business ? listed.filter((c) => c.businessSlug === business.slug) : listed;

  const emptyOverview = { month: "", monthLabel: "", months: [], rows: [] };
  if (!listed.length) return { empty: "no-data", categoryCount: 0, overview: emptyOverview, detail: null };
  if (!cats.length) return { empty: "no-business", categoryCount: 0, overview: emptyOverview, detail: null };

  const isOwn = (c: Cat) => (r: AtlRow) => c.own.has(normName(r.b));
  const isAci = (c: Cat, b: string) => !c.own.has(normName(b)) && catalog.brandOf(b) !== null;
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
    // Our variants compete as one line, so the leader agrees with rank #1; otherwise the top other brand leads.
    const other = leaderOf(rs.filter((r) => !isOwn(c)(r)));
    const leader = own && rank === 1
      ? { name: mine.length === 1 ? mine[0].b : own.name, sov: own.sov, ours: true }
      : { name: other!.b, sov: other!.sov, ours: false };
    return {
      ...base,
      state: own ? ("on-air" as const) : ("not-on-air" as const),
      own,
      rank,
      onAir: rs.length,
      leader,
      categorySp: r6(sum(rs.map((r) => r.sp))),
    };
  });

  // ---- Detail ----
  const c = detailCat;
  const cmonth = params.cmonth && c.months.includes(params.cmonth) ? params.cmonth : c.months[c.months.length - 1] ?? "";
  const seen = new Set(c.months.flatMap((m) => rowsOf(c, m).map((r) => normName(r.b))));
  const brands = c.data.brands.filter((b) => seen.has(normName(b)));
  const focusBrand = params.focus ? brands.find((b) => normName(b) === normName(params.focus!)) ?? null : null;
  const isFocus = focusBrand ? (r: AtlRow) => normName(r.b) === normName(focusBrand) : isOwn(c);
  const focusName = focusBrand ?? c.name;
  const focusLine = (m: string) => { const f = rowsOf(c, m).filter(isFocus); return f.length ? combine(focusName, f) : null; };

  const rs = rowsOf(c, cmonth);
  const categorySp = r6(sum(rs.map((r) => r.sp)));
  const f = focusLine(cmonth);
  const cards = f ? { grp: f.grp, ngrp: f.ngrp, acd: f.acd, sp: f.sp, categorySp, sov: f.sov, rank: rankOf(rs, isFocus, f.sov), onAir: rs.length, soe: f.soe, reach: f.reach, spots: f.spots, cprp: f.cprp } : null;

  const span = c.months.slice(-SERIES_MONTHS);
  const sovOf = (m: string, pick: (r: AtlRow) => boolean) => r6(sum(rowsOf(c, m).filter(pick).map((r) => r.sov)));
  const totalSp = (b: string) => sum(c.months.map((m) => sum(rowsOf(c, m).filter((r) => normName(r.b) === normName(b)).map((r) => r.sp))));
  const competitors = brands
    .filter((b) => !c.own.has(normName(b)) && normName(b) !== normName(focusBrand ?? ""))
    .map((b) => ({ b, sp: totalSp(b) }))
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
  const set = [...rs].sort((a, b) => b.grp - a.grp).map((r) => ({ name: r.b, tag: tag(r.b), grp: r.grp, acd: r.acd, sp: r.sp, sov: r.sov, soe: r.soe, reach: r.reach, spots: r.spots, cprp: r.cprp }));
  const tone = (r: AtlRow) => (isFocus(r) ? ("focus" as const) : isOwn(c)(r) || isAci(c, r.b) ? ("aci" as const) : ("other" as const));

  return {
    empty: null,
    categoryCount: cats.length,
    overview: { month, monthLabel: label(month), months: allMonths.map(opt), rows },
    detail: {
      slug: c.slug, title: c.name, sub, categories,
      month: cmonth, monthLabel: label(cmonth), months: [...c.months].reverse().map(opt),
      focus: { key: focusBrand ?? "", label: focusName, ours: !focusBrand || c.own.has(normName(focusBrand)) },
      focusOptions: [{ key: "", label: `${c.name} (ours)` }, ...brands.map((b) => ({ key: b, label: b }))],
      cards,
      notOnAir: cards ? null : { competitors: rs.filter((r) => !isFocus(r)).length, categorySp },
      grpSeries: span.map((m) => ({ label: monthLabel(m), grp: focusLine(m)?.grp ?? 0 })),
      grpCut: c.months.length > SERIES_MONTHS,
      sovLines: [
        { name: focusName, tone: "focus" as const, points: span.map((m) => ({ label: monthLabel(m), sov: sovOf(m, isFocus) })) },
        ...competitors.map((x, i) => ({ name: x.b, tone: TONES[i], points: span.map((m) => ({ label: monthLabel(m), sov: sovOf(m, (r) => normName(r.b) === normName(x.b)) })) })),
      ],
      set,
      setTotal: { grp: r6(sum(rs.map((r) => r.grp))), sp: categorySp, spots: r6(sum(rs.map((r) => r.spots))) },
      ranking: [...rs].sort((a, b) => b.sov - a.sov).map((r) => ({ name: r.b, sov: r.sov, grp: r.grp, sp: r.sp, tone: tone(r) })),
    },
  };
}
