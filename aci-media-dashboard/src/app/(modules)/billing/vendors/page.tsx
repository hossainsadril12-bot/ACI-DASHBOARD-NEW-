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
import { parseBillingParams, vendorStatement, type VendorView } from "@/lib/pages/billing";
import { billingHasReport, VENDOR_SUBLINE } from "@/server/download/builders/billing";
import { getMenuSources } from "@/components/shell/menu-sources";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { getActiveData } from "@/store/datasets";
import { BillingControls } from "../billing-controls";
import { VendorBody } from "./vendor-body";

// 5.2 Vendor Statement: one vendor's POs and bills from his Dashboard Media Final file, then every vendor. Read-only;
// viewers and the admin see the same page. Every figure comes from vendorStatement.

export const metadata: Metadata = { title: "Vendor Statement" };

type Search = Promise<Record<string, string | string[] | undefined>>;

const TITLE = "5.2 Vendor Statement";
const SUBLINE = VENDOR_SUBLINE;

// The FY and Vendor pickers list what is in the data, so the whole header streams with the body.
export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<><PageHeader title={TITLE} subtitle={SUBLINE} /><PageSkeleton label="Loading vendor statement" /></>}>
      <Vendors searchParams={searchParams} />
    </Suspense>
  );
}

function Header({ view, menu }: { view?: VendorView; menu?: ReactNode }) {
  return (
    <PageHeader title={TITLE} subtitle={SUBLINE}>
      <Suspense fallback={null}>
        <BusinessFilter label />
      </Suspense>
      {view && (
        <BillingControls path="/billing/vendors" fy={view.fy} fyOptions={view.fyOptions} vendors={view.vendors.map((v) => v.name)} vendor={view.vendor} />
      )}
      {menu}
    </PageHeader>
  );
}

async function Vendors({ searchParams }: { searchParams: Search }) {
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

  const view = vendorStatement({
    bl: active.data.bl, businessOf: catalog.businessOf, brandOf: catalog.brandOf, business: choice, params: parseBillingParams(sp),
  });
  return (
    <>
      <Header menu={billingHasReport(active) ? <DownloadMenu page="billing-vendors" sources={await getMenuSources("billing-vendors", {}, choice)} /> : undefined} view={view} />
      <VendorBody view={view} />
    </>
  );
}
