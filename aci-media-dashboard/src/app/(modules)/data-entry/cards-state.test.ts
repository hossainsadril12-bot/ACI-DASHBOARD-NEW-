import { describe, expect, it } from "vitest";
import type { ActiveVersion } from "@/store/datasets";
import { anotherBusinessOptions, cardStates, startDraft } from "./cards-state";
import { emptyDraft, toDecisions } from "./logic";

const v = (datasetKey: string, fileName: string | null, iso: string, source: ActiveVersion["source"] = "upload"): ActiveVersion => ({
  datasetKey, kind: datasetKey.split(":")[0], label: datasetKey, fileName, createdAt: new Date(iso), source,
});
const BIZ = [{ slug: "salt", name: "Salt" }, { slug: "hygiene", name: "Hygiene" }, { slug: "toiletries", name: "Toiletries", hidden: true }];
const nowOf = (states: ReturnType<typeof cardStates>) => Object.fromEntries(states.map((c) => [c.id, c.nowShowing]));

describe("cardStates", () => {
  it("shows the seven cards in order, with nothing yet, on an empty store", () => {
    expect(cardStates([], BIZ).map((c) => [c.id, c.title, c.business, c.nowShowing])).toEqual([
      ["atl", "ATL (TV) performance", null, "nothing yet"],
      ["digital", "Digital performance", null, "nothing yet"],
      ["fy", "FY media spend", null, "nothing yet"],
      ["channel", "Channel cost", null, "nothing yet"],
      ["billing", "Media billing", null, "nothing yet"],
      ["calendar", "Monthly activity calendar", null, "nothing yet"],
      ["billboard", "OOH / billboard bill status", null, "nothing yet"],
    ]);
  });

  it("gives each visible business with Digital data its own card in the Digital slot, then the card for another business", () => {
    const states = cardStates([
      v("digital:salt", "Salt.xlsx", "2026-11-16T08:05:00Z"),
      v("digital:hygiene", "Hygiene.xlsx", "2026-11-17T04:30:00Z"),
      v("digital:toiletries", "Toiletries.xlsx", "2026-11-17T04:30:00Z"), // hidden business: no card
      v("digital:gone", "Gone.xlsx", "2026-11-17T04:30:00Z"), // not on the list: no card
    ], BIZ);
    expect(states.filter((c) => c.card.key === "digital").map((c) => [c.id, c.title, c.business, c.nowShowing])).toEqual([
      ["digital:hygiene", "Digital · Hygiene", { slug: "hygiene", name: "Hygiene" }, "Hygiene.xlsx · 17 Nov 2026, 10:30"],
      ["digital:salt", "Digital · Salt", { slug: "salt", name: "Salt" }, "Salt.xlsx · 16 Nov 2026, 14:05"],
      ["digital", "Digital · another business", null, "nothing yet"],
    ]);
    expect(states.map((c) => c.id)).toEqual(["atl", "digital:hygiene", "digital:salt", "digital", "fy", "channel", "billing", "calendar", "billboard"]);
  });

  it("counts the ATL categories and names the last upload", () => {
    const two = cardStates([
      v("atl:lux-soap", "lux.xlsx", "2026-11-16T08:05:00Z"),
      v("atl:septex", "septex.xlsx", "2026-11-17T04:30:00Z"),
      v("calendar", "cal.xlsx", "2026-11-18T00:00:00Z"),
    ], []);
    expect(two[0].nowShowing).toBe("2 categories · septex.xlsx · 17 Nov 2026, 10:30");
    expect(cardStates([v("atl:lux-soap", "lux.xlsx", "2026-11-16T08:05:00Z")], [])[0].nowShowing).toBe("1 category · lux.xlsx · 16 Nov 2026, 14:05");
  });

  it("names and counts only a limited person's own businesses on the ATL and Digital cards", () => {
    const atl = [{ slug: "lux-soap", businessSlug: "salt" }, { slug: "septex", businessSlug: "hygiene" }];
    const active = [
      v("atl:lux-soap", "lux.xlsx", "2026-11-16T08:05:00Z"),
      v("atl:septex", "septex.xlsx", "2026-11-17T04:30:00Z"),
      v("atl:gone", "gone.xlsx", "2026-11-18T04:30:00Z"), // not on the list: business unknown
      v("digital:salt", "Salt.xlsx", "2026-11-16T08:05:00Z"),
      v("digital:hygiene", "Hygiene.xlsx", "2026-11-17T04:30:00Z"),
      v("billing", "billing.xlsx", "2026-11-16T08:05:00Z"),
    ];
    const mine = cardStates(active, BIZ, { slugs: ["salt"], name: "Your businesses" }, atl);
    expect(mine.map((c) => [c.id, c.nowShowing])).toEqual([
      ["atl", "1 category · lux.xlsx · 16 Nov 2026, 14:05"],
      ["digital:salt", "Salt.xlsx · 16 Nov 2026, 14:05"],
      ["digital", "nothing yet"],
      ["fy", "nothing yet"],
      ["channel", "nothing yet"],
      ["billing", "billing.xlsx · 16 Nov 2026, 14:05"],
      ["calendar", "nothing yet"],
      ["billboard", "nothing yet"],
    ]);
    expect(JSON.stringify(mine)).not.toMatch(/Hygiene|septex|gone/i);
    // All businesses (no scope) shows every category and card, as before.
    const all = cardStates(active, BIZ, null, atl);
    expect(all[0].nowShowing).toBe("3 categories · gone.xlsx · 18 Nov 2026, 10:30");
    expect(all.map((c) => c.id)).toContain("digital:hygiene");
  });

  it("shows the file and time on the other cards, and Manual edit for a typed version", () => {
    const states = cardStates([
      v("billing", "billing.xlsx", "2026-11-16T08:05:00Z"),
      v("calendar", null, "2026-11-17T04:30:00Z", "manual"),
      v("atl:septex", null, "2026-11-17T04:30:00Z", "manual"),
    ], []);
    expect(nowOf(states)).toEqual({
      atl: "1 category · Manual edit · 17 Nov 2026, 10:30",
      digital: "nothing yet",
      fy: "nothing yet",
      channel: "nothing yet",
      billing: "billing.xlsx · 16 Nov 2026, 14:05",
      calendar: "Manual edit · 17 Nov 2026, 10:30",
      billboard: "nothing yet",
    });
  });
});

