import { describe, expect, it } from "vitest";
import { CHART_PALETTE, seriesColor } from "./chart-colors";
import type { ReportChart } from "./report";

const chart = (colors?: (string | null)[]): ReportChart => ({ title: "t", unit: "BDT Mn", kind: "columns", table: 0, label: 0, series: [1, 2], colors });

describe("seriesColor", () => {
  it("uses the named medium colour first, ignoring the unit", () => {
    expect(seriesColor(chart(["#000000", "#111111"]), "TV (BDT Mn)", 0)).toBe("#0d9488");
    expect(seriesColor(chart(), "Meta", 1)).toBe("#1d4ed8");
  });
  it("then the chart's own colour", () => {
    expect(seriesColor(chart([null, "#f59e0b"]), "Unbilled (BDT Mn)", 1)).toBe("#f59e0b");
  });
  it("then the palette, cycling", () => {
    expect(seriesColor(chart([null, null]), "Billed (BDT Mn)", 0)).toBe(CHART_PALETTE[0]);
    expect(seriesColor(chart(), "X", CHART_PALETTE.length + 1)).toBe(CHART_PALETTE[1]);
  });
});
