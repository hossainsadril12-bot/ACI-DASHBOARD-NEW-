import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { planStatus, type BudgetRow } from "@/lib/plan";
import { phoneKeysAt } from "@/lib/test-support/phone-keys";
import { BudgetPanel } from "./budget-panel";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));
vi.mock("./actions", () => ({ setBudgetAction: async () => ({ error: null }) }));

const row = (patch: Partial<BudgetRow> = {}): BudgetRow => ({
  brandId: 1, brandName: "Savlon Soap", budget: 1_000_000, reason: "Puja push", planned: 500_000, actual: 950_000,
  level: "orange", pct: 95, plannedOverBudget: false, ...patch,
});
const render = (rows: BudgetRow[], admin = false) => renderToStaticMarkup(<BudgetPanel month="2026-10" rows={rows} admin={admin} />);
const headings = (html: string) => [...html.matchAll(/<th\b[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
/** The text of each cell of the brand's row, in heading order. */
const cells = (html: string, brand = "Savlon Soap") => {
  const tr = html.slice(html.indexOf(`data-testid="budget-${brand}"`)).split("</tr>")[0];
  return [...tr.matchAll(/<td\b[^>]*data-slot="table-cell"[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, ""));
};

describe("budget panel", () => {
  it("shows the budget with its reason, the plan, the spend and the status", () => {
    const html = render([row()]);
    expect(headings(html).slice(0, 7)).toEqual(["Brand", "Budget (M)", "Reason", "Planned (M)", "Actual spend (M)", "Used", "Status"]);
    expect(cells(html)).toEqual(["Savlon Soap", "1.00", "Puja push", "0.50", "0.95", "95%", "Near limit"]);
  });

  // Spend against a budget of 1,000,000, with the level planStatus gives it: the percent never says more than the status.
  it.each([
    [580_000, "58%", "On track"], // 0.58 * 100 is 57.99999999999999
    [896_000, "89%", "On track"],
    [900_000, "90%", "Near limit"],
    [996_000, "99%", "Near limit"],
    [1_000_000, "100%", "Over budget"],
    [1_004_000, "100%", "Over budget"],
  ])("a spend of %i shows %s beside %s", (actual, used, status) => {
    expect(cells(render([row({ actual, ...planStatus(actual, 1_000_000) })])).slice(5)).toEqual([used, status]);
  });

  it("shows unknown spend as a dash and No spend data yet, never as 0", () => {
    expect(cells(render([row({ actual: null, pct: null, level: "no-spend" })]))).toEqual(["Savlon Soap", "1.00", "Puja push", "0.50", "–", "–", "No spend data yet"]);
  });

  it("shows a known spend of 0 as 0.00", () => {
    expect(cells(render([row({ actual: 0, pct: 0, level: "ok" })])).slice(4)).toEqual(["0.00", "0%", "On track"]);
  });

  it("shows dashes for a brand with no budget and no reason", () => {
    expect(cells(render([row({ budget: null, reason: null, pct: null, level: "no-budget" })]))).toEqual(["Savlon Soap", "–", "–", "0.50", "0.95", "–", "No budget set"]);
  });

  it("says where the figures come from", () => {
    expect(render([row()])).toContain(
      "Planned cost is split across months by campaign days. Actual spend comes from 3.2 FY Media Spend. Used % compares actual spend with budget.",
    );
  });

  it("keeps the status on the phone card's face; the reason sits behind Show all", () => {
    expect(phoneKeysAt(render([row()]), "budget-table")).toBe("1,3,4,5,6");
  });

  it("gives the admin the Set budget form, and a visitor none of it", () => {
    const admin = render([row()], true);
    for (const label of ["Budget brand", "Budget amount", "Budget reason"]) expect(admin).toContain(`aria-label="${label}"`);
    expect(admin).toMatch(/<button[^>]*type="submit"[^>]*>Set budget</);

    const visitor = render([row()]);
    expect(visitor).toContain("Savlon Soap");
    expect(visitor).not.toMatch(/<form\b|Budget brand|Budget amount|Budget reason|Set budget/);
  });
});
