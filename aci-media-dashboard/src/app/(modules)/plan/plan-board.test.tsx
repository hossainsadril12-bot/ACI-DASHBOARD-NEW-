import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { CampaignView } from "@/server/plan";
import { List, PlanBoard } from "./plan-board";

// The dialog pulls in the server actions; the board only needs to know whether it is there.
vi.mock("./campaign-dialog", () => ({ CampaignDialog: () => <div data-testid="campaign-dialog" /> }));

const campaign = (id: number): CampaignView => ({
  id, brandId: 1, brandName: "Savlon", name: `Campaign ${id}`, startDate: "2026-10-01", endDate: "2026-10-31",
  status: "planned", notes: null, source: "manual", updatedAt: "2026-10-01T00:00:00Z", total: 1_000_000, lines: [],
});

describe("plan list", () => {
  it("pads its bordered box like a card, so the search toolbar does not touch the border", () => {
    const html = renderToStaticMarkup(<List campaigns={Array.from({ length: 9 }, (_, i) => campaign(i + 1))} onSelect={() => {}} />);
    const box = /<div[^>]*data-testid="plan-list"[^>]*>|<div[^>]*class="([^"]*)"[^>]*data-testid="plan-list"/.exec(html)!;
    const classes = (/class="([^"]*)"/.exec(box[0])?.[1] ?? "").split(" ");
    expect(classes).toEqual(expect.arrayContaining(["border", "p-5"]));
    expect(html).toMatch(/<input[^>]*type="search"/);
  });
});

describe("plan board: only the admin edits", () => {
  const board = (admin: boolean, autoOpen = false) => renderToStaticMarkup(
    <PlanBoard view="timeline" month="2026-10" today="2026-10-15" brands={[{ id: 1, name: "Savlon" }]} channels={[{ id: 1, name: "TV" }]}
      campaigns={[campaign(1)]} admin={admin} autoOpen={autoOpen} />,
  );

  it("a visitor sees the sign-in notice and reads the bars; no Add campaign, no dialog, no clickable bar", () => {
    const html = board(false, true);
    expect(html).toContain("Only the admin can edit the plan. Sign in to edit.");
    expect(html).toContain('href="/sign-in"');
    expect(html).not.toContain("Add campaign");
    expect(html).not.toContain('data-testid="campaign-dialog"');
    expect(html).toContain("Campaign 1");
    expect(html).not.toMatch(/<button[^>]*>Campaign 1<\/button>/);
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
