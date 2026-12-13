import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { isAdmin } from "@/auth/admin";
import { NoDataYet } from "@/components/data/no-data-yet";
import { PageSkeleton } from "@/components/data/page-skeleton";
import { BusinessFilter, getBusinessScope } from "@/components/shell/business-filter";
import { DownloadMenu } from "@/components/shell/download-menu";
import { PageHeader } from "@/components/shell/page-header";
import type { BillboardData } from "@/lib/ingest/readers/billboard";
import { oohBills, oohSubline, parseOohParams, type OohView } from "@/lib/pages/ooh-bills";
import { oohBillsHasReport } from "@/server/download/builders/ooh-bills";
import { getMenuSources } from "@/components/shell/menu-sources";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { getActiveData } from "@/store/datasets";
import { BillingControls } from "../billing-controls";
import { OohBody } from "./ooh-body";

// 5.4 OOH Media Bill Details: his Billboard Billing Status file, or its Manual Entry edits. Read-only; viewers and the
// admin see the same page (editing stays in 6.2). Every figure comes from oohBills; the "status as of" date is the
// active version's date.

export const metadata: Metadata = { title: "OOH Media Bill Details" };

type Search = Promise<Record<string, string | string[] | undefined>>;

const TITLE = "5.4 OOH Media Bill Details";

// The FY picker lists the FYs in the data and the subline has the version date, so the whole header streams with the body.
export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<><PageHeader title={TITLE} subtitle={oohSubline(null)} /><PageSkeleton label="Loading OOH bills" /></>}>
      <Ooh searchParams={searchParams} />
    </Suspense>
  );
}

function Header({ view, asOf, menu }: { view?: OohView; asOf?: Date; menu?: ReactNode }) {
  return (
    <PageHeader title={TITLE} subtitle={oohSubline(asOf ?? null)}>
      <Suspense fallback={null}>
        <BusinessFilter label />
      </Suspense>
      {view && (
        <BillingControls path="/billing/ooh" fy={view.fy} fyOptions={view.fyOptions} fyLabel="Financial year (by submit date)"
          keep={[["q", view.q], ["status", view.status === "all" ? "" : view.status]]} />
      )}
      {menu}
    </PageHeader>
  );
}

async function Ooh({ searchParams }: { searchParams: Search }) {
  await connection();
  const store = await getStore();
  const [active, catalog, choice, admin, sp] = await Promise.all([
    getActiveData<BillboardData>(store, "billboard"), getCatalog(store), getBusinessScope(), isAdmin(), searchParams,
  ]);

  if (!active) {
    return (
      <>
        <Header />
        <NoDataYet fileName="Billboard Billing Status" card="billboard" admin={admin} />
      </>
    );
  }

  const view = oohBills({
    data: active.data, businessOf: catalog.businessOf, brandOf: catalog.brandOf, business: choice, params: parseOohParams(sp),
  });
  return (
    <>
      <Header menu={oohBillsHasReport(active) ? <DownloadMenu page="billing-ooh" sources={await getMenuSources("billing-ooh", {}, choice)} /> : undefined} view={view} asOf={active.createdAt} />
      <OohBody view={view} />
    </>
  );
}
