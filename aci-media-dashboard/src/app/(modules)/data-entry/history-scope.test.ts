import { describe, expect, it } from "vitest";
import { historyFor } from "./history-scope";

const ATL = [{ slug: "lux-soap", businessSlug: "salt" }, { slug: "septex", businessSlug: "hygiene" }];
const row = (datasetKey: string) => ({ datasetKey, versionId: datasetKey.length });
const ROWS = ["fy", "channel", "billing", "calendar", "billboard", "atl:lux-soap", "atl:septex", "atl:gone", "digital:salt", "digital:hygiene"].map(row);
const keys = (rows: { datasetKey: string }[]) => rows.map((r) => r.datasetKey);

describe("historyFor (6.3 Upload History)", () => {
  it("shows a limited person only the uploads that belong to their businesses alone", () => {
    // FY, channel, billing, calendar and OOH bills cover many businesses (or none): hidden. Gone's business is unknown: hidden.
    expect(keys(historyFor(ROWS, ATL, { slugs: ["salt"], name: "Your businesses" }))).toEqual(["atl:lux-soap", "digital:salt"]);
    expect(keys(historyFor(ROWS, ATL, { slugs: ["salt", "hygiene"], name: "Your businesses" }))).toEqual(["atl:lux-soap", "atl:septex", "digital:salt", "digital:hygiene"]);
    expect(historyFor(ROWS, ATL, { slugs: ["toiletries"], name: "Your businesses" })).toEqual([]);
  });

  it("shows the admin and a person with every business every upload", () => {
    expect(historyFor(ROWS, ATL, null)).toEqual(ROWS);
  });
});
