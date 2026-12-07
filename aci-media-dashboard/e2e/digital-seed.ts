import path from "node:path";
import { clientFile } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { readDigital } from "../src/lib/ingest/readers/digital";
import { applyCatalogChanges } from "../src/store/catalog";
import { openStore, STORE_FILE, toFileUrl } from "../src/store/client";
import { listActiveVersions, publishVersion } from "../src/store/datasets";
import { isE2eTempStore } from "./temp-store";

// The downloads spec needs his three Digital files on the e2e temp store. When an earlier spec has already uploaded
// them they are left alone; otherwise they are published straight into the temp store. Like seedOohSites, this refuses any
// folder but a media-mind-e2e-* folder directly in the OS temp folder.

export const DIGITAL_FILES = [
  ["Toiletries_Business_Digital_Media_Data_FY_26-27.xlsx", "toiletries", "Toiletries"],
  ["Hygiene_Business.xlsx", "hygiene", "Hygiene"],
  ["Salt_Business.xlsx", "salt", "Salt"],
] as const;

/** Publishes his Digital files unless the store already has some Digital data. */
export async function seedDigitalIfMissing(): Promise<void> {
  const dir = process.env.E2E_DATA_DIR;
  if (!isE2eTempStore(dir)) throw new Error("seedDigitalIfMissing runs only on the e2e temp store.");
  const store = await openStore(toFileUrl(path.join(dir, STORE_FILE)));
  try {
    if ((await listActiveVersions(store)).some((v) => v.datasetKey.startsWith("digital:"))) return;
    await store.transaction((tx) => applyCatalogChanges(tx, DIGITAL_FILES.map(([, , name]) => ({ op: "addBusiness" as const, name }))));
    for (const [file, slug, name] of DIGITAL_FILES) {
      const bytes = clientFile(file);
      const read = readDigital(openWorkbook(new Uint8Array(bytes)), { fileName: file, business: { slug, name }, now: new Date() });
      await publishVersion(store, {
        datasetKey: `digital:${slug}`, kind: "digital", label: read.label, source: "upload",
        summary: {}, data: read.data, file: { name: file, bytes },
      });
    }
  } finally {
    store.$client.close();
  }
}
