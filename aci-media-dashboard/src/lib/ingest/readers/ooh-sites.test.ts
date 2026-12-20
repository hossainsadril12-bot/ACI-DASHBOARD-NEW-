import { describe, expect, it } from "vitest";
import { readOohSites } from "./ooh-sites";
import { ReadError } from "../read-result";
import { openWorkbook } from "../workbook";
import { answerKey, clientFile, hasClientFiles, makeXlsx } from "../test-workbooks";
const open = (b: Buffer) => openWorkbook(new Uint8Array(b));
const FIELDS = ["sl", "location", "brand", "size", "start", "end", "cost", "vendor", "lat", "lng"] as const;

describe.skipIf(!hasClientFiles)("OOH master sheet: the real file", () => {
  it("matches his sites on the sheet's own fields", () => {
    const r = readOohSites(open(clientFile("ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx")));
    const sites = Object.values(answerKey<Record<string, Record<string, unknown>>>("sites.json"));
    const pick = (o: Record<string, unknown>) => Object.fromEntries(FIELDS.map((k) => [k, o[k]]));
    expect(r.data.map(pick)).toEqual(sites.sort((a, b) => Number(a.sl) - Number(b.sl)).map(pick));
    expect(r.label).toBe("OOH master sheet, 40 sites");
  });
});
describe("OOH master sheet read errors and warnings", () => {
  const H = ["Sl. No", "OOH Location", "Present display/Brand", "Size", "Bill Board Period", null, "Present Amount (inc. VAT)", "Vendor", "Latitude", "Longitude"];
  it("needs a header with OOH Location and Latitude", () => {
    expect(() => readOohSites(open(makeXlsx([{ name: "S", rows: [["Sl. No", "Place"]] }])))).toThrow(new ReadError('Couldn\'t find the header row (it needs "OOH Location" and "Latitude").'));
  });
  it.each(["Asia/Dhaka", "UTC", "America/New_York"])("keeps the day typed as text on a %s server", (tz) => {
    const was = process.env.TZ;
    process.env.TZ = tz;
    try {
      const r = readOohSites(open(makeXlsx([{ name: "Master File", rows: [H,
        [1, "Trishal, Mymensingh", "ACI Pure Salt", "W 10' x H 6'", "2 Nov 2026", "2026-12-01", 1000, "Sadaf Ad", 24.5, 90.3],
      ] }])));
      expect(r.data[0].start).toBe("2026-11-02");
      expect(r.data[0].end).toBe("2026-12-01");
    } finally {
      if (was === undefined) delete process.env.TZ; else process.env.TZ = was;
    }
  });
  it("warns about a missing pin, coordinates outside Bangladesh and no amount", () => {
    const r = readOohSites(open(makeXlsx([{ name: "Master File", rows: [H,
      [1, "Trishal, Mymensingh", "ACI Pure Salt", "W 10' x H 6'", null, null, 1000, "Sadaf Ad", null, null],
      [2, "Somewhere", "ACI Pure Salt", "W 10' x H 6'", null, null, null, "Sadaf Ad", 10, 10],
    ] }])));
    expect(r.warnings).toEqual(expect.arrayContaining([
      "Sl 1 Trishal, Mymensingh: no latitude/longitude, so no map pin",
      "Sl 2 Somewhere: coordinates are outside Bangladesh",
      "Sl 2 Somewhere: no amount",
    ]));
  });
  it("warns about a junk cost and a nameless row with an amount", () => {
    const r = readOohSites(open(makeXlsx([{ name: "Master File", rows: [H,
      [1, "Trishal, Mymensingh", "ACI Pure Salt", "W 10' x H 6'", null, null, "5,000 tk", "Sadaf Ad", 24.5, 90.3],
      [2, null, "ACI Pure Salt", "W 10' x H 6'", null, null, 900, "Sadaf Ad", null, null],
    ] }])));
    expect(r.data[0].cost).toBe("");
    expect(r.warnings).not.toContain("Sl 1 Trishal, Mymensingh: no amount"); // the junk line already covers this cell
    expect(r.warnings).toEqual([
      "Row 2, Present Amount (inc. VAT): '5,000 tk' is not a number, left empty.",
      "Row 3: has amounts but no location, skipped.",
      "Fix it on the OOH page after publishing.",
    ]);
  });
  it("gives one line for a junk latitude", () => {
    const r = readOohSites(open(makeXlsx([{ name: "Master File", rows: [H,
      [1, "Trishal, Mymensingh", "ACI Pure Salt", "W 10' x H 6'", null, null, "5,000 tk", "Sadaf Ad", "north", 90.3],
    ] }])));
    expect(r.warnings.join("\n")).not.toMatch(/no latitude/);
    expect(r.warnings).toContain("Row 2, Latitude: 'north' is not a number, left empty.");
    expect(r.warnings).toContain("Row 2, Present Amount (inc. VAT): '5,000 tk' is not a number, left empty.");
  });
  it("reads money notation in the cost", () => {
    const r = readOohSites(open(makeXlsx([{ name: "Master File", rows: [H,
      [1, "Trishal, Mymensingh", "ACI Pure Salt", "W 10' x H 6'", null, null, "Tk 5,000/-", "Sadaf Ad", 24.5, 90.3],
    ] }])));
    expect(r.data[0].cost).toBe(5000);
    expect(r.warnings).toEqual([]);
  });
});
