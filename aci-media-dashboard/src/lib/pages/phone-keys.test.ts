import { describe, expect, it } from "vitest";
import { filledColumns, lastMonthColumns } from "./phone-keys";

// The month columns a grid table puts on its phone cards, worked out from the page's own data.

describe("lastMonthColumns", () => {
  it("the last 3 reported months, oldest first, as column indexes after the leading columns", () => {
    // Months start at column 1 (after Brand); Jul to Oct reported: Aug, Sep, Oct are columns 2, 3, 4.
    expect(lastMonthColumns(4, 1)).toEqual([2, 3, 4]);
    // Months start at column 2 (after SL and the name).
    expect(lastMonthColumns(4, 2)).toEqual([3, 4, 5]);
  });
  it("fewer reported months than asked gives the ones there are; none gives none", () => {
    expect(lastMonthColumns(2, 1)).toEqual([1, 2]);
    expect(lastMonthColumns(0, 1)).toEqual([]);
  });
  it("a whole year reported ends at the twelfth month; another count is honoured", () => {
    expect(lastMonthColumns(12, 1)).toEqual([10, 11, 12]);
    expect(lastMonthColumns(12, 1, 2)).toEqual([11, 12]);
  });
});

describe("filledColumns", () => {
  it("the first 5 months with a value, skipping blanks, zeros and months not uploaded", () => {
    expect(filledColumns([1, 0, null, 2, 3, 4, 5, 6], 1)).toEqual([1, 4, 5, 6, 7]);
  });
  it("fewer filled months gives the ones there are; none gives none", () => {
    expect(filledColumns([null, 0, 7], 1)).toEqual([3]);
    expect(filledColumns([null, 0, undefined], 1)).toEqual([]);
  });
  it("another first column and count are honoured", () => {
    expect(filledColumns([1, 2, 3], 2, 2)).toEqual([2, 3]);
  });
});
