import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { isAdmin } from "@/auth/admin";
import { PageSkeleton } from "@/components/data/page-skeleton";
import { BusinessFilter, getBusinessScope } from "@/components/shell/business-filter";
import { DownloadMenu } from "@/components/shell/download-menu";
import { PageHeader } from "@/components/shell/page-header";
import type { AtlCategory } from "@/lib/ingest/readers/atl";
import type { DigitalData } from "@/lib/ingest/readers/digital";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { fyStartOf } from "@/lib/manual/rules";
import { todayDhaka } from "@/lib/month";
import { OOH_SITES_KEY, type OohSite } from "@/lib/ooh/site";
import type { AtlSource } from "@/lib/pages/atl";
import { digitalSources } from "@/lib/pages/digital";
import { homeView } from "@/lib/pages/home";
import { oohSnapshot } from "@/lib/pages/home-ooh";
import { homeHasReport } from "@/server/download/builders/home";
import { getMenuSources } from "@/components/shell/menu-sources";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { getActiveData, listActiveVersions } from "@/store/datasets";
import { getUsdRate } from "@/store/settings";
import { HomeBody } from "./home-body";

// 1 Home: the FY spend at a glance (from 3.2), the first ATL category (from 2.1), the latest Digital month (from 2.2) and the OOH snapshot (from 2.3),
// all under the Business filter. Read-only; viewers and the admin see the same page. Every figure comes from homeView.

export const metadata: Metadata = { title: "Home" };

const TITLE = "Home";

// The subline names the business and the FY's reported months, so the whole header streams with the body.
export default function Page() {
  return (
    <Suspense fallback={<><PageHeader title={TITLE} /><PageSkeleton label="Loading home" /></>}>
      <Home />
    </Suspense>
  );
}

function Header({ subtitle, menu }: { subtitle: string; menu?: ReactNode }) {
  return (
    <PageHeader title={TITLE} subtitle={subtitle}>
      <Suspense fallback={null}>
        <BusinessFilter />
      </Suspense>
      {menu}
    </PageHeader>
  );
}

async function Home() {
  await connection();
  const store = await getStore();
  const [fy, versions, catalog, choice, admin, rate, oohSites] = await Promise.all([
    getActiveData<FyRow[]>(store, "fy"), listActiveVersions(store), getCatalog(store), getBusinessScope(), isAdmin(), getUsdRate(store), getActiveData<OohSite[]>(store, OOH_SITES_KEY),
  ]);

  // ATL and Digital load as 2.1 and 2.4 load them.
  const atlVersions = versions.filter((v) => v.datasetKey.startsWith("atl:"));
  const atlLoaded = await Promise.all(atlVersions.map(async (v) => ({ v, active: await getActiveData<AtlCategory>(store, v.datasetKey) })));
  const atl: AtlSource[] = atlLoaded.flatMap(({ v, active }) => (active ? [{ slug: v.datasetKey.slice("atl:".length), data: active.data, fileName: v.fileName }] : []));

  const digitalKeys = versions.map((v) => v.datasetKey).filter((k) => k.startsWith("digital:"));
  const digitalLoaded = await Promise.all(digitalKeys.map(async (key) => ({ key, active: await getActiveData<DigitalData>(store, key) })));
  const files = digitalLoaded.flatMap(({ key, active }) => (active ? [{ key, data: active.data }] : []));

  const view = homeView({
    fy: fy ? { rows: fy.data, fyStart: fyStartOf(fy, new Date()) } : null,
    atl,
    digital: digitalSources(files, catalog.businesses),
    digitalFiles: files.length,
    catalog,
    business: choice,
    rate,
  });

  const ooh = oohSnapshot({ sites: oohSites?.data ?? null, catalog, business: choice, today: todayDhaka() });

  return (
    <>
      <Header subtitle={view.subline} menu={homeHasReport(view, ooh) ? <DownloadMenu page="home" sources={await getMenuSources("home", {}, choice)} /> : undefined} />
      <HomeBody view={view} ooh={ooh} admin={admin} business={choice?.name ?? null} />
    </>
  );
}
