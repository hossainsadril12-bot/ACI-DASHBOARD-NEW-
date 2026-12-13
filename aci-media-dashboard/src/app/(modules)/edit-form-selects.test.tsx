import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { hiddenValue, renderSpied } from "@/lib/test-support/form-select-spy";
import { BrandPicks } from "./ooh/admin/brand-picks";
import { BillDialogForm } from "./data-entry/bill-dialog";
import { Dialog } from "@/components/ui/dialog";
import { BusinessSelect } from "./data-entry/file-controls";
import { BudgetPanel } from "./plan/budget-panel";

vi.mock("@/components/ui/form-select", async () => (await import("@/lib/test-support/form-select-spy")).spyModule());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }) }));
vi.mock("./data-entry/actions", () => ({ changeBillboardAction: async () => ({}) }));
vi.mock("./plan/actions", () => ({ saveCampaignAction: async () => ({}), deleteCampaignAction: async () => ({}), setBudgetAction: async () => undefined }));

const noop = () => {};
const BUSINESSES = [{ slug: "salt", name: "Salt" }, { slug: "soap", name: "Soap" }];

describe("brand picks (dense row)", () => {
  it("is a small select with the businesses and keeps the picked one", () => {
    const r = renderSpied(() => renderToStaticMarkup(
      <BrandPicks names={["Lux"]} businesses={BUSINESSES} picks={[{ name: "Lux", businessSlug: "soap" }]} onChange={noop} disabled={false} />,
    ));
    const p = r.props("Business for Lux");
    expect(p.size).toBe("sm");
    expect(p.value).toBe("soap");
    expect(r.options("Business for Lux")).toEqual([["", "Pick the business…"], ["salt", "Salt"], ["soap", "Soap"]]);
    expect(r.html).not.toContain("<select");
    expect(r.html).not.toContain("border-gray-300");
  });
});

describe("bill dialog selects", () => {
  const row = { sl: 1, v: "V", po: "", bill: "B1", poa: 0, ba: 0, diff: null, st: "", en: "", biz: "Salt", b: "", sb: "", pr: "", billc: "", chq: "", loc: "", status: "Finance/Audit", cm: "" };
  it("Business starts on the bill's business, with Not set first; Status lists the legend", () => {
    const r = renderSpied(() => renderToStaticMarkup(
      <Dialog open><BillDialogForm versionId={1} legend={["Finance/Audit", "Payment Done"]} businesses={BUSINESSES.map((b) => ({ ...b, brands: [] }))} row={row as never} onDone={noop} /></Dialog>,
    ));
    expect(r.options("Business")[0]).toEqual(["", "Not set"]);
    expect(r.props("Business").value).toBe("Salt");
    expect(r.options("Status").map(([v]) => v)).toEqual(["Finance/Audit", "Payment Done"]);
    expect(r.props("Status").value).toBe("Finance/Audit");
    expect(r.html).not.toContain("<select");
  });
});

describe("file controls", () => {
  it("BusinessSelect lists the businesses then New business…, and a pick sends the new name only for New business…", () => {
    const picks: unknown[] = [];
    const r = renderSpied(() => renderToStaticMarkup(
      <BusinessSelect label="Business for a.xlsx" newLabel="New" pick={{ value: "", newName: "x" }} businesses={BUSINESSES} disabled={false}
        onPick={(p) => picks.push(p)} onTyping={noop} onCommit={noop} />,
    ));
    expect(r.options("Business for a.xlsx").map(([v]) => v)).toEqual(["", "salt", "soap", expect.any(String)]);
    const p = r.props("Business for a.xlsx");
    p.onValueChange?.("salt");
    expect(picks[0]).toEqual({ value: "salt", newName: "" });
  });
});

describe("plan selects", () => {
  it("budget form submits brandId through its hidden input", () => {
    const rows = [{ brandId: 5, brandName: "Five", budget: null, planned: 0, actual: 0, pct: null, level: "ok", plannedOverBudget: false }];
    const r = renderSpied(() => renderToStaticMarkup(<BudgetPanel month="2026-10" rows={rows as never} admin />));
    expect(hiddenValue(r.html, "brandId")).toBe("5");
    expect(r.props("brandId").required).toBe(true);
  });

  it("a visitor reads the budget table without the Set budget form (setting a budget needs the admin)", () => {
    const html = renderToStaticMarkup(<BudgetPanel month="2026-10" rows={[] as never} />);
    expect(html).toContain('data-testid="budget-table"');
    expect(html).not.toContain("Set budget");
  });
});
