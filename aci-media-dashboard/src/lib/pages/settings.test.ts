import { describe, expect, it } from "vitest";
import type { ActiveVersion } from "@/store/datasets";
import type { CatalogBusiness } from "@/store/catalog";
import { PRD_PAGES } from "@/components/shell/nav-items";
import { UPLOAD_CARDS } from "@/lib/ingest/cards";
import type { Person } from "@/auth/access";
import { RATE_MESSAGE, dataSourceRows, dataSourcesRights, parseRate, roleView } from "./settings";

const v = (datasetKey: string, iso: string, more: Partial<ActiveVersion> = {}): ActiveVersion => ({
  datasetKey, kind: datasetKey.split(":")[0], label: `${datasetKey} label`, fileName: `${datasetKey}.xlsx`, createdAt: new Date(iso), source: "upload", ...more,
});
const biz = (slug: string, name: string, hidden = false): CatalogBusiness => ({ slug, name, hidden, names: [name] });
const catalog = { businesses: [biz("toiletries", "Toiletries"), biz("hygiene", "Hygiene"), biz("salt", "Salt", true)] };
const rows = (active: ActiveVersion[]) => dataSourceRows(active, PRD_PAGES, catalog);
const row = (active: ActiveVersion[], key: string) => rows(active).find((r) => r.key === key)!;

