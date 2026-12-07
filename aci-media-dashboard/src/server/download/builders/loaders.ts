import type { AtlCategory } from "@/lib/ingest/readers/atl";
import type { DigitalData } from "@/lib/ingest/readers/digital";
import type { AtlSource } from "@/lib/pages/atl";
import type { Store } from "@/store/client";
import { getActiveData, listActiveVersions } from "@/store/datasets";

// The loading the ATL, Digital, Influencer and Home pages each do before their view: the same reads, in one place for the builders.

type Versions = Awaited<ReturnType<typeof listActiveVersions>>;

export async function loadAtlSources(store: Store, versions: Versions): Promise<AtlSource[]> {
  const loaded = await Promise.all(
    versions.filter((v) => v.datasetKey.startsWith("atl:")).map(async (v) => ({ v, active: await getActiveData<AtlCategory>(store, v.datasetKey) })),
  );
  return loaded.flatMap(({ v, active }) => (active ? [{ slug: v.datasetKey.slice("atl:".length), data: active.data, fileName: v.fileName }] : []));
}

export async function loadDigitalFiles(store: Store, versions: Versions): Promise<{ key: string; data: DigitalData }[]> {
  const keys = versions.map((v) => v.datasetKey).filter((k) => k.startsWith("digital:"));
  const loaded = await Promise.all(keys.map(async (key) => ({ key, active: await getActiveData<DigitalData>(store, key) })));
  return loaded.flatMap(({ key, active }) => (active ? [{ key, data: active.data }] : []));
}
