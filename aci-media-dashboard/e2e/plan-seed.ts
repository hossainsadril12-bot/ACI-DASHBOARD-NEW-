import { eq } from "drizzle-orm";
import type { FyRow } from "../src/lib/ingest/readers/fy";
import { createBrand, createBusiness, getCatalog } from "../src/store/catalog";
import { getActiveData, publishVersion, restoreVersion } from "../src/store/datasets";
import { dataset } from "../src/store/schema";
import { withE2eStore } from "./ooh-helpers";

// Plan's test data, written straight into the e2e temp store. Dates in 2031 only.

export const PLAN_BIZ = "E2E Plan Biz";

/** The id of a brand Plan shows, added (with its business) when it is not there yet. */
export const ensurePlanBrand = (name: string): Promise<number> => withE2eStore(async (store) => {
  const found = (await getCatalog(store)).brandOf(name);
  if (found) return found.id;
  const slug = (await getCatalog(store)).businessOf(PLAN_BIZ)?.slug ?? (await createBusiness(store, PLAN_BIZ)).slug;
  return (await createBrand(store, slug, name)).id;
});

/**
 * Puts FY 2030-31 data in use (Jul 2030 to Jun 2031), so a month of 2031 can have spend. Returns the undo: the FY data
 * that was in use before, or none, because other specs read his FY file.
 */
export async function useFy2031(data: FyRow[]): Promise<() => Promise<void>> {
  const before = await withE2eStore((store) => getActiveData(store, "fy"));
  await withE2eStore((store) => publishVersion(store, { datasetKey: "fy", kind: "fy", label: "FY spend, FY 2030-31", source: "upload", summary: {}, data }));
  return () => withE2eStore(async (store) => {
    if (before) await restoreVersion(store, before.versionId);
    else await store.delete(dataset).where(eq(dataset.key, "fy"));
  });
}
