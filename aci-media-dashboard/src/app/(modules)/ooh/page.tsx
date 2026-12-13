import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { FileSpreadsheet } from "lucide-react";
import { isAdmin } from "@/auth/admin";
import { EmptyState } from "@/components/data/empty-state";
import { NoDataYet } from "@/components/data/no-data-yet";
import { PageSkeleton } from "@/components/data/page-skeleton";
import { BusinessFilter, getBusinessScope } from "@/components/shell/business-filter";
import { DownloadMenu } from "@/components/shell/download-menu";
import { PageHeader } from "@/components/shell/page-header";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { fyStartOf } from "@/lib/manual/rules";
import { todayDhaka } from "@/lib/month";
import { brandBusinessPairs } from "@/lib/ooh/business";
import { OOH_SITES_KEY, type OohSite } from "@/lib/ooh/site";
import { oohView, parseOohParams } from "@/lib/pages/ooh";
import { OOH_NAME, OOH_SUBTITLE } from "@/lib/pages/ooh-texts";
import { oohHasReport } from "@/server/download/builders/ooh";
import { getMenuSources } from "@/components/shell/menu-sources";
import { getCatalog } from "@/store/catalog";
import { getStore } from "@/store/client";
import { getActiveData } from "@/store/datasets";
import { OohAdminProvider, type OohAdminData } from "./admin/admin-context";
import { OohAdminDialogs } from "./admin/admin-dialogs";
import { OohAdminToolbar } from "./admin/toolbar";
import { OohBody } from "./ooh-body";

// 2.3 OOH Media Performance: billboard sites on the division map, cost spread by day, and OOH spend from the FY report.
// Every figure comes from oohView. The admin edits the sites here (upload, paste, add, edit, delete, photos).

export const metadata: Metadata = { title: OOH_NAME };
type Search = Promise<Record<string, string | string[] | undefined>>;
const TITLE = "2.3 " + OOH_NAME;
const SUB = OOH_SUBTITLE;

export default function Page({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<><PageHeader title={TITLE} subtitle={SUB} /><PageSkeleton label="Loading OOH sites" /></>}>
      <Ooh searchParams={searchParams} />
    </Suspense>
  );
}

function Header({ menu }: { menu?: ReactNode }) {
  return (
    <PageHeader title={TITLE} subtitle={SUB}>
      <Suspense fallback={null}><BusinessFilter /></Suspense>
      {menu}
    </PageHeader>
  );
}

async function Ooh({ searchParams }: { searchParams: Search }) {
  await connection();
  const store = await getStore();
  const [sites, fy, catalog, choice, admin, sp] = await Promise.all([
    getActiveData<OohSite[]>(store, OOH_SITES_KEY), getActiveData<FyRow[]>(store, "fy"), getCatalog(store), getBusinessScope(), isAdmin(), searchParams,
  ]);
  // Only the admin's page carries the editing data: the version to check writes against, the businesses a new brand can
  // go under, slice A's brand → business lookup, and the stored sites at full precision for the edit form.
  const edit: OohAdminData | undefined = admin ? {
    baseVersionId: sites?.versionId ?? null,
    businesses: catalog.businesses.filter((b) => !b.hidden).map((b) => ({ slug: b.slug, name: b.name })),
    brandBusiness: brandBusinessPairs(catalog),
    sites: sites?.data ?? [],
  } : undefined;
  if (!sites && !edit) {
    return (<><Header /><NoDataYet fileName="Billboard master sheet" card={null} admin={false} note="Not uploaded yet. The admin uploads it on this page." /></>);
  }
  // The admin's empty page offers the same Upload master sheet dialog (no version yet), or one site by hand.
  const body = !sites ? (
    <EmptyState icon={FileSpreadsheet} title="No data yet" message="This page needs the Billboard master sheet file.">
      <OohAdminToolbar empty />
    </EmptyState>
  ) : (
    <OohBody view={oohView({
      sites: sites.data, catalog, business: choice, fy: fy ? { rows: fy.data, fyStart: fyStartOf(fy, new Date()) } : null,
      params: parseOohParams(sp), today: todayDhaka(),
    })} />
  );
  // One admin provider and one dialog slot, in the same place whether the page is empty or full: the refresh after the
  // first Add swaps the body but keeps the open dialog, so Add still turns into Edit for the new site.
  return (
    <>
      <Header menu={oohHasReport(sites) ? <DownloadMenu page="ooh" sources={await getMenuSources("ooh", {}, choice)} /> : undefined} />
      <OohAdminProvider data={edit ?? null}>
        {body}
        <OohAdminDialogs />
      </OohAdminProvider>
    </>
  );
}
