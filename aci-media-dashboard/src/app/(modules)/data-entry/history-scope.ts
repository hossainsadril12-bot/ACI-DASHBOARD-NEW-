import { datasetBusiness, inScope, type BusinessScope } from "@/lib/business-scope";

/** 6.3 Upload History for this person: everything for all businesses; for a person limited to some, only the uploads
 *  that belong to one of their businesses alone (an ATL category or a Digital business). A file that covers many
 *  businesses, or whose business is unknown, is hidden from them. */
export function historyFor<T extends { datasetKey: string }>(
  rows: T[], atl: readonly { slug: string; businessSlug: string }[], scope: BusinessScope,
): T[] {
  if (scope === null) return rows;
  return rows.filter((r) => inScope(scope, datasetBusiness(r.datasetKey, atl)));
}
