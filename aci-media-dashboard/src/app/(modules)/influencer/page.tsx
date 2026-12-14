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
import { digitalSources, emptyTitle, parsePlatform, sourcesInView, type PlatformChoice } from "@/lib/pages/digital";
import { influencerSubline, influencerView } from "@/lib/pages/influencer";
import { influencerHasReport } from "@/server/download/builders/influencer";
import { getMenuSources } from "@/components/shell/menu-sources";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { getActiveData, listActiveVersions } from "@/store/datasets";
import { getUsdRate } from "@/store/settings";
import { InfluencerPage, PlatformLinks } from "./influencer-page";

// 2.4 Influencer Campaign Performance: the Digital ad rows whose Content Type mentions "influenc", in BDT Mn at the
// admin's USD rate. Read-only; viewers and the admin see the same page. Every figure comes from influencerView.

export const metadata: Metadata = { title: "Influencer Campaign Performance" };

type Search = Promise<Record<string, string | string[] | undefined>>;

const TITLE = "2.4 Influencer Campaign Performance";

// The subline names the businesses in view and the rate, so the whole header streams with the body.
export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<><PageHeader title={TITLE} /><PageSkeleton label="Loading influencer campaign performance" /></>}>
      <Influencer searchParams={searchParams} />
    </Suspense>
  );
}

function Header({ subtitle, platform, menu }: { subtitle?: string; platform?: PlatformChoice; menu?: ReactNode }) {
  return (
    <PageHeader title={TITLE} subtitle={subtitle}>
      <Suspense fallback={null}>
        <BusinessFilter />
      </Suspense>
      {platform && <PlatformLinks platform={platform} />}
      {menu}
    </PageHeader>
  );
}

async function Influencer({ searchParams }: { searchParams: Search }) {
  await connection();
  const store = await getStore();
  const [versions, catalog, choice, admin, rate, sp] = await Promise.all([
    listActiveVersions(store), getCatalog(store), getBusinessScope(), isAdmin(), getUsdRate(store), searchParams,
  ]);

  const keys = versions.map((v) => v.datasetKey).filter((k) => k.startsWith("digital:"));
  const loaded = await Promise.all(keys.map(async (key) => ({ key, active: await getActiveData<DigitalData>(store, key) })));
  const files = loaded.flatMap(({ key, active }) => (active ? [{ key, data: active.data }] : []));
  const sources = digitalSources(files, catalog.businesses);

  const platform = parsePlatform(sp.platform);
  const view = influencerView({ sources, files: files.length, brandOf: catalog.brandOf, business: choice, platform, rate });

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
      <Header
        subtitle={influencerSubline(view.businesses, view.rate)}
        platform={platform}
        menu={influencerHasReport(view) ? <DownloadMenu page="influencer" sources={await getMenuSources("influencer", { digitalBusinesses: sourcesInView(sources, choice, catalog.brandOf, files.length).sources.map((s) => s.slug) }, choice)} /> : undefined}
      />
      <InfluencerPage view={view} />
    </>
  );
}
