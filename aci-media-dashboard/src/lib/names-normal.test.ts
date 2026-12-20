import { describe, expect, it } from "vitest";
import { isNotName, normName, oddNameReason } from "./names-normal";
import { isNotName as fromIngest } from "./ingest/names";

describe("names-normal", () => {
  it("normName trims, squeezes spaces and lower-cases", () => {
    expect(normName("  Lux   SOAP ")).toBe("lux soap");
  });
  it("isNotName: blank, Others, Total and All in any spelling are never names; the ingest names re-export the same rule", () => {
    for (const s of ["", "  ", " OTHERS ", "Total", "all"]) expect(isNotName(s)).toBe(true);
    expect(isNotName("Lux")).toBe(false); // positive control
    expect(fromIngest).toBe(isNotName);
  });
});

describe("oddNameReason", () => {
  it.each([
    ["Savlon, Soap", "Looks odd: has a comma"],
    ["Lux@Home", "Looks odd: has the symbol @"],
    ["Fresh 😀", "Looks odd: has the symbol 😀"],
    ["Savlon.", "Looks odd: starts or ends with a symbol"],
    ["-Lux", "Looks odd: starts or ends with a symbol"],
    ["Sav1on", "Looks odd: a number inside a word"],
    ["12345", "Looks odd: only numbers"],
    ["12 345", "Looks odd: only numbers"],
    ["Dettol+", "Looks odd: starts or ends with a symbol"],
  ])("%s → %s", (name, why) => expect(oddNameReason(name)).toBe(why));
  it.each([["Savlon Soap"], ["Food & Beverage"], ["shower gel (skinzen)"], ["Pond's"], ["7Up"], ["Pran 100ml"],
    ["ACI Pure Salt / Iodized"], ["ক\u200Cষ"], ["র\u200Dয"], ["সেভলন"], [""], ["   "]])("%s is fine", (name) => expect(oddNameReason(name)).toBeNull());
});
