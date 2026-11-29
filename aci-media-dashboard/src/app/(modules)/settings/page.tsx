import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { isAdmin } from "@/auth/admin";
import { PageSkeleton } from "@/components/data/page-skeleton";
import { PRD_PAGES } from "@/components/shell/nav-items";
import { PageHeader } from "@/components/shell/page-header";
import { dataSourceRows } from "@/lib/pages/settings";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { listActiveVersions } from "@/store/datasets";
import { getUsdRate } from "@/store/settings";
import { DataSourcesBody } from "./data-sources";

// 7.2 Data Sources and USD rate: what feeds each page, and the BDT per USD rate. Everyone sees the rows and the rate;
// only the admin gets the upload card links and the rate form. The old Settings page is at /old-settings.

export const metadata: Metadata = { title: "Data Sources and USD rate" };

export default function Page() {
  return (
    <>
      <PageHeader title="7.2 Data Sources" subtitle="What feeds each page, and where each dataset comes from now" />
      <Suspense fallback={<PageSkeleton label="Loading data sources" />}>
        <DataSources />
      </Suspense>
    </>
  );
}

async function DataSources() {
  await connection();
  const store = await getStore();
  const [versions, catalog, admin, rate] = await Promise.all([listActiveVersions(store), getCatalog(store), isAdmin(), getUsdRate(store)]);
  return <DataSourcesBody rows={dataSourceRows(versions, PRD_PAGES, catalog)} rate={rate} admin={admin} />;
}
