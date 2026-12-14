import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { isAdmin } from "@/auth/admin";
import { EmptyState } from "@/components/data/empty-state";
import { NoDataYet } from "@/components/data/no-data-yet";
import { PageSkeleton } from "@/components/data/page-skeleton";
import { BusinessFilter, getBusinessScope } from "@/components/shell/business-filter";
import { DownloadMenu } from "@/components/shell/download-menu";
import { PageHeader } from "@/components/shell/page-header";
import type { DigitalData } from "@/lib/ingest/readers/digital";
import { digitalSources, digitalSubline, digitalView, emptyTitle, parseDigitalParams, sourcesInView, type DigitalView } from "@/lib/pages/digital";
import { digitalHasReport } from "@/server/download/builders/digital";
import { getMenuSources } from "@/components/shell/menu-sources";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { getActiveData, listActiveVersions } from "@/store/datasets";
import { DigitalControls } from "./controls";
import { DigitalPage } from "./digital-page";

// 2.2 Digital Media Performance: his Digital files (one per business) in USD, as uploaded.
// Read-only; viewers and the admin see the same page. Every figure comes from digitalView.

export const metadata: Metadata = { title: "Digital Media Performance" };

type Search = Promise<Record<string, string | string[] | undefined>>;

const TITLE = "2.2 Digital Media Performance";

// The subline names the businesses in view, so the whole header streams with the body.
export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<><PageHeader title={TITLE} /><PageSkeleton label="Loading digital media performance" /></>}>
      <Digital searchParams={searchParams} />
    </Suspense>
  );
}

function Header({ view, menu }: { view?: DigitalView; menu?: ReactNode }) {
  return (
    <PageHeader title={TITLE} subtitle={view ? digitalSubline(view.businesses) : undefined}>
      <Suspense fallback={null}>
        <BusinessFilter label />
      </Suspense>
      {view && <DigitalControls view={view} />}
      {menu}
    </PageHeader>
  );
}

async function Digital({ searchParams }: { searchParams: Search }) {
  await connection();
  const store = await getStore();
  const [versions, catalog, choice, admin, sp] = await Promise.all([listActiveVersions(store), getCatalog(store), getBusinessScope(), isAdmin(), searchParams]);

  const keys = versions.map((v) => v.datasetKey).filter((k) => k.startsWith("digital:"));
  const loaded = await Promise.all(keys.map(async (key) => ({ key, active: await getActiveData<DigitalData>(store, key) })));
  const files = loaded.flatMap(({ key, active }) => (active ? [{ key, data: active.data }] : []));
  const sources = digitalSources(files, catalog.businesses);

  const view = digitalView({ sources, files: files.length, brandOf: catalog.brandOf, business: choice, params: parseDigitalParams(sp) });

  if (view.empty === "no-data") {
    return (
      <>
        <Header />
        <NoDataYet fileName="Digital" card="digital" admin={admin} />
      </>
    );
  }
  if (view.empty === "none-shown" || view.empty === "no-business") {
    return (
      <>
        <Header />
        <EmptyState title={emptyTitle(view.empty, choice?.name ?? "this business")} />
      </>
    );
  }

  return (
    <>
      <Header view={view} menu={digitalHasReport(view) ? <DownloadMenu page="digital-performance" sources={await getMenuSources("digital-performance", { digitalBusinesses: sourcesInView(sources, choice, catalog.brandOf, files.length).sources.map((s) => s.slug) }, choice)} /> : undefined} />
      <DigitalPage view={view} />
    </>
  );
}
