import { describe, expect, it } from "vitest";
import { NAV_SECTIONS, PRD_PAGES, PRD_SECTIONS, activeHref, prdPage } from "./nav-items";

describe("PRD_SECTIONS", () => {
  it("follows the PRD numbering, 1 to 7, with 7.1 User Settings (per-person access, 13 Dec)", () => {
    expect(PRD_SECTIONS.map((s) => `${s.code} ${s.label}`)).toEqual([
      "1 Home", "2 Campaign Performance", "3 Media Spend", "4 Channel Wise Spend",
      "5 Billing & Statement", "6 Data Entry", "7 Settings",
    ]);
    expect(PRD_PAGES.map((p) => p.code)).toEqual([
      "1", "2.1", "2.2", "2.3", "2.4", "3.1", "3.2", "4.1", "4.2", "4.3",
      "5.1", "5.2", "5.3", "5.4", "6.1", "6.2", "6.3", "6.4", "7.1", "7.2", "7.3",
    ]);
    expect(prdPage("/settings/users")?.label).toBe("User Settings");
  });

  it("gives every page a unique route", () => {
    const hrefs = PRD_PAGES.map((p) => p.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(prdPage("/atl")?.label).toBe("ATL Media Performance");
    expect(prdPage("/data-entry?tab=manual")?.label).toBe("Manual Entry");
    expect(prdPage("/businesses")?.code).toBe("6.4");
  });

  it("names the ATL files without a fixed year", () => {
    expect(prdPage("/atl")?.files).toBe("the 13 ATL Dash Board files");
    for (const p of PRD_PAGES) expect(p.files ?? "", p.code).not.toMatch(/20\d\d Dash Board/);
  });

  it("names a file or a note on every unbuilt page", () => {
    for (const p of PRD_PAGES.filter((x) => !x.built)) expect(p.files ?? p.note, p.code).toBeTruthy();
  });

  it("marks every page built, 2.3 OOH Media Performance last", () => {
    expect(PRD_PAGES.filter((p) => p.built).map((p) => p.code)).toEqual(["1", "2.1", "2.2", "2.3", "2.4", "3.1", "3.2", "4.1", "4.2", "4.3", "5.1", "5.2", "5.3", "5.4", "6.1", "6.2", "6.3", "6.4", "7.1", "7.2", "7.3"]);
  });

  it("hides the Business filter on Channel Wise, Data Entry and Settings", () => {
    expect(PRD_PAGES.filter((p) => !p.businessFilter).map((p) => p.code)).toEqual([
      "4.1", "4.2", "4.3", "6.1", "6.2", "6.3", "6.4", "7.1", "7.2", "7.3",
    ]);
  });

  it("records that Home reads the ATL, Digital and FY spend data", () => {
    expect(prdPage("/")?.reads).toEqual(["atl", "digital", "fy"]);
    expect(PRD_PAGES.filter((p) => p.reads).map((p) => p.code)).toEqual(["1"]);
  });

  it("lists no removed page in the menu", () => {
    const hrefs = NAV_SECTIONS.flatMap((s) => s.pages.map((p) => p.href));
    expect(hrefs).toContain("/billing/overview"); // positive control
    for (const gone of ["/old-home", "/old-settings", "/performance", "/digital", "/competitors", "/spend", "/billing", "/uploads"]) expect(hrefs).not.toContain(gone);
  });
});

describe("activeHref", () => {
  it("matches Home only on /", () => {
    expect(activeHref("/", null)).toBe("/");
    expect(activeHref("/atl", null)).toBe("/atl");
  });
  it("uses the tab on Data Entry", () => {
    expect(activeHref("/data-entry", null)).toBe("/data-entry");
    expect(activeHref("/data-entry", "manual")).toBe("/data-entry?tab=manual");
    expect(activeHref("/data-entry", "history")).toBe("/data-entry?tab=history");
    expect(activeHref("/data-entry", "nonsense")).toBe("/data-entry");
  });
  it("keeps a sub page under its parent and prefers the longest match", () => {
    expect(activeHref("/businesses/salt", null)).toBe("/businesses");
    expect(activeHref("/settings/access", null)).toBe("/settings/access");
    expect(activeHref("/settings", null)).toBe("/settings");
    expect(activeHref("/settings/users", null)).toBe("/settings/users");
    expect(activeHref("/billing/overview", null)).toBe("/billing/overview");
  });
  it("highlights nothing on a removed address", () => {
    for (const p of ["/billing", "/spend", "/old-home", "/digital", "/old-settings"]) expect(activeHref(p, null), p).toBeNull();
  });
});

// Owner, 13 Dec: Plan was reachable only from Quick actions. It is its own sidebar item right after Campaign Performance.
describe("NAV_SECTIONS", () => {
  it("is the PRD sections with Plan right after Campaign Performance", () => {
    expect(NAV_SECTIONS.map((s) => s.label)).toEqual([
      "Home", "Campaign Performance", "Plan", "Media Spend", "Channel Wise Spend", "Billing & Statement", "Data Entry", "Settings",
    ]);
    const plan = NAV_SECTIONS[2];
    expect(plan.pages).toEqual([{ label: "Plan", href: "/plan" }]);
  });
  it("leaves the PRD registry alone (My Access, being-built pages)", () => {
    expect(PRD_PAGES.some((p) => p.href === "/plan")).toBe(false);
  });
  it("marks Plan active on /plan", () => {
    expect(activeHref("/plan", null)).toBe("/plan");
    expect(activeHref("/planner", null)).toBe(null);
  });
});
