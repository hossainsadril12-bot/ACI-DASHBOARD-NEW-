import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const M = "src/app/(modules)/";

describe("Delta Navy final review fixes (source class pins)", () => {
  it.each([
    M + "plan/budget-panel.tsx",
    M + "plan/plan-board.tsx",
    M + "ooh/ooh-pills.tsx",
    M + "atl/overview.tsx",
    "src/components/data/filter-bar.tsx",
    "src/components/shell/theme-toggle.tsx",
  ])("%s has no pill shape", (f) => {
    expect(read(f)).not.toContain("rounded-full");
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
});
