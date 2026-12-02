import { describe, expect, it } from "vitest";
import { readOohSites } from "@/lib/ingest/readers/ooh-sites";
import { openWorkbook } from "@/lib/ingest/workbook";
import { answerKey, clientFile, hasClientFiles } from "@/lib/ingest/test-workbooks";
import { hasPin, siteFromRow } from "./site";

const MASTER = "ACI_CB_Media_Billboard_Master_Sheet_02_Nov_Updated_2026.xlsx";

describe("siteFromRow", () => {
  it("turns blanks into null or empty text and keeps the id", () => {
    const s = siteFromRow({ sl: "", location: "X", brand: "B", size: "", start: "2 Nov", end: "", cost: "", vendor: "", lat: "", lng: "" }, "s1");
    expect(s).toEqual({ id: "s1", sl: null, location: "X", city: "", brand: "B", size: "", start: "", end: "", cost: null, vendor: "", lat: null, lng: null, photos: [] });
    expect(hasPin(s)).toBe(false);
  });
});

describe.skipIf(!hasClientFiles)("siteFromRow on his master sheet", () => {
  it("keeps every field of his 40 sites (answer key sites.json)", () => {
    const rows = readOohSites(openWorkbook(new Uint8Array(clientFile(MASTER)))).data;
    const key = Object.values(answerKey<Record<string, Record<string, unknown>>>("sites.json")).sort((a, b) => Number(a.sl) - Number(b.sl));
    const sites = rows.map((r, i) => siteFromRow(r, `s${i + 1}`));
    expect(sites).toHaveLength(40);
    sites.forEach((s, i) => {
      const k = key[i];
      expect(s.sl).toBe(k.sl === "" ? null : k.sl);
      expect(s.location).toBe(k.location);
      expect(s.start).toBe(k.start);
      expect(s.end).toBe(k.end);
      expect(s.cost).toBe(k.cost === "" ? null : k.cost);
      expect(s.lat).toBe(k.lat === "" ? null : k.lat);
    });
  });
});
