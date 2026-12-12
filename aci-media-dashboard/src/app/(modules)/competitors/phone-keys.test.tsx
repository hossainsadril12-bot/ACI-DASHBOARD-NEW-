import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import type { CompetitorAdView, CompetitorMediaView, SourceRow, YoutubeView } from "@/server/competitors";
import { Dialog } from "@/components/ui/dialog";
import { phoneKeysAt, phoneKeysIn } from "@/lib/test-support/phone-keys";
import { AdLog } from "./ad-log";
import { MediaEntries } from "./media-entries";
import CompetitorsPage from "./page";
import { SourcesTable } from "./sources-table";
import { SnapshotForm, YoutubeSnapshot } from "./youtube-snapshot";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...p }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    <a href={href} data-prefetch={String(prefetch)} {...p}>{children}</a>,
}));
vi.mock("./actions", () => Object.fromEntries(
  ["saveMediaAction", "deleteMediaAction", "saveAdAction", "deleteAdAction", "saveYoutubeAction", "setOwnerAction"].map((name) => [name, vi.fn()]),
));
// The page's other parts are not tables (and the filter bar is an old page's, left as it is).
vi.mock("@/components/data/filter-bar", () => ({ FilterBar: () => null }));
vi.mock("@/components/data/remember-view", () => ({ RememberView: () => null }));
vi.mock("@/components/data/upload-panel", () => ({ UploadPanel: () => null }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/server/master-data", () => ({
  listBrandsWithRivals: async () => [{ id: 1, name: "Savlon", active: true, rivals: [{ id: 2, name: "Dettol" }] }],
}));
const { MEDIA, empty } = vi.hoisted(() => {
  const MEDIA = ["TV", "Press", "Radio"] as const;
  return { MEDIA, empty: Object.fromEntries(MEDIA.map((m) => [m, { spend: 0, spots: 0 }])) };
});
vi.mock("@/server/competitors", () => ({
  MEDIA_TYPES: MEDIA,
  STALE_DAYS: 45,
  competitorOverview: async () => [
    { key: "own", rivalId: null, name: "Savlon", isOwn: true, spend: 0, spots: 0, shareOfVoice: null, byMedia: empty },
    { key: "rival-2", rivalId: 2, name: "Dettol", isOwn: false, spend: 0, spots: 0, shareOfVoice: null, byMedia: empty },
  ],
  listCompetitorMedia: async () => [],
  listCompetitorAds: async () => [],
  listYoutube: async () => [],
  listSources: async () => [],
}));

// Phone cards (under 640 px): the columns each competitor table shows on the card face, by column index (0 is the title).

const MEDIA_ROW = { id: 1, subjectName: "Dettol", isOwn: false, rivalId: 2, media: "TV", spend: 1000, spots: 3, shareOfVoice: 40, source: "manual" } as unknown as CompetitorMediaView;
const AD = { id: 1, rivalId: 2, rivalName: "Dettol", platform: "Meta", startedOn: "2026-11-01", hook: "Clean hands", cta: "Shop", visualStyle: "Bright", tone: "Warm", adUrl: "https://example.com/ad" } as unknown as CompetitorAdView;
const SOURCE = { key: "tv", label: "TV monitoring", ownerName: null, lastUpdatedAt: null, stale: true, daysSince: null } as unknown as SourceRow;
const YT = { key: "own", rivalId: null, name: "Savlon", isOwn: true, subscribers: 100, subscriberChange: 5, totalViews: 1000, videos: 10, latestUploadOn: "2026-11-30" } as unknown as YoutubeView;

describe("competitor phone keys", () => {
  it("spend and spots by media: every media and the total under the name", async () => {
    const { prelude } = await prerender(<CompetitorsPage searchParams={Promise.resolve({ month: "2026-11" })} />);
    expect(phoneKeysAt(await new Response(prelude).text(), "media-by-subject")).toBe("1,2,3,4");
  });
  it("TV, Press and Radio rows: media, spend, spots, share of voice and the actions", () => {
    const h = renderToStaticMarkup(<MediaEntries brandId={1} month="2026-11" rows={[MEDIA_ROW]} subjects={[{ rivalId: null, name: "Savlon" }]} />);
    expect(phoneKeysAt(h, "competitor-media-entries")).toBe("1,2,3,4,6");
  });
  it("ad log: platform, started, hook, link and the actions", () => {
    const h = renderToStaticMarkup(<AdLog brandId={1} rows={[AD]} rivals={[{ id: 2, name: "Dettol" }]} />);
    expect(phoneKeysAt(h, "ad-log")).toBe("1,2,3,6,7");
  });
  it("sources: owner, last updated and status", () => {
    expect(phoneKeysAt(renderToStaticMarkup(<SourcesTable rows={[SOURCE]} staleDays={45} />), "sources-table")).toBe("1,2,3");
  });
  it("YouTube snapshot: every figure and the latest upload", () => {
    expect(phoneKeysAt(renderToStaticMarkup(<YoutubeSnapshot brandId={1} month="2026-11" rows={[YT]} />), "youtube-snapshot")).toBe("1,2,3,4,5");
  });
  it("the snapshot form is an edit table: every input on the card, its rows shared TableRows with no row line", () => {
    const h = renderToStaticMarkup(<Dialog open><SnapshotForm brandId={1} month="2026-11" rows={[YT]} onDone={() => {}} /></Dialog>);
    expect(phoneKeysIn(h)).toEqual(["all"]);
    const rows = [...h.matchAll(/<tr\b[^>]*>/g)].map((m) => m[0]);
    expect(rows, "a header row and one channel row").toHaveLength(2);
    for (const r of rows) {
      expect(r).toContain('data-slot="table-row"');
      const cls = r.match(/class="([^"]*)"/)![1].split(" ");
      expect(cls).toContain("border-b-0");
      expect(cls).not.toContain("border-b");
    }
  });
});
