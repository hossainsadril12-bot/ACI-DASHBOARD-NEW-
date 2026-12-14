import { describe, expect, it } from "vitest";
import { CODE_ALPHABET, CODE_LENGTH, formatCode, generateCode, isWellFormedCode, normaliseCode } from "./recovery-code";

describe("recovery code helpers", () => {
  it("generates 16-character codes from the alphabet, never repeating", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const c = generateCode();
      expect(c).toHaveLength(CODE_LENGTH);
      for (const ch of c) expect(CODE_ALPHABET).toContain(ch);
      seen.add(c);
    }
    expect(seen.size).toBe(200);
  });

  it("formats as four groups of four", () => {
    expect(formatCode("P3VW8KTN2HQDMX6R")).toBe("P3VW-8KTN-2HQD-MX6R");
  });

  it("normalises spaces, dashes and case", () => {
    expect(normaliseCode(" p3vw-8ktn 2hqd-mx6r ")).toBe("P3VW8KTN2HQDMX6R");
  });

  it("checks well-formedness", () => {
    expect(isWellFormedCode("P3VW8KTN2HQDMX6R")).toBe(true);
    expect(isWellFormedCode(" p3vw-8ktn 2hqd-mx6r ")).toBe(true);
    expect(isWellFormedCode("P3VW8KTN2HQDMX6")).toBe(false);
    for (const bad of ["O", "0", "1", "I", "L"]) expect(isWellFormedCode("P3VW8KTN2HQDMX6" + bad)).toBe(false);
  });
});
