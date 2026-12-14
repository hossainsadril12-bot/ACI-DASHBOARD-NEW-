import { describe, expect, it } from "vitest";
import { isNotName, normName } from "./names-normal";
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