describe("startDraft", () => {
  it("sends the business of a business's own Digital card, and nothing on the other cards", () => {
    const [atl, hygiene, other] = cardStates([v("digital:hygiene", "h.xlsx", "2026-11-17T04:30:00Z")], BIZ);
    expect(hygiene.id).toBe("digital:hygiene");
    expect(startDraft(hygiene).business).toEqual({ value: "hygiene", newName: "" });
    expect(toDecisions(startDraft(hygiene), BIZ)).toEqual({ business: "hygiene", businesses: [], brands: [], competitors: [], names: [] });
    expect(startDraft(other)).toEqual(emptyDraft());
    expect(startDraft(atl)).toEqual(emptyDraft());
  });
});

describe("anotherBusinessOptions", () => {
  it("leaves out the businesses that have their own Digital card, so a pick there never replaces their data", () => {
    const visible = [{ slug: "salt", name: "Salt" }, { slug: "hygiene", name: "Hygiene" }, { slug: "spices", name: "Spices" }];
    const states = cardStates([v("digital:hygiene", "h.xlsx", "2026-11-17T04:30:00Z")], visible);
    expect(anotherBusinessOptions(states, visible)).toEqual([{ slug: "salt", name: "Salt" }, { slug: "spices", name: "Spices" }]);
  });
  it("offers every business when none has its own card", () => {
    const visible = [{ slug: "salt", name: "Salt" }];
    expect(anotherBusinessOptions(cardStates([], visible), visible)).toEqual(visible);
  });
});
