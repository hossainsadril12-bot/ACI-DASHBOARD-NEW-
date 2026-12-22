import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CampaignInput } from "@/lib/plan";
import { liveRender } from "@/lib/test-support/live-render";

// The form with its fields and buttons swapped for stand-ins that keep their latest props, so a test can type and press Save.

type InputProps = { "aria-label"?: string; value?: string; placeholder?: string; onChange?: (e: { target: { value: string } }) => void };
const h = vi.hoisted(() => ({
  inputs: {} as Record<string, InputProps>, buttons: {} as Record<string, () => void>,
  save: vi.fn<(id: number | null, input: CampaignInput) => Promise<{ error: null }>>(async () => ({ error: null })), success: vi.fn(), done: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: h.success } }));
vi.mock("./actions", () => ({ saveCampaignAction: h.save, deleteCampaignAction: vi.fn() }));
vi.mock("@/components/ui/form-select", () => ({ FormSelect: () => null }));
vi.mock("@/components/ui/input", () => ({ Input: (p: InputProps) => { h.inputs[p["aria-label"]!] = p; return null; } }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onClick }: { children?: ReactNode; onClick: () => void }) => { h.buttons[String(children)] = onClick; return null; },
}));
vi.mock("@/components/ui/dialog", () => {
  const Part = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return { Dialog: Part, DialogContent: Part, DialogFooter: Part, DialogHeader: Part, DialogTitle: Part };
});
const { CampaignForm } = await import("./campaign-dialog");

const REFUSAL = "Planned amounts must be whole taka, 0 or more";
let live: Awaited<ReturnType<typeof liveRender>>;
const type = (label: string, value: string) => act(async () => h.inputs[label].onChange!({ target: { value } }));
const press = (name: string) => act(async () => h.buttons[name]());

beforeEach(async () => {
  vi.clearAllMocks();
  live = await liveRender("/plan", () => <CampaignForm campaign={null} brands={[{ id: 2, name: "Savlon" }]} defaultStart="2026-10-05" onDone={h.done} />);
  await type("Campaign name", "Puja");
});
afterEach(async () => { await live.unmount(); });

describe("a campaign's planned amounts", () => {
  it.each(["5 lakh", "10,00,000 tk", "", "   ", "1.5", "-5"])("refuses %j: nothing is saved and the form stays as typed", async (typed) => {
    await type("Amount 1", typed);
    await press("Save campaign");
    expect(live.text()).toContain(REFUSAL);
    expect(h.save).not.toHaveBeenCalled();
    expect(h.success).not.toHaveBeenCalled();
    expect(h.done).not.toHaveBeenCalled();
    expect(h.inputs["Amount 1"].value).toBe(typed);
    expect(h.inputs["Campaign name"].value).toBe("Puja");
  });

  it.each([["0", 0], ["10,00,000", 1_000_000], [" 250 ", 250]])("saves %j as %i", async (typed, plannedAmount) => {
    await type("Amount 1", typed);
    await press("Save campaign");
    expect(h.save).toHaveBeenCalledExactlyOnceWith(null, expect.objectContaining({ name: "Puja", lines: [{ channel: "TV", plannedAmount }] }));
    expect(live.text()).not.toContain(REFUSAL);
    expect(h.done).toHaveBeenCalled();
  });

  it("saves after the amount is put right", async () => {
    await type("Amount 1", "5 lakh");
    await press("Save campaign");
    await type("Amount 1", "500000");
    await press("Save campaign");
    expect(h.save).toHaveBeenCalledTimes(1);
    expect(live.text()).not.toContain(REFUSAL);
  });

  it("totals only the valid amounts, and offers no amount as a hint", async () => {
    await type("Amount 1", "1,000,000");
    await press("Add channel");
    await type("Amount 2", "5 lakh");
    expect(live.text()).toContain("Total: 10,00,000 BDT (1.00M)");
    expect(h.inputs["Amount 1"].placeholder).toBeUndefined();
    await press("Save campaign");
    expect(h.save).not.toHaveBeenCalled();
  });
});
