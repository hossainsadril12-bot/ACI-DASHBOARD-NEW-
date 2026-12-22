import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CampaignView } from "@/lib/plan";
import { currentAddress, liveRender } from "@/lib/test-support/live-render";
import { PlanBoard } from "./plan-board";

// Quick actions > New campaign pushes /plan?new=campaign. From Plan itself, or from a recently visited Plan, Next.js
// keeps the board mounted, so the board must act on the parameter each time it arrives, not only when it first mounts.

type DialogProps = { open: boolean; campaign: CampaignView | null; onOpenChange: (open: boolean) => void };
const h = vi.hoisted(() => ({ dialog: undefined as unknown as { form: number; props: DialogProps }, forms: 0 }));
vi.mock("next/navigation", async () => ({ useSearchParams: (await import("@/lib/test-support/live-render")).useSearchParams }));
vi.mock("next/link", () => ({ default: ({ children }: { children?: React.ReactNode }) => <span>{children}</span> }));
vi.mock("@/components/ui/button", async (o) => ({ ...(await o<typeof import("@/components/ui/button")>()), Button: ({ children }: { children?: React.ReactNode }) => <b>{children}</b> }));
vi.mock("./campaign-dialog", () => ({
  CampaignDialog: (props: DialogProps) => {
    const [form] = useState(() => ++h.forms); // a new number means a freshly mounted form
    h.dialog = { form, props };
    return null;
  },
}));

const campaign: CampaignView = {
  id: 7, brandId: 1, brandName: "Savlon", name: "Puja", startDate: "2026-10-01", endDate: "2026-10-31", status: "planned", notes: null,
  updatedAt: "2026-10-01T00:00:00.000Z", total: 0, lines: [],
};
let live: Awaited<ReturnType<typeof liveRender>>;
/** A test may change `props` and draw again, as new data for the same mounted board. */
const board = async (at: string, props: { admin?: boolean; brands?: { id: number; name: string }[] } = {}) => {
  live = await liveRender(at, () => (
    <PlanBoard view="timeline" month="2026-10" today="2026-10-15" brands={props.brands ?? [{ id: 1, name: "Savlon" }]} campaigns={[campaign]} admin={props.admin ?? true} />
  ));
};
const shown = () => h.dialog && { open: h.dialog.props.open, editing: h.dialog.props.campaign };
const close = () => act(async () => h.dialog.props.onOpenChange(false));
const EMPTY_OPEN = { open: true, editing: null };

beforeEach(() => { h.dialog = undefined as never; });
afterEach(async () => { await live.unmount(); });

describe("New campaign, asked for by the address", () => {
  it("opens the empty dialog on a first load and takes only that parameter out of the address", async () => {
    await board("/plan?month=2026-10&new=campaign");
    expect(shown()).toEqual(EMPTY_OPEN);
    expect(currentAddress()).toBe("/plan?month=2026-10");
  });

  it("does nothing without the parameter, or with another value", async () => {
    await board("/plan?new=bill");
    expect(shown()).toEqual({ open: false, editing: null });
  });

  it("opens it when the parameter arrives on a board already on screen", async () => {
    await board("/plan");
    expect(shown()).toMatchObject({ open: false });
    await live.go("/plan?new=campaign");
    expect(shown()).toEqual(EMPTY_OPEN);
    expect(currentAddress()).toBe("/plan");
  });

  it("opens it again after it was closed, every time, and stays closed in between", async () => {
    await board("/plan?new=campaign");
    for (let i = 0; i < 2; i++) {
      await close();
      await live.draw(); // new data for the page does not open it
      expect(shown()).toMatchObject({ open: false });
      await live.go("/plan?new=campaign");
      expect(shown()).toEqual(EMPTY_OPEN);
      expect(currentAddress()).toBe("/plan");
    }
  });

  it("shows an empty, fresh form when it arrives while a campaign is being edited or a draft is open", async () => {
    await board("/plan");
    await live.click("Puja");
    expect(shown()).toEqual({ open: true, editing: campaign });
    const editing = h.dialog.form;
    await live.go("/plan?new=campaign");
    expect(shown()).toEqual(EMPTY_OPEN);
    const draft = h.dialog.form;
    expect(draft).not.toBe(editing);
    await live.go("/plan?new=campaign");
    expect(h.dialog.form).not.toBe(draft);
  });

  it("gives a non-admin no dialog, first or later, and still clears the parameter", async () => {
    const props = { admin: false };
    await board("/plan?new=campaign", props);
    await live.go("/plan?new=campaign");
    expect(shown()).toBeUndefined();
    expect(live.text()).not.toContain("Add campaign");
    expect(currentAddress()).toBe("/plan");
    props.admin = true; // signed in later: the old request is not waiting
    await live.draw();
    expect(shown()).toEqual({ open: false, editing: null });
  });

  it("with no brands keeps the empty state, and does not open later on its own", async () => {
    const props = { brands: [] as { id: number; name: string }[] };
    await board("/plan?new=campaign", props);
    expect(live.text()).toContain("No brands yet");
    expect(shown()).toBeUndefined();
    props.brands = [{ id: 1, name: "Savlon" }];
    await live.draw();
    expect(shown()).toEqual({ open: false, editing: null });
  });
});
