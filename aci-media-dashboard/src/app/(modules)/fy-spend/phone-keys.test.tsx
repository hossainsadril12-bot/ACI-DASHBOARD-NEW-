import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { FyRow } from "@/lib/ingest/readers/fy";
import { fySpendView } from "@/lib/pages/fy-spend";
import { phoneKeysAt } from "@/lib/test-support/phone-keys";
import { FyTable } from "./fy-table";

vi.mock("@/components/ui/table", async (orig) => (await import("@/lib/test-support/phone-keys")).phoneKeysModule(await orig()));

// Phone cards (under 640 px): 3.2's card face is FY to date, the last 3 reported months and last FY, by column index
// (0 is Brand, 1 to 12 the months, then FY to date, last FY full year and % of last FY). The months come from the
// page's own "not reported yet" rule (the last month with any spend), never a fixed month.

const z = (...v: number[]) => [...v, ...Array(12 - v.length).fill(0)];
const fy = (b: string, m: number[], py = 5): FyRow => ({ biz: "Toiletries", b, med: "TV", m, py });
const render = (rows: FyRow[]) =>
  renderToStaticMarkup(<FyTable view={fySpendView({ rows, fyStart: 2026, businessOf: () => null, brandOf: () => null, business: null, media: "All" })} />);

describe("3.2 phone keys", () => {
  it("Jul to Oct reported: FY to date, Aug, Sep and Oct, last FY", () => {
    expect(phoneKeysAt(render([fy("Savlon", z(1, 2, 3, 4)), fy("Lux", z(1))]), "fy-table")).toBe("13,2,3,4,14");
  });
  it("one more month reported moves the months along", () => {
    expect(phoneKeysAt(render([fy("Savlon", z(1, 2, 3, 4, 5))]), "fy-table")).toBe("13,3,4,5,14");
  });
  it("only two months reported: both of them", () => {
    expect(phoneKeysAt(render([fy("Savlon", z(1, 2))]), "fy-table")).toBe("13,1,2,14");
  });
});
