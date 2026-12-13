import { inScope, type BusinessScope } from "@/lib/business-scope";
import { DEFAULT_BILL_STATUSES, type BillboardData } from "@/lib/ingest/readers/billboard";
import type { ChannelData } from "@/lib/ingest/readers/channel";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { fyStartOf } from "@/lib/manual/rules";
import { normName } from "@/lib/names-normal";
import { getCatalog } from "@/store/catalog";
import type { Store } from "@/store/client";
import { getActiveData } from "@/store/datasets";
import type { ManualEntryData } from "./manual-drafts";

const emptyChannel = (): ChannelData => ({ elec: { rows: [], notes: [] }, dig: { rows: [], notes: [] }, press: { rows: [], notes: [] } });

/** What Manual Entry opens: each dataset's active version (or an empty start), its FY, and the visible businesses and brands.
 *  `scope`: a person limited to some businesses opens only the FY rows and bills of their own businesses (a row whose
 *  business is unknown is hidden), and only their businesses and brands. Channel cost has no business split. The save
 *  checks every row again and keeps the rows they cannot see. */
export async function loadManualEntry(store: Store, now: Date = new Date(), scope: BusinessScope = null): Promise<ManualEntryData> {
  // One after another: one store connection.
  const channel = await getActiveData<ChannelData>(store, "channel");
  const fy = await getActiveData<FyRow[]>(store, "fy");
  const billboard = await getActiveData<BillboardData>(store, "billboard");
  const catalog = await getCatalog(store);
  // Stored business text; anything else (an odd cell from an old file) is an unknown business.
  const mine = (biz: unknown) => inScope(scope, typeof biz === "string" ? catalog.businessOf(biz)?.slug : null);
  const bills = billboard?.data;
  const shown = catalog.businesses.filter((b) => !b.hidden && inScope(scope, b.slug));
  return {
    channel: { versionId: channel?.versionId ?? null, fyStart: fyStartOf(channel, now), data: channel?.data ?? emptyChannel() },
    fy: { versionId: fy?.versionId ?? null, fyStart: fyStartOf(fy, now), rows: (fy?.data ?? []).filter((r) => scope === null || mine(r.biz)) },
    billboard: {
      versionId: billboard?.versionId ?? null,
      data: { legend: bills?.legend.length ? bills.legend : [...DEFAULT_BILL_STATUSES], rows: (bills?.rows ?? []).filter((r) => scope === null || mine(r.biz)) },
    },
    businesses: shown
      .map((b) => ({ slug: b.slug, name: b.name, brands: catalog.brands.filter((x) => x.businessSlug === b.slug && !x.hidden).map((x) => x.name) })),
    brandNames: Object.fromEntries(
      catalog.brands.filter((b) => inScope(scope, b.businessSlug)).flatMap((b) => b.names.map((n) => [normName(n), b.name] as const)),
    ),
  };
}
