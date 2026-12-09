import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { CampaignView } from "@/server/plan";
import { List } from "./plan-board";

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
