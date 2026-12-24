import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CHANNEL_COLORS } from "@/lib/channel-colors";
import { PLAN_CHANNELS, type CampaignView } from "@/lib/plan";
import { List, PlanBoard } from "./plan-board";

// ?new=campaign has its own tests (new-campaign.test.tsx); here the address has no parameters.
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
// The dialog pulls in the server actions; the board only needs to know whether it is there.
vi.mock("./campaign-dialog", () => ({ CampaignDialog: () => <div data-testid="campaign-dialog" /> }));

const campaign = (id: number): CampaignView => ({
  id, brandId: 1, brandName: "Savlon", name: `Campaign ${id}`, startDate: "2026-10-01", endDate: "2026-10-31",
  status: "planned", notes: null, updatedAt: "2026-10-01T20:00:00.000Z", total: 1_000_000, lines: [],
});

describe("plan list", () => {
  it("pads its bordered box like a card, so the search toolbar does not touch the border", () => {
    const html = renderToStaticMarkup(<List campaigns={Array.from({ length: 9 }, (_, i) => campaign(i + 1))} onSelect={() => {}} />);
    const box = /<div[^>]*data-testid="plan-list"[^>]*>|<div[^>]*class="([^"]*)"[^>]*data-testid="plan-list"/.exec(html)!;
    const classes = (/class="([^"]*)"/.exec(box[0])?.[1] ?? "").split(" ");
    expect(classes).toEqual(expect.arrayContaining(["border", "p-5"]));
    expect(html).toMatch(/<input[^>]*type="search"/);
  });

  it("ends with the day each campaign was last updated, in Dhaka, and has no Source column", () => {
    const html = renderToStaticMarkup(<List campaigns={[campaign(1)]} />);
    expect([...html.matchAll(/<th\b[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]).slice(0, 7))
      .toEqual(["Brand", "Campaign", "Dates", "Status", "Channels", "Planned (M)", "Updated"]);
    expect(html).toMatch(/>2 Oct 2026<\/td>/);
  });
});

describe("plan board with no brand to show", () => {
  const empty = (admin: boolean) => renderToStaticMarkup(
    <PlanBoard view="timeline" month="2026-10" today="2026-10-15" brands={[]} campaigns={[]} admin={admin} />,
  );

  it("sends the admin to Businesses & Brands", () => {
    const html = empty(true);
    expect(html).toContain("No brands yet");
    expect(html).toMatch(/<a[^>]*href="\/businesses"[^>]*>Open Businesses &amp; Brands<\/a>/);
    expect(html).not.toContain("old-settings");
  });

  it("gives a visitor no link", () => {
    const html = empty(false);
    expect(html).toContain("No brands yet");
    expect(html).not.toContain("<a");
  });
});

describe("plan board: only the admin edits", () => {
  const board = (admin: boolean, view: "timeline" | "calendar" = "timeline", visitor = !admin) => renderToStaticMarkup(
    <PlanBoard view={view} month="2026-10" today="2026-10-15" brands={[{ id: 1, name: "Savlon" }]}
      campaigns={[campaign(1)]} admin={admin} visitor={visitor} />,
  );

  it("names every channel in the legend, each with its own colour", () => {
    const legend = board(false).split('aria-label="Channel colours"')[1].split("</ul>")[0];
    for (const c of PLAN_CHANNELS) {
      expect(legend).toContain(c.name);
      expect(legend).toContain(CHANNEL_COLORS[c.code]);
    }
  });

  it("the admin's bars and calendar entries are 44 px high on a phone", () => {
    expect(board(true)).toContain("max-sm:[--lane:50px]"); // a bar is its lane less 6 px
    expect(board(false)).not.toContain("max-sm:[--lane:50px]");
    expect(board(true, "calendar")).toMatch(/<button[^>]*class="[^"]*max-sm:min-h-11/);
  });

  it("no text is under 12 px on a phone: every 11 px text grows there", () => {
    const four = [1, 2, 3, 4].map(campaign); // a fourth campaign on a day draws the "+1 more" line
    for (const view of ["timeline", "calendar"] as const) {
      const html = renderToStaticMarkup(
        <PlanBoard view={view} month="2026-10" today="2026-10-15" brands={[{ id: 1, name: "Savlon" }]} campaigns={four} admin />,
      );
      if (view === "calendar") expect(html).toContain("more</p>");
      const small = [...html.matchAll(/class="([^"]*)"/g)].map((m) => m[1].split(" ")).filter((c) => c.includes("text-[11px]"));
      expect(small.length, view).toBeGreaterThan(0);
      for (const classes of small) expect(classes, view).toContain("max-sm:text-xs");
    }
  });

  it("a visitor sees the sign-in notice and reads the bars; no Add campaign, no dialog, no clickable bar", () => {
    const html = board(false);
    expect(html).toContain("Only the admin can edit the plan. Sign in to edit.");
    expect(html).toContain('href="/sign-in"');
    expect(html).not.toContain("Add campaign");
    expect(html).not.toContain('data-testid="campaign-dialog"');
    expect(html).toContain("Campaign 1");
    expect(html).not.toMatch(/<button[^>]*>Campaign 1<\/button>/);
  });

  it("a signed-in person who is not the admin is told so, with no Sign in that cannot help them", () => {
    const html = board(false, "timeline", false);
    expect(html).toContain(">Only the admin can edit the plan.<");
    expect(html).not.toContain("Sign in");
    expect(html).not.toContain('href="/sign-in"');
    expect(html).not.toContain("Add campaign");
  });

  it("the admin gets Add campaign, the dialog and bars that open their campaign; no notice", () => {
    const html = board(true);
    expect(html).toContain("Add campaign");
    expect(html).toContain('data-testid="campaign-dialog"');
    expect(html).toMatch(/<button[^>]*>Campaign 1<\/button>/);
    expect(html).not.toContain("Only the admin can edit the plan");
  });

  it("a visitor's list rows are plain rows, not clickable", () => {
    const html = renderToStaticMarkup(<List campaigns={[campaign(1)]} />);
    expect(html).not.toMatch(/<tr[^>]*cursor-pointer/);
  });
});
