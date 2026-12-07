import type { Store } from "@/store/client";
import { listActiveVersions, sourceFileFor } from "@/store/datasets";

export type SourceItem = { dataset: string; fileName: string | null; edited: boolean };
export type DownloadPageId = "home" | "atl" | "digital-performance" | "ooh" | "influencer" | "calendar" | "fy-spend"
  | "channel-electronic" | "channel-digital" | "channel-press-radio"
  | "billing-overview" | "billing-vendors" | "billing-sheet" | "billing-ooh";

const FIXED = /^(fy|calendar|channel|billing|billboard|ooh-sites)$/;
const NAMED = /^(atl|digital):[^/\\\u0000-\u001f]{1,100}$/;

/** A dataset key the Source Excel route may serve: a known family, at most 200 characters. */
export function isSourceKey(key: string): boolean {
  return key.length <= 200 && (FIXED.test(key) || NAMED.test(key));
}

const SINGLE: Partial<Record<DownloadPageId, string>> = {
  ooh: "ooh-sites", calendar: "calendar", "fy-spend": "fy",
  "channel-electronic": "channel", "channel-digital": "channel", "channel-press-radio": "channel",
  "billing-overview": "billing", "billing-vendors": "billing", "billing-sheet": "billing", "billing-ooh": "billboard",
};

/** The Source Excel items for a page, in menu order. Only datasets with an active version are listed. */
export async function pageSources(store: Store, page: DownloadPageId, ctx: { atlFirst?: string | null; digitalBusinesses?: string[] | null }): Promise<SourceItem[]> {
  const active = (await listActiveVersions(store)).map((v) => v.datasetKey);
  const activeSet = new Set(active);
  const atl = active.filter((k) => k.startsWith("atl:"));
  const digital = active.filter((k) => k.startsWith("digital:"));
  let keys: string[];
  if (page === "home") keys = ["fy", "ooh-sites", ...atl, ...digital];
  else if (page === "atl") {
    const first = ctx.atlFirst ? `atl:${ctx.atlFirst}` : null;
    keys = first && atl.includes(first) ? [first, ...atl.filter((k) => k !== first)] : atl;
  } else if (page === "digital-performance" || page === "influencer") {
    keys = ctx.digitalBusinesses ? ctx.digitalBusinesses.map((s) => `digital:${s}`) : digital;
  } else keys = [SINGLE[page]!];
  const out: SourceItem[] = [];
  for (const dataset of keys) {
    if (!activeSet.has(dataset)) continue;
    const f = await sourceFileFor(store, dataset);
    out.push({ dataset, fileName: f?.fileName ?? null, edited: f?.edited ?? false });
  }
  return out;
}
