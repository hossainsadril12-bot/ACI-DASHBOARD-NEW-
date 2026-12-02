import path from "node:path";
import { clientFile } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { readOohSites } from "../src/lib/ingest/readers/ooh-sites";
import { OOH_SITES_KEY, siteFromRow, type OohSite } from "../src/lib/ooh/site";
import { openStore, STORE_FILE, toFileUrl } from "../src/store/client";
import { publishVersion } from "../src/store/datasets";

// Slice A has no upload on the OOH page yet (slice B adds it), so the e2e test publishes his master sheet straight into
// the e2e temp store. It refuses to run without E2E_DATA_DIR, so it can never reach a real data folder.

export const OOH_MASTER = "ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx";

export async function seedOohSites(): Promise<OohSite[]> {
  const dir = process.env.E2E_DATA_DIR;
  if (!dir || !path.basename(dir).startsWith("media-mind-e2e-")) throw new Error("seedOohSites runs only on the e2e temp store.");
  const bytes = clientFile(OOH_MASTER);
  const read = readOohSites(openWorkbook(new Uint8Array(bytes)));
  const sites = read.data.map((r, i) => siteFromRow(r, `e2e-site-${i + 1}`));
  const store = await openStore(toFileUrl(path.join(dir, STORE_FILE)));
  try {
    await publishVersion(store, {
      datasetKey: OOH_SITES_KEY, kind: "ooh-sites", label: read.label, source: "upload",
      summary: { rows: sites.length, warnings: read.warnings }, data: sites, file: { name: OOH_MASTER, bytes },
    });
  } finally {
    store.$client.close();
  }
  return sites;
}
