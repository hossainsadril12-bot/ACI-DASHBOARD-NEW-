import { describe, expect, it } from "vitest";
import { formatMn, mnText } from "./mn-format";
import * as fySpend from "./fy-spend";

describe("mn-format", () => {
  it("formatMn: 2 decimals, thousands commas, the unit", () => {
    expect(formatMn(1.234)).toBe("1.23 BDT Mn");
    expect(formatMn(1234.5)).toBe("1,234.50 BDT Mn");
    expect(formatMn(0)).toBe("0.00 BDT Mn");
  });
  it("formatMn: a negative that rounds to zero shows no minus; a real negative keeps it", () => {
    expect(formatMn(-0.001)).toBe("0.00 BDT Mn");
    expect(formatMn(-0.5)).toBe("-0.50 BDT Mn");
  });
  it("mnText is the same without the unit", () => {
    expect(mnText(1234.5)).toBe("1,234.50");
    expect(mnText(-0.5)).toBe("-0.50");
  });
  it("fy-spend re-exports the same functions, so existing importers keep working", () => {
    expect(fySpend.formatMn).toBe(formatMn);
    expect(fySpend.mnText).toBe(mnText);
  });
});
