import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const M = "src/app/(modules)/";

describe("Delta Navy final review fixes (source class pins)", () => {
  it.each([
    M + "billing/bills-table.tsx",
    M + "billing/chips.tsx",
    M + "billing/page.tsx",
    M + "uploads/page.tsx",
    M + "plan/budget-panel.tsx",
    M + "plan/plan-board.tsx",
    M + "ooh/ooh-pills.tsx",
    M + "atl/overview.tsx",
    M + "competitors/sources-table.tsx",
    "src/components/data/filter-bar.tsx",
    "src/components/data/row-actions.tsx",
    "src/components/data/upload-panel.tsx",
    "src/components/shell/theme-toggle.tsx",
  ])("%s has no pill shape", (f) => {
    expect(read(f)).not.toContain("rounded-full");
  });

  it("billing page search and status select are 40px, 8px corners", () => {
    const s = read(M + "billing/page.tsx");
    expect(s).not.toContain("h-9 ");
    // the selects are the design-system FormSelect: 40px by default, so no size="sm" and no hand-made field class
    expect(s).toContain('<FormSelect name="status"');
    expect(s).not.toContain('size="sm"');
    expect(s).not.toContain("<select");
  });

  it("ATL focus bar is navy foreground, aci stays emerald", () => {
    const s = read(M + "atl/atl-charts.tsx");
    expect(s).toMatch(/focus: "bg-foreground", aci: "bg-emerald-600"/);
  });

  it("inactive default tabs use muted-foreground", () => {
    expect(read("src/components/ui/tabs.tsx")).not.toContain("text-foreground/60");
  });

  it("input and textarea keep 16px on phones", () => {
    expect(read("src/components/ui/input.tsx")).toContain("text-base md:text-sm");
    expect(read("src/components/ui/textarea.tsx")).toContain("text-base md:text-sm");
  });

  it("skeletons use 8px corners", () => {
    expect(read("src/components/data/page-skeleton.tsx")).not.toContain("rounded-xl");
    expect(read(M + "settings/skeletons.tsx")).not.toContain("rounded-xl");
  });

  it.each(["competitors/media-entries.tsx", "digital/digital-entries.tsx", "performance/performance-results.tsx", "spend/spend-entries.tsx"])(
    "%s Uploaded pill has a dark pair",
    (f) => {
      expect(read(M + f)).toContain("bg-gray-100 text-gray-700 dark:bg-muted dark:text-muted-foreground");
    },
  );
});
