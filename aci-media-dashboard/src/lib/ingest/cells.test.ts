import { describe, expect, it } from "vitest";
import { isBlank, readNum } from "./cells";

describe("readNum", () => {
  it.each([
    [1200, 1200], [0, 0], [-3.5, -3.5],
    ["12,000", 12000], [" 5000 ", 5000], ["1,234,567.89", 1234567.89], ["-2,500", -2500], ["0.75", 0.75], [".5", 0.5],
  ])("reads %j as %d, no warning", (v, n) => expect(readNum(v)).toEqual({ n, junk: false }));
  it.each([
    ["5000/-", 5000], ["Tk 5,000", 5000], ["Tk. 5,000/-", 5000], ["BDT5000", 5000], ["bdt 1,200.50", 1200.5], ["৳ 5,000", 5000], ["৳5000/-", 5000], ["TK 7 /-", 7],
  ])("reads money notation %j as %d, no warning", (v, n) => expect(readNum(v)).toEqual({ n, junk: false }));
  it.each([["Tk"], ["/-"], ["Tk /-"], ["Tk 12k"], ["Rs 5,000"], ["5,000 Tk"], ["Tk Tk 5"]])("reads %j as junk", (v) => expect(readNum(v)).toEqual({ n: 0, junk: true }));
  it.each([[null], [undefined], [""], ["   "], ["-"], ["–"], ["—"], [" - "], ["NA"], ["N/A"], ["n/a"], [" na "]])("reads %j as 0, no warning", (v) =>
    expect(readNum(v)).toEqual({ n: 0, junk: false }));
  it.each([["12,000 tk"], ["abc"], ["N/B"], ["NAN"], ["12,00"], ["1,2345"], ["12k"], ["#N/A"], [true], [Number.NaN], [Infinity]])("reads %j as junk, 0", (v) =>
    expect(readNum(v)).toEqual({ n: 0, junk: true }));
});

describe("isBlank", () => {
  it("is true only for null, undefined and empty text", () => {
    expect([null, undefined, "", "  "].map(isBlank)).toEqual([true, true, true, true]);
    expect([0, "-", "x"].map(isBlank)).toEqual([false, false, false]);
  });
});