describe("dataSourceRows (7.2)", () => {
  it("lists the seven file types in the spec order, all empty on an empty store", () => {
    const out = rows([]);
    expect(out.map((r) => r.name)).toEqual(["ATL (TV)", "Digital", "FY spend", "Channel cost", "Media billing", "Activity calendar", "OOH bills"]);
    expect(out.map((r) => r.key)).toEqual(["atl", "digital", "fy", "channel", "billing", "calendar", "billboard"]);
    for (const r of out) {
      expect(r.nowShowing, r.key).toBe("Nothing uploaded yet");
      expect(r.tag, r.key).toBe("Empty");
      expect(r.loaded, r.key).toBeNull();
      expect(r.href, r.key).toBe(`/data-entry#card-${r.key}`);
    }
  });

  it("names the pages each file feeds, from the registry", () => {
    const out = rows([]);
    const feeds = Object.fromEntries(out.map((r) => [r.key, r.feeds]));
    expect(feeds).toEqual({
      atl: "Feeds: 2.1 ATL Media Performance, 1 Home",
      digital: "Feeds: 2.2 Digital Media Performance, 2.4 Influencer Campaign Performance, 1 Home",
      fy: "Feeds: 3.2 FY Media Spend, 1 Home",
      channel: "Feeds: 4.1 Electronic Media, 4.2 Digital Media, 4.3 Press & Radio",
      billing: "Feeds: 5.1 Billing Overview, 5.2 Vendor Statement, 5.3 Media Billing Data Sheet",
      calendar: "Feeds: 3.1 Monthly Activity Calendar",
      billboard: "Feeds: 5.4 OOH Media Bill Details",
    });
  });

  it("lists Home exactly where the 6.1 card says it updates Home", () => {
    const feeds = Object.fromEntries(rows([]).map((r) => [r.key, r.feeds]));
    for (const card of UPLOAD_CARDS) {
      expect(feeds[card.key].includes("1 Home"), card.key).toBe(/\bHome\b/.test(card.updates));
    }
  });

  it("names on each 6.1 card exactly the pages 7.2 says the file feeds, no more and no fewer", () => {
    // The 6.1 card's short name for each page, written out here; the three 4.x pages share one.
    const SHORT: Record<string, string> = {
      "1 Home": "Home", "2.1 ATL Media Performance": "ATL", "2.2 Digital Media Performance": "Digital",
      "2.4 Influencer Campaign Performance": "Influencer", "3.1 Monthly Activity Calendar": "Activity Calendar", "3.2 FY Media Spend": "FY Spend",
      "4.1 Electronic Media": "Channel Spend", "4.2 Digital Media": "Channel Spend", "4.3 Press & Radio": "Channel Spend",
      "5.1 Billing Overview": "Billing", "5.2 Vendor Statement": "Vendor Statement", "5.3 Media Billing Data Sheet": "Data Sheet",
      "5.4 OOH Media Bill Details": "OOH Bills",
    };
    const feeds = Object.fromEntries(rows([]).map((r) => [r.key, r.feeds.replace(/^Feeds: /, "").split(", ")]));
    for (const card of UPLOAD_CARDS) {
      const named = card.updates.split(/, | and /);
      const fed = [...new Set(feeds[card.key].map((p) => SHORT[p]))];
      expect(fed.every(Boolean), card.key).toBe(true);
      expect([...named].sort(), card.key).toEqual([...fed].sort());
    }
  });

  it("lists the file's own pages first, then Home, in the order the 6.1 card names them", () => {
    const SHORT: Record<string, string> = {
      "1 Home": "Home", "2.1 ATL Media Performance": "ATL", "2.2 Digital Media Performance": "Digital",
      "2.4 Influencer Campaign Performance": "Influencer", "3.2 FY Media Spend": "FY Spend",
    };
    const feeds = Object.fromEntries(rows([]).map((r) => [r.key, r.feeds.replace(/^Feeds: /, "").split(", ")]));
    const withHome = UPLOAD_CARDS.filter((c) => c.updates.split(/, | and /).includes("Home"));
    expect(withHome.map((c) => c.key)).toEqual(["atl", "digital", "fy"]);
    for (const card of withHome) {
      expect(feeds[card.key].at(-1), card.key).toBe("1 Home");
      expect([...new Set(feeds[card.key].map((p) => SHORT[p]))], card.key).toEqual(card.updates.split(/, | and /));
    }
  });

  it("shows an uploaded file with its day in Dhaka time", () => {
    const r = row([v("fy", "2026-10-20T20:30:00Z", { fileName: "CB Media Spent Report.xlsx" })], "fy");
    expect(r).toMatchObject({ nowShowing: "Now showing: CB Media Spent Report.xlsx · 21 Oct 2026", file: "CB Media Spent Report.xlsx", tag: "Uploaded", loaded: null });
  });

  it("falls back to the label when the version has no file name", () => {
    expect(row([v("billing", "2026-09-03T05:00:00Z", { fileName: null, label: "Dashboard Media Final" })], "billing"))
      .toMatchObject({ nowShowing: "Now showing: Dashboard Media Final · 3 Sep 2026", file: "Dashboard Media Final" });
  });

  it("names no file for an empty row or a manual edit", () => {
    expect(row([], "fy").file).toBeNull();
    expect(row([v("channel", "2026-11-11T05:00:00Z", { source: "manual", fileName: null })], "channel").file).toBeNull();
  });

  it("shows a Manual Entry version as a manual edit", () => {
    const r = row([v("channel", "2026-11-11T05:00:00Z", { source: "manual", fileName: null })], "channel");
    expect(r).toMatchObject({ nowShowing: "Manual edit · 11 Nov 2026", tag: "Manual edit" });
  });

  it("counts the ATL categories and shows the latest ATL file", () => {
    const r = row([
      v("atl:lux", "2026-10-01T05:00:00Z", { fileName: "Lux.xlsx" }),
      v("atl:savlon-soap", "2026-10-20T05:00:00Z", { fileName: "Savlon Soap.xlsx" }),
      v("atl:neem", "2026-10-05T05:00:00Z", { fileName: "Neem.xlsx" }),
    ], "atl");
    expect(r).toMatchObject({ nowShowing: "Now showing: 3 files, latest Savlon Soap.xlsx · 20 Oct 2026", file: "Savlon Soap.xlsx", tag: "Uploaded", loaded: "3 categories loaded" });
    // One file is named as it is.
    expect(row([v("atl:lux", "2026-10-01T05:00:00Z", { fileName: "Lux.xlsx" })], "atl"))
      .toMatchObject({ nowShowing: "Now showing: Lux.xlsx · 1 Oct 2026", loaded: "1 category loaded" });
  });

  it("counts the visible businesses with Digital data and shows the latest Digital file", () => {
    const r = row([
      v("digital:toiletries", "2026-10-02T05:00:00Z", { fileName: "Toiletries Digital.xlsx" }),
      v("digital:hygiene", "2026-10-09T05:00:00Z", { fileName: "Hygiene Digital.xlsx" }),
      v("digital:salt", "2026-10-30T05:00:00Z", { fileName: "Salt Digital.xlsx" }),
    ], "digital");
    // Salt is hidden, so its later file is not counted or named.
    expect(r).toMatchObject({ nowShowing: "Now showing: 2 files, latest Hygiene Digital.xlsx · 9 Oct 2026", tag: "Uploaded", loaded: "2 businesses loaded" });
    expect(row([v("digital:hygiene", "2026-10-09T05:00:00Z", { fileName: "Hygiene Digital.xlsx" })], "digital"))
      .toMatchObject({ nowShowing: "Now showing: Hygiene Digital.xlsx · 9 Oct 2026", loaded: "1 business loaded" });
  });

  it("names and counts only the Digital files of a person's own businesses", () => {
    const active = [
      v("digital:toiletries", "2026-10-02T05:00:00Z", { fileName: "Toiletries Digital.xlsx" }),
      v("digital:hygiene", "2026-10-09T05:00:00Z", { fileName: "Hygiene Digital.xlsx" }),
    ];
    const mine = (slugs: string[]) => dataSourceRows(active, PRD_PAGES, catalog, { slugs, name: "Your businesses" }).find((r) => r.key === "digital")!;
    // Hygiene's later file is another business's: not named, not counted.
    expect(mine(["toiletries"])).toMatchObject({ nowShowing: "Now showing: Toiletries Digital.xlsx · 2 Oct 2026", loaded: "1 business loaded" });
    expect(JSON.stringify(mine(["toiletries"]))).not.toContain("Hygiene");
    // Only other businesses have Digital data: nothing shown for this person.
    expect(mine(["salt"])).toMatchObject({ nowShowing: "Nothing uploaded yet", tag: "Empty", loaded: null, file: null });
    // One business picked by the scope works the same; no scope (all businesses) counts both (positive control).
    expect(dataSourceRows(active, PRD_PAGES, catalog, { slug: "hygiene", name: "Hygiene" }).find((r) => r.key === "digital"))
      .toMatchObject({ nowShowing: "Now showing: Hygiene Digital.xlsx · 9 Oct 2026", loaded: "1 business loaded" });
    expect(dataSourceRows(active, PRD_PAGES, catalog, null).find((r) => r.key === "digital")).toMatchObject({ loaded: "2 businesses loaded" });
  });

  it("names and counts only the ATL categories of a person's own businesses", () => {
    const atl = [
      { slug: "savlon-soap", name: "Savlon Soap", businessSlug: "toiletries", ownBrands: [], hidden: false },
      { slug: "septex", name: "Septex", businessSlug: "hygiene", ownBrands: [], hidden: false },
    ];
    const active = [
      v("atl:savlon-soap", "2026-10-02T05:00:00Z", { fileName: "Savlon Soap ATL.xlsx" }),
      v("atl:septex", "2026-10-09T05:00:00Z", { fileName: "Septex ATL.xlsx" }),
      v("atl:gone", "2026-10-12T05:00:00Z", { fileName: "Gone ATL.xlsx" }), // a category not on the list: its business is unknown
    ];
    const mine = (scope: Parameters<typeof dataSourceRows>[3]) => dataSourceRows(active, PRD_PAGES, { ...catalog, atl }, scope).find((r) => r.key === "atl")!;
    // Septex is Hygiene's and Gone's business is unknown: neither is named or counted.
    expect(mine({ slugs: ["toiletries"], name: "Your businesses" })).toMatchObject({ nowShowing: "Now showing: Savlon Soap ATL.xlsx · 2 Oct 2026", loaded: "1 category loaded" });
    expect(JSON.stringify(mine({ slugs: ["toiletries"], name: "Your businesses" }))).not.toMatch(/Septex|Gone/);
    expect(mine({ slugs: ["salt"], name: "Your businesses" })).toMatchObject({ nowShowing: "Nothing uploaded yet", tag: "Empty", loaded: null, file: null });
    // All businesses counts every category, as before (positive control).
    expect(mine(null)).toMatchObject({ nowShowing: "Now showing: 3 files, latest Gone ATL.xlsx · 12 Oct 2026", loaded: "3 categories loaded" });
  });

  it("treats Digital data of a hidden business only as nothing shown", () => {
    expect(row([v("digital:salt", "2026-10-30T05:00:00Z")], "digital")).toMatchObject({ nowShowing: "Nothing uploaded yet", tag: "Empty", loaded: null });
  });

  it("ignores datasets it does not show", () => {
    expect(rows([v("ooh-sites", "2026-10-30T05:00:00Z"), v("spend", "2026-10-30T05:00:00Z")]).every((r) => r.tag === "Empty")).toBe(true);
  });
});

