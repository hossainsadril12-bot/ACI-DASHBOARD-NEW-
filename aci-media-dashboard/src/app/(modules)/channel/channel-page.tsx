import { Suspense } from "react";
import { connection } from "next/server";
import { isAdmin } from "@/auth/admin";
import { EmptyState } from "@/components/data/empty-state";
import { NoDataYet } from "@/components/data/no-data-yet";
import { PageSkeleton } from "@/components/data/page-skeleton";
import { SegmentedLinks } from "@/components/data/segmented";
import { StatCard, StatGrid } from "@/components/data/stat-card";
import { DownloadMenu } from "@/components/shell/download-menu";
import { PageHeader } from "@/components/shell/page-header";
import type { ChannelData } from "@/lib/ingest/readers/channel";
import { fyStartOf } from "@/lib/manual/rules";
import {
  CHANNEL_PAGES, changeNote, channelSubline, channelView, parseRowsParam, spanNote, topNote, ZERO, type ChannelKey, type ChannelView,
} from "@/lib/pages/channel";
import { formatMn } from "@/lib/pages/fy-spend";
import { CHANNEL_PAGE_ID, channelHasReport } from "@/server/download/builders/channel";
import { pageSources } from "@/server/download/sources";
import { getStore } from "@/store/client";
import { getActiveData } from "@/store/datasets";
import { ChannelCharts } from "./channel-charts";
import { ChannelTable } from "./channel-table";

// 4.1 to 4.3 Channel Wise Spend: one layout for the three sheets of the Channel Cost file. No Business filter (PRD).

export type Search = Promise<Record<string, string | string[] | undefined>>;

const titleOf = (key: ChannelKey) => `${CHANNEL_PAGES[key].code} ${CHANNEL_PAGES[key].title}`;

export function ChannelPage({ sheetKey, searchParams }: { sheetKey: ChannelKey; searchParams: Search }) {
  return (
    <Suspense fallback={<><PageHeader title={titleOf(sheetKey)} /><PageSkeleton label={`Loading ${CHANNEL_PAGES[sheetKey].title}`} /></>}>
      <Channel sheetKey={sheetKey} searchParams={searchParams} />
    </Suspense>
  );
}

async function Channel({ sheetKey, searchParams }: { sheetKey: ChannelKey; searchParams: Search }) {
  await connection();
  const store = await getStore();
  const [active, admin, sp] = await Promise.all([getActiveData<ChannelData>(store, "channel"), isAdmin(), searchParams]);

  if (!active) {
    return (
      <>
        <PageHeader title={titleOf(sheetKey)} />
        <NoDataYet fileName="Channel Cost" card="channel" admin={admin} />
      </>
    );
  }

  const rows = parseRowsParam(sp.rows);
  const view = channelView({ sheet: active.data[sheetKey] ?? { rows: [], notes: [] }, fyStart: fyStartOf(active, new Date()), rows });

  return (
    <>
      <PageHeader title={titleOf(sheetKey)} subtitle={channelSubline(sheetKey, view.fyLabel, active.createdAt)}>
        {!view.empty && <RowsSwitch sheetKey={sheetKey} view={view} rows={rows} />}
        {channelHasReport(view) && <DownloadMenu page={CHANNEL_PAGE_ID[sheetKey]} sources={await pageSources(store, CHANNEL_PAGE_ID[sheetKey], {})} />}
      </PageHeader>
      <ChannelBody sheetKey={sheetKey} view={view} />
    </>
  );
}

/** "All (35)" | "With spend (24)", kept in the address as rows=spend. */
export function RowsSwitch({ sheetKey, view, rows }: { sheetKey: ChannelKey; view: ChannelView; rows: "all" | "spend" }) {
  const href = CHANNEL_PAGES[sheetKey].href;
  return (
    // 40px touch targets, and the buttons scroll on their own on a phone, as on 3.2.
    <div className="max-w-full overflow-x-auto [&_a]:h-10">
      <SegmentedLinks
        label="Rows shown"
        value={rows}
        items={[
          { key: "all", label: `All (${view.listed})`, href },
          { key: "spend", label: `With spend (${view.withSpend})`, href: `${href}?rows=spend` },
        ]}
      />
    </div>
  );
}

/** Cards, charts and the table for one sheet; the empty state when the sheet has no rows. */
export function ChannelBody({ sheetKey, view }: { sheetKey: ChannelKey; view: ChannelView }) {
  const page = CHANNEL_PAGES[sheetKey];
  if (view.empty) return <EmptyState title={`No ${page.plural.toLowerCase()} in the Channel Cost file yet.`} />;
  const { cards } = view;
  return (
    <div className="space-y-6">
      <StatGrid>
        <StatCard label="FY spend to date" testId="ch-card-fytd" value={<Amount n={cards.fytd} />} note={<Wrap>{spanNote(view)}</Wrap>} />
        <StatCard
          label={view.lastLabel ? `${view.lastLabel} spend` : "Last month spend"}
          testId="ch-card-last"
          value={<Amount n={cards.last ?? 0} />}
          note={changeNote(view) ? <Wrap>{changeNote(view)}</Wrap> : undefined}
        />
        <StatCard label={`${page.plural} with spend`} testId="ch-card-count" value={view.withSpend} note={<Wrap>{`of ${view.listed} listed`}</Wrap>} />
        <StatCard
          label={`Top ${page.noun.toLowerCase()}`}
          testId="ch-card-top"
          value={cards.top ? <span title={cards.top.name} className="block text-base leading-snug break-words whitespace-normal md:text-lg">{cards.top.name}</span> : ZERO}
          note={cards.top ? <Wrap>{topNote(cards.top)}</Wrap> : undefined}
        />
      </StatGrid>
      <ChannelCharts view={view} noun={page.noun} />
      <ChannelTable view={view} noun={page.noun} />
    </div>
  );
}

/** Card notes wrap instead of cutting off on a phone, where the cards are two to a row. */
function Wrap({ children }: { children: string }) {
  return <span className="whitespace-normal">{children}</span>;
}

/** formatMn's text, with the unit set smaller so the figure stays on one line in a phone-width card. */
function Amount({ n }: { n: number }) {
  const [figure, ...unit] = formatMn(n).split(" ");
  return (
    <>
      {figure} <span className="text-sm font-medium text-muted-foreground">{unit.join(" ")}</span>
    </>
  );
}
