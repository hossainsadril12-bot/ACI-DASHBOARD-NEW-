import { describe, it, expect } from "vitest";
import { chapterLabel, hasFigure, langArg, parseLang, textOf } from "./lang";
import { line } from "./phase3-script";

describe("video language", () => {
  it("parses bn and en, falls back when unset, and refuses anything else", () => {
    expect(parseLang(undefined, "bn")).toBe("bn");
    expect(parseLang("", "en")).toBe("en");
    expect(parseLang("en", "bn")).toBe("en");
    expect(parseLang("bn", "en")).toBe("bn");
    expect(() => parseLang("fr", "bn")).toThrow('Unknown language "fr"');
  });
  it("reads --lang from the command line and leaves the other arguments", () => {
    expect(langArg(["--lang", "en", "D:/clips"], "bn")).toEqual({ lang: "en", rest: ["D:/clips"] });
    expect(langArg(["--silent"], "en")).toEqual({ lang: "en", rest: ["--silent"] });
    expect(() => langArg(["--lang"], "bn")).toThrow("--lang needs bn or en");
    expect(() => langArg(["--lang", "xx"], "bn")).toThrow('Unknown language "xx"');
  });
  it("labels the chapter in the chosen language", () => {
    expect(chapterLabel(3, "en")).toBe("Chapter 3 / 10");
    expect(chapterLabel(10, "bn")).toBe("অধ্যায় 10 / 10");
  });
  it("picks the line's text in the chosen language", () => {
    const l = line("home-empty");
    expect(textOf(l, "en")).toBe(l.en);
    expect(textOf(l, "bn")).toBe(l.bn);
  });
});

describe("figure guard (whole tokens)", () => {
  it("finds a figure that stands as its own token", () => {
    expect(hasFigure("names 26 TV channels", "26")).toBe(true);
    expect(hasFigure("Grand total 129.96, exactly the cell", "129.96")).toBe(true);
    expect(hasFigure("and Oct'26 is 39.33.", "39.33")).toBe(true);
    expect(hasFigure("PO value 1,814.46 BDT Mn", "1,814.46")).toBe(true);
    expect(hasFigure("Spend $171,493 over 424 ads", "$171,493")).toBe(true);
    expect(hasFigure("Hygiene's Digital spend", "Hygiene")).toBe(true);
    expect(hasFigure("says Total TV Channel: 25.", "Total TV Channel: 25")).toBe(true);
    expect(hasFigure("TV channels on air (26). Please", "TV channels on air (26)")).toBe(true);
  });
  it("finds a figure before a Bangla suffix", () => {
    expect(hasFigure("35টি channel", "35")).toBe(true);
    expect(hasFigure("Oct'26-এ 39.33", "Oct'26")).toBe(true);
  });
  it("does not find a figure inside a longer token", () => {
    expect(hasFigure("The calendar's Oct'26 sheet", "26")).toBe(false);
    expect(hasFigure("Oct'26 sheet", "Oct")).toBe(false);
    expect(hasFigure("TV Jul'26", "Jul")).toBe(false);
    expect(hasFigure("PO value 1,814.46", "814.46")).toBe(false);
    expect(hasFigure("PO value 1,814.46", "1,814")).toBe(false);
    expect(hasFigure("page 12.3", "2.3")).toBe(false);
    expect(hasFigure("Phase 34", "Phase 3")).toBe(false);
  });
  it("finds a later whole occurrence after an embedded one", () => {
    expect(hasFigure("Oct'26 sheet names 26 TV channels", "26")).toBe(true);
  });
  it("catches a changed figure in px-08 that substring matching would miss (mutation proof)", () => {
    const real = line("px-08-channels").en;
    expect(hasFigure(real, "26"), "positive control: the real line says 26").toBe(true);
    const mutated = real.replace(/\b26 TV\b/, "27 TV");
    expect(mutated).not.toBe(real);
    expect(mutated.includes("26"), "a substring check would still pass, on Oct'26").toBe(true);
    expect(hasFigure(mutated, "26")).toBe(false);
  });
});
