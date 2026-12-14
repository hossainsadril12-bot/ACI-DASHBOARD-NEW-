import type { AtlCategory, AtlRow } from "@/lib/ingest/readers/atl";
import { normName } from "@/lib/names-normal";
import { r6, sum } from "@/lib/pages/numbers";

// A TV category's competitor list applied to its stored numbers when shown. Old uploads are never changed; this runs on
// every read. Pure.

/** The fields of a catalog competitor the rules need (structurally a `CatalogCompetitor`). */
export type CompetitorRule = { atlSlug: string; name: string; hidden: boolean; skippedAt: Date | null; names: string[] };

/** Several rows as one row named b: sums, largest reach, GRP-weighted ACD, CPRP = spend / NGRP (0 without NGRP).
 *  The one merge formula: competitor spellings here, our variants in atl.ts. */
export function mergeRows(b: string, rows: AtlRow[]): AtlRow {
  const total = (k: "grp" | "ngrp" | "sp" | "sov" | "soe" | "spots") => r6(sum(rows.map((r) => r[k])));
  const grp = total("grp"), ngrp = total("ngrp"), sp = total("sp");
  return {
    b, grp, ngrp, sp,
    sov: total("sov"), soe: total("soe"), spots: total("spots"),
    reach: Math.max(...rows.map((r) => r.reach)),
    acd: grp ? r6(sum(rows.map((r) => r.acd * r.grp)) / grp) : 0,
    cprp: ngrp > 0 ? sp / ngrp : 0,
  };
}

/** A TV category's live competitors for its list and count: not skipped, and not one whose shown name is now one of its
 *  own brands (made ours in the Change dialog). An alternate spelling that is ours only turns that spelling's rows ours
 *  (`applyCompetitors`); the competitor's own rows stay on air, so it stays here for the admin to manage. */
export function categoryCompetitors<T extends CompetitorRule>(all: readonly T[], atlSlug: string, ownBrands: readonly string[]): T[] {
  const own = new Set(ownBrands.map(normName));
  return all.filter((c) => c.atlSlug === atlSlug && !c.skippedAt && !own.has(normName(c.name)));
}

/** Drops skipped rows, renames to the shown name, merges same-name rows per month, dedupes data.brands.
 *  own (normName set) is never touched. Returns the new data and the normNames of hidden competitors (shown names). */
export function applyCompetitors(data: AtlCategory, own: Set<string>, rules: CompetitorRule[]): { data: AtlCategory; hidden: Set<string> } {
  const hidden = new Set(rules.filter((r) => r.hidden && !r.skippedAt).map((r) => normName(r.name)).filter((n) => !own.has(n)));
  if (!rules.length) return { data, hidden };
  const bySpelling = new Map<string, CompetitorRule>();
  for (const r of rules) for (const n of new Set([r.name, ...r.names].map(normName))) if (!bySpelling.has(n)) bySpelling.set(n, r);
  /** The name a file row is shown under; null = skipped. Our own brands keep their spelling, and so does a competitor
   *  whose shown name is one of ours (it must never be counted as ours). */
  const shownAs = (b: string): string | null => {
    if (own.has(normName(b))) return b;
    const r = bySpelling.get(normName(b));
    return !r ? b : r.skippedAt ? null : own.has(normName(r.name)) ? b : r.name;
  };

  const months: Record<string, AtlRow[]> = {};
  for (const [m, rows] of Object.entries(data.months)) {
    // Groups keyed by the shown name, in the order each first appears (sheet order decides ties in rank and leader).
    const groups = new Map<string, { b: string; rows: AtlRow[] }>();
    for (const [i, r] of rows.entries()) {
      const b = shownAs(r.b);
      if (b === null) continue;
      const key = own.has(normName(r.b)) ? `\0own${i}` : normName(b); // our rows are never merged

      const g = groups.get(key);
      if (g) g.rows.push(r);
      else groups.set(key, { b, rows: [r] });
    }
    months[m] = [...groups.values()].map((g) => (g.rows.length === 1 ? { ...g.rows[0], b: g.b } : mergeRows(g.b, g.rows)));
  }

  const brands: string[] = [];
  const seen = new Set<string>();
  for (const b of data.brands) {
    const s = shownAs(b);
    if (s === null || seen.has(normName(s))) continue;
    seen.add(normName(s));
    brands.push(s);
  }
  return { data: { ...data, brands, months }, hidden };
}
