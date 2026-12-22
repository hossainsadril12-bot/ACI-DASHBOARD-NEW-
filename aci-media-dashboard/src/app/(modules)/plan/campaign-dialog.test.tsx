import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Dialog } from "@/components/ui/dialog";
import { PLAN_CHANNELS, type CampaignView } from "@/lib/plan";
import { renderSpied } from "@/lib/test-support/form-select-spy";
import { CampaignForm, freeChannel } from "./campaign-dialog";

vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule());
vi.mock("./actions", () => ({ saveCampaignAction: async () => ({ error: null }), deleteCampaignAction: async () => ({ error: null }) }));

const campaign = (channels: number): CampaignView => ({
  id: 1, brandId: 2, brandName: "Savlon", name: "Puja", startDate: "2026-10-01", endDate: "2026-10-31", status: "live", notes: null,
  updatedAt: "2026-10-01T00:00:00.000Z", total: 0, lines: PLAN_CHANNELS.slice(0, channels).map((c) => ({ ...c, plannedAmount: 1000 })),
});
const form = (c: CampaignView | null) => renderSpied(() => renderToStaticMarkup(
  <Dialog open><CampaignForm campaign={c} brands={[{ id: 2, name: "Savlon" }]} defaultStart="2026-10-05" onDone={() => {}} /></Dialog>,
));
const addChannel = (html: string) => html.match(/<button[^>]*>Add channel<\/button>/)![0];

describe("campaign form", () => {
  it("offers the eight fixed channels by code; a new campaign starts on the first", () => {
    const r = form(null);
    expect(r.options("Channel 1")).toEqual(PLAN_CHANNELS.map((c) => [c.code, c.name]));
    expect(r.props("Channel 1").value).toBe("TV");
  });

  it("opens a campaign with its own channels and amounts", () => {
    const r = form(campaign(3));
    expect([1, 2, 3].map((n) => r.props(`Channel ${n}`).value)).toEqual(["TV", "PRESS", "RADIO"]);
    expect(r.html).toMatch(/<input[^>]*aria-label="Amount 3"[^>]*value="1000"/);
  });

  it("turns Add channel off when all eight channels are used", () => {
    expect(addChannel(form(campaign(7)).html)).not.toMatch(/\sdisabled=/);
    expect(addChannel(form(campaign(8)).html)).toMatch(/\sdisabled=/);
  });

  it("starts a new line on the first channel not used yet", () => {
    expect(freeChannel([])).toBe("TV");
    expect(freeChannel(["TV", "RADIO"])).toBe("PRESS");
    expect(freeChannel(PLAN_CHANNELS.map((c) => c.code))).toBeUndefined();
  });
});
