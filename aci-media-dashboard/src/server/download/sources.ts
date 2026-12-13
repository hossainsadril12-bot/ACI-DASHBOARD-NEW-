import { inScope, type BusinessScope } from "@/lib/business-scope";
import type { Store } from "@/store/client";
import { getCatalog } from "@/store/catalog";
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

/** The sidebar page each download belongs to: its access rule is that page's rule. */
export const PAGE_HREF: Readonly<Record<DownloadPageId, string>> = {
  home: "/", atl: "/atl", "digital-performance": "/digital-performance", ooh: "/ooh", influencer: "/influencer",
  calendar: "/calendar", "fy-spend": "/fy-spend",
  "channel-electronic": "/channel/electronic", "channel-digital": "/channel/digital", "channel-press-radio": "/channel/press-radio",
  "billing-overview": "/billing/overview", "billing-vendors": "/billing/vendors", "billing-sheet": "/billing/sheet", "billing-ooh": "/billing/ooh",
};

/** The pages whose Source Excel menu can list this dataset. A person may get the file if they may open one of them. */
export function sourcePages(key: string): string[] {
  const family = key.split(":")[0];
  if (family === "atl") return ["/", "/atl"];
  if (family === "digital") return ["/", "/digital-performance", "/influencer"];
  if (family === "fy") return ["/", "/fy-spend"];
  if (family === "ooh-sites") return ["/", "/ooh"];
  return (Object.keys(SINGLE) as DownloadPageId[]).filter((p) => SINGLE[p] === key).map((p) => PAGE_HREF[p]);
}

/** The Source Excel items for a page, in menu order. Only datasets with an active version are listed. Under a scope
 *  (null = all), an ATL category or Digital file of a business out of it is left out. */
export async function pageSources(
  store: Store, page: DownloadPageId, ctx: { atlFirst?: string | null; digitalBusinesses?: string[] | null }, scope: BusinessScope = null,
): Promise<SourceItem[]> {
  const active = (await listActiveVersions(store)).map((v) => v.datasetKey);
  const activeSet = new Set(active);
  // The pages drop an ATL category or a Digital business that is hidden in the catalog (or not in it): so does the menu.
  const catalog = await getCatalog(store);
  const shownAtl = new Set(catalog.atl.filter((a) => !a.hidden && inScope(scope, a.businessSlug)).map((a) => a.slug));
  const shownBiz = new Set(catalog.businesses.filter((b) => !b.hidden && inScope(scope, b.slug)).map((b) => b.slug));
  const atl = active.filter((k) => k.startsWith("atl:") && shownAtl.has(k.slice(4)));
  const digital = active.filter((k) => k.startsWith("digital:") && shownBiz.has(k.slice(8)));
  let keys: string[];
  if (page === "home") keys = ["fy", "ooh-sites", ...atl, ...digital];
  else if (page === "atl") {
    const first = ctx.atlFirst ? `atl:${ctx.atlFirst}` : null;
    keys = first && atl.includes(first) ? [first, ...atl.filter((k) => k !== first)] : atl;
  } else if (page === "digital-performance" || page === "influencer") {
    keys = ctx.digitalBusinesses ? ctx.digitalBusinesses.map((s) => `digital:${s}`).filter((k) => digital.includes(k)) : digital;
  } else keys = [SINGLE[page]!];
  const out: SourceItem[] = [];
  for (const dataset of keys) {
    if (!activeSet.has(dataset)) continue;
    const f = await sourceFileFor(store, dataset);
    out.push({ dataset, fileName: f?.fileName ?? null, edited: f?.edited ?? false });
  }
  return out;
}

/** True when the key's catalog entry exists and is hidden: the menu does not list it, so the route does not serve it. */
export async function isHiddenSource(store: Store, key: string): Promise<boolean> {
  const catalog = await getCatalog(store);
  if (key.startsWith("atl:")) return catalog.atl.some((a) => a.slug === key.slice(4) && a.hidden);
  if (key.startsWith("digital:")) return catalog.businesses.some((b) => b.slug === key.slice(8) && b.hidden);
  return false;
}
