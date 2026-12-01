import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { SCRIPT, line } from "./phase3-script";

describe("phase 3 script", () => {
  it("has unique ids and every chapter 1 to 10 opens with a card", () => {
    expect(new Set(SCRIPT.map((l) => l.id)).size).toBe(SCRIPT.length);
    for (let c = 1; c <= 10; c++) expect(SCRIPT.find((l) => l.chapter === c)?.kind, `chapter ${c}`).toBe("card");
  });
  it("every line has Bangla and English text and no password", () => {
    for (const l of SCRIPT) {
      expect(l.bn.trim(), l.id).not.toBe("");
      expect(l.en.trim(), l.id).not.toBe("");
      expect(/[ঀ-৿]/.test(l.bn), `${l.id} is Bangla`).toBe(true);
      expect(`${l.bn} ${l.en}`.toLowerCase()).not.toMatch(/password|e2e-only/);
    }
  });
  it("every English line is caption and voice text: non-empty, no Bangla characters", () => {
    for (const l of SCRIPT) {
      expect(l.en.trim(), l.id).not.toBe("");
      expect(/[ঀ-৿]/.test(l.en), `${l.id} has no Bangla`).toBe(false);
    }
  });
  it("the English says the same numbers as the Bangla", () => {
    const numbers = (s: string) => (s.match(/\d+(?:[.,]\d+)*/g) ?? []).sort();
    for (const l of SCRIPT) expect(numbers(l.en), l.id).toEqual(numbers(l.bn));
  });
  it("the demo uses every line and no unknown id", () => {
    const demo = readFileSync(path.resolve(__dirname, "../phase3.demo.ts"), "utf8");
    const used = [...demo.matchAll(/\b(?:say|card)\(page, "([a-z0-9-]+)"/g)].map((m) => m[1]);
    expect(new Set(used)).toEqual(new Set(SCRIPT.map((l) => l.id)));
  });
  it("the demo shows DEMO_LANG text and checks figures as whole tokens", () => {
    const demo = readFileSync(path.resolve(__dirname, "../phase3.demo.ts"), "utf8");
    expect(demo).toContain('parseLang(process.env.DEMO_LANG, "bn")');
    expect(demo).toMatch(/expect\(hasFigure\(text, f\)/);
    expect(demo).not.toMatch(/\.toContain\(f\)/);
    expect(demo).not.toMatch(/\bl\.(bn|en)\b/);
  });
  it("chapter 9 has one line per client data check px-03 to px-09", () => {
    const ch9 = SCRIPT.filter((l) => l.chapter === 9 && l.kind === "line").map((l) => l.id);
    for (const px of ["px-03", "px-04", "px-05", "px-06", "px-07", "px-08", "px-09"]) expect(ch9.some((id) => id.startsWith(px)), px).toBe(true);
  });
  it("line() refuses an unknown id", () => {
    expect(() => line("nope")).toThrow("Unknown script line: nope");
  });
  // Beyond the brief: the shape the demo and the clip step lean on.
  it("ids are kebab-case, chapters run 1 to 10 in order, and only the first line of a chapter is a card", () => {
    let last = 0;
    for (const l of SCRIPT) {
      expect(l.id, l.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(l.chapter, l.id).toBeGreaterThanOrEqual(last);
      expect(l.chapter, l.id).toBeLessThanOrEqual(10);
      expect(l.kind === "card", l.id).toBe(l.chapter !== last);
      last = l.chapter;
    }
  });
  it("chapter 9 stays calm: no 'wrong' or 'error', in either language", () => {
    for (const l of SCRIPT.filter((x) => x.chapter === 9)) {
      expect(l.en.toLowerCase(), l.id).not.toMatch(/\bwrong\b|\berror\b|\bmistake\b|\bincorrect\b/);
      expect(l.bn, l.id).not.toMatch(/ভুল|ত্রুটি/);
    }
  });
  it("the closing card names Phase 4 and the OOH map", () => {
    const close = SCRIPT.filter((l) => l.chapter === 10);
    expect(close.map((l) => `${l.bn} ${l.en}`).join(" ")).toMatch(/Phase 4/);
    expect(close.map((l) => l.en).join(" ")).toMatch(/OOH map/);
  });
  it("line() returns the line by id", () => {
    expect(line(SCRIPT[0].id)).toBe(SCRIPT[0]);
  });
});