describe("dataSourcesRights (7.2)", () => {
  const staff = (role: "editor" | "viewer", businesses: string[] | null, mustChange = false): Person =>
    ({ kind: "staff", id: "ACI-1", name: "Rahim", role, sections: ["home"], businesses, brands: null, mustChange });

  it("the admin: the rate form, the upload card links, every business", () => {
    expect(dataSourcesRights({ kind: "admin" })).toEqual({ admin: true, links: true, scope: null });
  });
  it("an editor: the upload card links but never the rate form, and only their own businesses' Digital files", () => {
    expect(dataSourcesRights(staff("editor", null))).toEqual({ admin: false, links: true, scope: null });
    expect(dataSourcesRights(staff("editor", ["salt"]))).toEqual({ admin: false, links: true, scope: { slugs: ["salt"], name: "Your businesses" } });
  });
  it("a viewer, an editor with a password to change and a visitor: no links, no form", () => {
    expect(dataSourcesRights(staff("viewer", ["salt"]))).toEqual({ admin: false, links: false, scope: { slugs: ["salt"], name: "Your businesses" } });
    expect(dataSourcesRights(staff("editor", null, true))).toMatchObject({ admin: false, links: false });
    expect(dataSourcesRights({ kind: "visitor" })).toEqual({ admin: false, links: false, scope: null });
  });
});

