import { describe, expect, it } from "vitest";
import { pdfCell } from "./pdf-format";

describe("pdfCell", () => {
  it("formats each kind as the screen does", () => {
    expect(pdfCell(1234.567, "dec")).toBe("1,234.57");
    expect(pdfCell(-0.5, "dec")).toBe("-0.50");
    expect(pdfCell(1200000, "int")).toBe("1,200,000");
    expect(pdfCell(1200000.6, "int")).toBe("1,200,001");
    expect(pdfCell(23.81234567, "dec4")).toBe("23.8123");
    expect(pdfCell(0.253, "pct")).toBe("25.3%");
    expect(pdfCell(1, "pct")).toBe("100.0%");
    expect(pdfCell("2026-07-01", "date")).toBe("1 Jul 2026");
    expect(pdfCell("12/07/26 typed", "date")).toBe("12/07/26 typed");
    expect(pdfCell("Savlon", "text")).toBe("Savlon");
    expect(pdfCell(12, "text")).toBe("12");
  });
  it("shows a serial number with no comma, and keeps the comma for int", () => {
    expect(pdfCell(2718, "serial")).toBe("2718");
    expect(pdfCell(1200000.6, "serial")).toBe("1200001");
    expect(pdfCell(2718, "int")).toBe("2,718");
    expect(pdfCell(null, "serial")).toBe("");
    expect(pdfCell("A-12", "serial")).toBe("A-12");
  });
  it("leaves empty and broken values empty, and shows a string in a number column as it is", () => {
    expect(pdfCell(null, "dec")).toBe("");
    expect(pdfCell(Number.NaN, "int")).toBe("");
    expect(pdfCell(Number.POSITIVE_INFINITY, "pct")).toBe("");
    expect(pdfCell("n/a", "dec")).toBe("n/a");
  });
});
