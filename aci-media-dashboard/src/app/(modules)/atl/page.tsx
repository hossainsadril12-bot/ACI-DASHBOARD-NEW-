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
import type { AtlCategory } from "@/lib/ingest/readers/atl";
import { atlSubtitle, atlView, parseAtlParams, type AtlSource } from "@/lib/pages/atl";
import { atlHasReport } from "@/server/download/builders/atl";
import { getMenuSources } from "@/components/shell/menu-sources";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { getActiveData, listActiveVersions } from "@/store/datasets";
import { Detail } from "./detail";
import { Overview } from "./overview";

// 2.1 ATL Media Performance: his TV category files, an overview of every category and one category in detail.
// Read-only; viewers and the admin see the same page. Every figure comes from atlView.

export const metadata: Metadata = { title: "ATL Media Performance" };

type Search = Promise<Record<string, string | string[] | undefined>>;

const TITLE = "2.1 ATL Media Performance";

// The subline counts the categories shown, so the whole header streams with the body.
export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<><PageHeader title={TITLE} /><PageSkeleton label="Loading ATL media performance" /></>}>
      <Atl searchParams={searchParams} />
    </Suspense>
  );
}

function Header({ subtitle, menu }: { subtitle?: string; menu?: ReactNode }) {
  return (
    <PageHeader title={TITLE} subtitle={subtitle}>
      <Suspense fallback={null}>
        <BusinessFilter />
      </Suspense>
      {menu}
    </PageHeader>
  );
}

async function Atl({ searchParams }: { searchParams: Search }) {
  await connection();
  const store = await getStore();
  const [versions, catalog, choice, admin, sp] = await Promise.all([listActiveVersions(store), getCatalog(store), getBusinessScope(), isAdmin(), searchParams]);

  const atl = versions.filter((v) => v.datasetKey.startsWith("atl:"));
  const loaded = await Promise.all(atl.map(async (v) => ({ v, active: await getActiveData<AtlCategory>(store, v.datasetKey) })));
  const sources: AtlSource[] = loaded.flatMap(({ v, active }) => (active ? [{ slug: v.datasetKey.slice("atl:".length), data: active.data, fileName: v.fileName }] : []));

  const view = atlView({ sources, catalog, business: choice, params: parseAtlParams(sp) });

  if (view.empty === "no-data") {
    return (
      <>
        <Header />
        <NoDataYet fileName="ATL (TV) category" card="atl" admin={admin} />
      </>
    );
  }
  if (view.empty === "no-business" || !view.detail) {
    return (
      <>
        <Header />
        <EmptyState title={`No ATL data for ${choice?.name ?? "this business"} yet.`} />
      </>
    );
  }

  return (
    <>
      <Header subtitle={atlSubtitle(view.categoryCount)} menu={atlHasReport(view) ? <DownloadMenu page="atl" sources={await getMenuSources("atl", { atlFirst: view.detail.slug }, choice)} /> : undefined} />
      <div className="space-y-6">
        <Overview view={view} />
        <Detail view={view} detail={view.detail} />
      </div>
    </>
  );
}
