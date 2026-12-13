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
import { billingSheet, parseSheetParams, type SheetView } from "@/lib/pages/billing";
import { sheetHasReport, SHEET_SUBLINE } from "@/server/download/builders/billing";
import { getMenuSources } from "@/components/shell/menu-sources";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { getActiveData } from "@/store/datasets";
import { BillingControls } from "../billing-controls";
import { SheetBody } from "./sheet-body";

// 5.3 Media Billing Data Sheet: every line and column of his Dashboard Media Final "Master" sheet, as it is. Read-only;
// viewers and the admin see the same page. Every cell comes from billingSheet.

export const metadata: Metadata = { title: "Media Billing Data Sheet" };

type Search = Promise<Record<string, string | string[] | undefined>>;

const TITLE = "5.3 Media Billing Data Sheet";
const SUBLINE = SHEET_SUBLINE;

// The FY picker lists the FYs in the data, so the whole header streams with the body.
export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<><PageHeader title={TITLE} subtitle={SUBLINE} /><PageSkeleton label="Loading billing data sheet" /></>}>
      <Sheet searchParams={searchParams} />
    </Suspense>
  );
}

function Header({ view, menu }: { view?: SheetView; menu?: ReactNode }) {
  return (
    <PageHeader title={TITLE} subtitle={SUBLINE}>
      <Suspense fallback={null}>
        <BusinessFilter label />
      </Suspense>
      {view && (
        <BillingControls path="/billing/sheet" fy={view.fy} fyOptions={view.fyOptions} keep={[["q", view.q], ["unbilled", view.unbilled ? "1" : ""]]} />
      )}
      {menu}
    </PageHeader>
  );
}

async function Sheet({ searchParams }: { searchParams: Search }) {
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

  const view = billingSheet({
    br: active.data.br, businessOf: catalog.businessOf, brandOf: catalog.brandOf, business: choice, params: parseSheetParams(sp),
  });
  return (
    <>
      <Header menu={sheetHasReport(active) ? <DownloadMenu page="billing-sheet" sources={await getMenuSources("billing-sheet", {}, choice)} /> : undefined} view={view} />
      <SheetBody view={view} />
    </>
  );
}
