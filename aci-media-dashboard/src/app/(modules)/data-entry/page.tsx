import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { businessScopeFor, getPerson } from "@/auth/access";
import { PageHeader } from "@/components/shell/page-header";
import { PageSkeleton } from "@/components/data/page-skeleton";
import { SegmentedLinks } from "@/components/data/segmented";
import { getCatalog } from "@/store/catalog";
import { listActiveVersions, listAtlLive, listHistory } from "@/store/datasets";
import { getStore } from "@/store/client";
import { atlChips, lastUploadLine } from "./atl-batch";
import { AtlCard } from "./atl-card";
import { CardFace } from "./card-face";
import { anotherBusinessOptions, cardStates } from "./cards-state";
import { DataCard } from "./data-card";
import { historyFor } from "./history-scope";
import { HistoryTable } from "./history-table";
import { loadManualEntry } from "./manual-data";
import { ManualEntry } from "./manual-entry";
import { ReadOnlyNote } from "./read-only-note";
import { dataEntryRights } from "./rights";

export const metadata: Metadata = { title: "Data Entry" };

type Search = Promise<Record<string, string | string[] | undefined>>;
type Tab = "upload" | "manual" | "history";

const TABS: { key: Tab; label: string; href: string }[] = [
  { key: "upload", label: "Upload Data", href: "/data-entry" },
  { key: "manual", label: "Manual Entry", href: "/data-entry?tab=manual" },
  { key: "history", label: "Upload History", href: "/data-entry?tab=history" },
];

const tabOf = (sp: Record<string, string | string[] | undefined>): Tab =>
  sp.tab === "history" ? "history" : sp.tab === "manual" ? "manual" : "upload";

export default function DataEntryPage({ searchParams }: { searchParams: Search }) {
  return (
    <>
      <PageHeader title="Data Entry" subtitle="Upload the Excel files in the same format you use today. Every upload is kept in Upload History.">
        <div className="max-w-full overflow-x-auto">
          <Suspense fallback={<SegmentedLinks label="Data Entry sections" items={TABS} value="" />}>
            <Tabs searchParams={searchParams} />
          </Suspense>
        </div>
      </PageHeader>
      <Suspense fallback={<PageSkeleton label="Loading" />}>
        <DataEntryContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Tabs({ searchParams }: { searchParams: Search }) {
  return <SegmentedLinks label="Data Entry sections" items={TABS} value={tabOf(await searchParams)} />;
}

async function DataEntryContent({ searchParams }: { searchParams: Search }) {
  await connection();
  const tab = tabOf(await searchParams);
  // One cookie read; passed down as props. Uploads and entries: the admin or an editor. Restore: the admin only.
  // Download of the original files: the admin or an editor who sees every business.
  const person = await getPerson();
  const { enter, restore, download, lock } = dataEntryRights(person);
  // A person limited to some businesses sees only their own rows, uploads and files named (spec: Businesses).
  const scope = businessScopeFor(person, null);
  const store = await getStore();

  if (tab === "history") {
    // A limited person's uploads are a few among many: read further back so their latest 200 still show.
    const rows = await listHistory(store, { limit: scope === null ? 200 : 1000 });
    const atl = scope === null ? [] : (await getCatalog(store)).atl;
    return <HistoryTable rows={historyFor(rows, atl, scope).slice(0, 200)} restore={restore} download={download} limited={scope !== null} />;
  }
  if (tab === "manual") return <ManualEntry enter={enter} lock={lock} data={await loadManualEntry(store, new Date(), scope)} />;
  const catalog = await getCatalog(store);
  const active = await listActiveVersions(store);
  const cards = cardStates(active, catalog.businesses, scope, catalog.atl);
  // The visible businesses for the pickers (uploads are whole files, spec decision 3); the server checks every pick again.
  const businesses = catalog.businesses.filter((b) => !b.hidden).map(({ slug, name }) => ({ slug, name }));
  // The Digital card for another business never offers a business with its own card, though a limited person does
  // not see that card.
  const pickBusinesses = anotherBusinessOptions(scope === null ? cards : cardStates(active, catalog.businesses), businesses);
  // The live ATL months, never the raw list: chips keep only the person's own TV categories, and the last upload line
  // reads the times of those chips only.
  const live = await listAtlLive(store);
  const chips = atlChips(live, catalog.atl, scope);
  return (
    <div className="space-y-4">
      <ReadOnlyNote lock={lock} what="upload" />
      <div data-card-grid="" className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {cards.map((c) => (c.card.type === "atl"
          ? <AtlCard key={c.id} state={c} chips={chips} lastUpload={lastUploadLine(chips, live)} businesses={businesses} canEnter={enter} />
          : enter ? <DataCard key={c.id} state={c} businesses={businesses} pickBusinesses={pickBusinesses} /> : <CardFace key={c.id} state={c} />))}
      </div>
    </div>
  );
}
