import { describe, expect, it } from "vitest";
import { FIX_LINE, colLetter, issues } from "./issues";

describe("issues", () => {
  it("gives no lines, and no fix line, when there was nothing", () => expect(issues("excel").lines()).toEqual([]));
  it("words each kind, names the sheet when given, and ends with the fix line once", () => {
    const i = issues("manual");
    i.badNumber({ row: 14 }, "PO Amount", "12,000 tk");
    i.readAs({ row: 5, sheet: "Meta" }, "Spend", "12k", 12);
    i.missingName({ row: 9, sheet: "Electronic" }, "channel name");
    i.missingAmount({ row: 12 }, "PO Amount");
    expect(i.lines()).toEqual([
      "Row 14, PO Amount: '12,000 tk' is not a number, read as 0.",
      "Sheet \"Meta\", row 5, Spend: '12k' read as 12.",
      "Sheet \"Electronic\", row 9: has amounts but no channel name, skipped.",
      "Row 12: PO Amount is empty, read as 0.",
      "Fix it in Manual Entry after publishing.",
    ]);
  });
  it("the ooh hint points to the OOH page, and a junk cell can say it was left empty", () => {
    const i = issues("ooh");
    i.badNumber({ row: 2 }, "Cost", "x", "empty");
    expect(i.lines()).toEqual(["Row 2, Cost: 'x' is not a number, left empty.", "Fix it on the OOH page after publishing."]);
    expect(FIX_LINE.ooh).toBe("Fix it on the OOH page after publishing.");
  });
  it("shows the first 5 of a kind, then how many more", () => {
    const i = issues("excel");
    for (let r = 1; r <= 8; r++) i.badNumber({ row: r }, "Spend", "x");
    const l = i.lines();
    expect(l).toHaveLength(7);
    expect(l[4]).toBe("Row 5, Spend: 'x' is not a number, read as 0.");
    expect(l[5]).toBe("…and 3 more like this.");
    expect(l[6]).toBe(FIX_LINE.excel);
  });
  it("drops an exact repeat, and cuts long values to 40 characters", () => {
    const i = issues("excel");
    i.missingName({ row: 3 }, "brand");
    i.missingName({ row: 3 }, "brand");
    i.badNumber({ row: 4 }, "Spend", "a".repeat(50));
    expect(i.lines()).toEqual([
      `Row 4, Spend: '${"a".repeat(40)}…' is not a number, read as 0.`,
      "Row 3: has amounts but no brand, skipped.",
      FIX_LINE.excel,
    ]);
  });
  it("letters columns like Excel", () => expect([1, 26, 27, 52, 703].map(colLetter)).toEqual(["A", "Z", "AA", "AZ", "AAA"]));
});
