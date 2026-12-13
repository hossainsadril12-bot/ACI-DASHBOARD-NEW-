import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { getPerson } from "@/auth/access";
import { PRD_PAGES } from "@/components/shell/nav-items";
import { PageHeader } from "@/components/shell/page-header";
import { dataSourceRows, dataSourcesRights } from "@/lib/pages/settings";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { listActiveVersions } from "@/store/datasets";
import { getUsdRate } from "@/store/settings";
import { DataSourcesBody } from "./data-sources";
import { DataSourcesSkeleton } from "./skeletons";

// 7.2 Data Sources and USD rate: what feeds each page, and the BDT per USD rate. Everyone sees the rows and the rate;
// the admin and editors get the upload card links, only the admin the rate form. A person limited to some businesses
// sees only their businesses' Digital files. The old Settings page is at /old-settings.

export const metadata: Metadata = { title: "Data Sources and USD rate" };

export default function Page() {
  return (
    <>
      <PageHeader title="7.2 Data Sources and USD rate" subtitle="What feeds each page, and where each dataset comes from now" />
      <Suspense fallback={<DataSourcesSkeleton />}>
        <DataSources />
      </Suspense>
    </>
  );
}

async function DataSources() {
  await connection();
  const store = await getStore();
  const [versions, catalog, person, rate] = await Promise.all([listActiveVersions(store), getCatalog(store), getPerson(), getUsdRate(store)]);
  const { admin, links, scope } = dataSourcesRights(person);
  return <DataSourcesBody rows={dataSourceRows(versions, PRD_PAGES, catalog, scope)} rate={rate} admin={admin} links={links} />;
}
