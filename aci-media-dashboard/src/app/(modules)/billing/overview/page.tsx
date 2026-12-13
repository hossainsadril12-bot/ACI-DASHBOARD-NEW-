import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { isAdmin } from "@/auth/admin";
import { NoDataYet } from "@/components/data/no-data-yet";
import { PageSkeleton } from "@/components/data/page-skeleton";
import { BusinessFilter, getBusinessScope } from "@/components/shell/business-filter";
import { DownloadMenu } from "@/components/shell/download-menu";
import { PageHeader } from "@/components/shell/page-header";
import type { BillingData } from "@/lib/ingest/readers/billing";
import { billingOverview, parseBillingParams, type OverviewView } from "@/lib/pages/billing";
import { billingHasReport, OVERVIEW_SUBLINE } from "@/server/download/builders/billing";
import { getMenuSources } from "@/components/shell/menu-sources";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { getActiveData } from "@/store/datasets";
import { BillingControls } from "../billing-controls";
import { OverviewBody } from "./overview-body";

// 5.1 Billing Overview: his Dashboard Media Final file's cleaned billing lines. Read-only; viewers and the admin see
// the same page. Every figure comes from billingOverview.

export const metadata: Metadata = { title: "Billing Overview" };

type Search = Promise<Record<string, string | string[] | undefined>>;

const TITLE = "5.1 Billing Overview";
const SUBLINE = OVERVIEW_SUBLINE;

// The FY picker lists the FYs in the data, so the whole header streams with the body.
export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<><PageHeader title={TITLE} subtitle={SUBLINE} /><PageSkeleton label="Loading billing overview" /></>}>
      <Overview searchParams={searchParams} />
    </Suspense>
  );
}

function Header({ view, menu }: { view?: OverviewView; menu?: ReactNode }) {
  return (
    <PageHeader title={TITLE} subtitle={SUBLINE}>
      <Suspense fallback={null}>
        <BusinessFilter label />
      </Suspense>
      {view && <BillingControls path="/billing/overview" fy={view.fy} fyOptions={view.fyOptions} />}
      {menu}
    </PageHeader>
  );
}

async function Overview({ searchParams }: { searchParams: Search }) {
  await connection();
  const store = await getStore();
  const [active, catalog, choice, admin, sp] = await Promise.all([
    getActiveData<BillingData>(store, "billing"), getCatalog(store), getBusinessScope(), isAdmin(), searchParams,
  ]);

  if (!active) {
    return (
      <>
        <Header />
        <NoDataYet fileName="Dashboard Media Final" card="billing" admin={admin} />
      </>
    );
  }

  const view = billingOverview({
    bl: active.data.bl, businessOf: catalog.businessOf, brandOf: catalog.brandOf, business: choice, params: parseBillingParams(sp),
  });
  return (
    <>
      <Header menu={billingHasReport(active) ? <DownloadMenu page="billing-overview" sources={await getMenuSources("billing-overview", {}, choice)} /> : undefined} view={view} />
      <OverviewBody view={view} />
    </>
  );
}
