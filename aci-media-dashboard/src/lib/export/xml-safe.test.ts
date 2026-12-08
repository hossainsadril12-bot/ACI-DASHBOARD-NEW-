import { describe, expect, it } from "vitest";
import { xmlSafe } from "./xml-safe";

const ch = String.fromCharCode;

describe("xmlSafe", () => {
  it("removes control characters but keeps tab, LF and CR", () => {
    const bad = [0, 1, 8, 0x0b, 0x0c, 0x0e, 0x1f].map((n) => ch(n)).join("");
    expect(xmlSafe(`a${bad}b`)).toBe("ab");
    expect(xmlSafe("a\tb\nc\rd")).toBe("a\tb\nc\rd");
  });
  it("removes lone surrogates and U+FFFE/U+FFFF but keeps a valid pair", () => {
    expect(xmlSafe(`a${ch(0xd800)}b${ch(0xdc00)}c`)).toBe("abc");
    expect(xmlSafe(`a${ch(0xfffe)}${ch(0xffff)}b`)).toBe("ab");
    expect(xmlSafe("a\u{1F600}b")).toBe("a\u{1F600}b");
  });
  it("leaves ordinary text and markup characters alone (escaping is the writer's job)", () => {
    expect(xmlSafe("Salt & <Pepper> · 2025-26")).toBe("Salt & <Pepper> · 2025-26");
  });
});