describe("roleView (7.3)", () => {
  const catalogBiz = [{ slug: "salt", name: "Salt" }, { slug: "foods", name: "Foods" }, { slug: "toiletries", name: "Toiletries" }];
  const staff = (role: "editor" | "viewer", businesses: string[] | null): Person =>
    ({ kind: "staff", id: "ACI-1", name: "Rahim", role, sections: ["home"], businesses, brands: null, mustChange: false });

  it("lists a brand-limited person's brands under each of their businesses", () => {
    const p: Person = { kind: "staff", id: "ACI-1", name: "Rahim", role: "viewer", sections: ["home"], businesses: ["salt", "foods"], brands: { salt: [2, 1] }, mustChange: false };
    const brands = [{ id: 1, name: "Pure Salt", businessSlug: "salt" }, { id: 2, name: "Rock Salt", businessSlug: "salt" }, { id: 3, name: "Oil", businessSlug: "foods" }];
    expect(roleView(p, catalogBiz, brands).brands).toEqual([{ business: "Salt", brands: "Pure Salt, Rock Salt" }, { business: "Foods", brands: "All brands" }]);
    expect(roleView(staff("viewer", ["salt"]), catalogBiz, brands)).not.toHaveProperty("brands");
    expect(roleView({ kind: "admin" }, catalogBiz, brands)).not.toHaveProperty("brands");
  });

  it("tells the admin what they can do, with no sign-in link", () => {
    expect(roleView({ kind: "admin" }, catalogBiz)).toEqual({
      role: "Admin",
      text: "You can see every page, upload Excel files and edit data in 6 Data Entry, and set the USD rate.",
      signIn: null,
      changePassword: null,
      businesses: null,
    });
  });
  it("tells a visitor what they can do, with a sign-in link", () => {
    expect(roleView({ kind: "visitor" }, catalogBiz)).toEqual({
      role: "Viewer",
      text: "You can see every page. Only the admin uploads or edits data.",
      signIn: "/sign-in",
      changePassword: null,
      businesses: null,
    });
  });
  it("tells an editor their role and businesses, with Change password", () => {
    expect(roleView(staff("editor", null), catalogBiz)).toEqual({
      role: "Editor",
      text: "You can see the sections below, and upload Excel files and enter data in 6 Data Entry.",
      signIn: null,
      changePassword: "/change-password",
      businesses: "All businesses",
    });
  });
  it("tells a viewer limited to some businesses which, in catalog order", () => {
    expect(roleView(staff("viewer", ["toiletries", "salt", "gone"]), catalogBiz)).toEqual({
      role: "Viewer",
      text: "You can see the sections below. You cannot upload or edit data.",
      signIn: null,
      changePassword: "/change-password",
      businesses: "Salt, Toiletries",
    });
  });
});

describe("parseRate (7.2)", () => {
  const form = (...values: string[]) => {
    const fd = new FormData();
    for (const x of values) fd.append("rate", x);
    return fd;
  };

  it.each([["123", 123], ["123.45", 123.45], [" 110 ", 110], ["50.01", 50.01], ["499.99", 499.99]])("accepts %j", (raw, rate) => {
    expect(parseRate(form(raw))).toEqual({ ok: true, rate });
  });

  it.each(["", "abc", "50", "500", "-1", "1e9", "123.456", "0x7b", "Infinity", "NaN", "12 3"])("refuses %j", (raw) => {
    expect(parseRate(form(raw))).toEqual({ ok: false, error: RATE_MESSAGE });
  });

  it("refuses a missing field, two values, and a file", () => {
    expect(parseRate(new FormData())).toEqual({ ok: false, error: RATE_MESSAGE });
    expect(parseRate(form("120", "130"))).toEqual({ ok: false, error: RATE_MESSAGE });
    const fd = new FormData();
    fd.set("rate", new File(["120"], "rate.txt"));
    expect(parseRate(fd)).toEqual({ ok: false, error: RATE_MESSAGE });
  });

  it("uses the spec message", () => {
    expect(RATE_MESSAGE).toBe("Enter a rate between 50 and 500.");
  });
});
