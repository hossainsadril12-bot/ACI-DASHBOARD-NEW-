import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { isAdmin } from "@/auth/admin";
import { NoDataYet } from "@/components/data/no-data-yet";
import { PageSkeleton } from "@/components/data/page-skeleton";
import { BusinessFilter, getBusinessChoice } from "@/components/shell/business-filter";
import { PageHeader } from "@/components/shell/page-header";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { fyStartOf } from "@/lib/manual/rules";
import { todayDhaka } from "@/lib/month";
import { OOH_SITES_KEY, type OohSite } from "@/lib/ooh/site";
import { oohView, parseOohParams } from "@/lib/pages/ooh";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { getActiveData } from "@/store/datasets";
import { OohBody } from "./ooh-body";

// 2.3 OOH Media Performance: billboard sites on the division map, cost spread by day, and OOH spend from the FY report.
// Read-only in this slice; every figure comes from oohView.

export const metadata: Metadata = { title: "OOH Media Performance" };
type Search = Promise<Record<string, string | string[] | undefined>>;
const TITLE = "2.3 OOH Media Performance";
const SUB = "Billboard sites, map and out-of-home spend · BDT Mn";

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<><PageHeader title={TITLE} subtitle={SUB} /><PageSkeleton label="Loading OOH sites" /></>}>
      <Ooh searchParams={searchParams} />
    </Suspense>
  );
}

function Header() {
  return (
    <PageHeader title={TITLE} subtitle={SUB}>
      <Suspense fallback={null}><BusinessFilter /></Suspense>
    </PageHeader>
  );
}

async function Ooh({ searchParams }: { searchParams: Search }) {
  await connection();
  const store = await getStore();
  const [sites, fy, catalog, choice, admin, sp] = await Promise.all([
    getActiveData<OohSite[]>(store, OOH_SITES_KEY), getActiveData<FyRow[]>(store, "fy"), getCatalog(store), getBusinessChoice(), isAdmin(), searchParams,
  ]);
  // No upload card for the master sheet in this slice (card null), so nobody gets an Upload button; viewers and the
  // admin see the same message.
  if (!sites) {
    return (<><Header /><NoDataYet fileName="Billboard master sheet" card={null} admin={false} note="Not uploaded yet. The master sheet upload is coming to this page." /></>);
  }
  const view = oohView({
    sites: sites.data, catalog, business: choice, fy: fy ? { rows: fy.data, fyStart: fyStartOf(fy, new Date()) } : null,
    params: parseOohParams(sp), today: todayDhaka(),
  });
  return (<><Header /><OohBody view={view} admin={admin} /></>);
}
