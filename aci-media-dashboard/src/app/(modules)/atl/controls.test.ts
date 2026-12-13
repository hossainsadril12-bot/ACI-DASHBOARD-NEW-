import { describe, expect, it } from "vitest";
import { SELECT, SHOW } from "./controls";

describe("SHOW", () => {
  it("has 32 px padding on each side (owner feedback, 13 Dec): every Show button shares this class", () => {
    const cls = SHOW.split(/\s+/);
    expect(cls).toContain("px-8");
    expect(cls).not.toContain("px-4");
  });
});

describe("SELECT", () => {
  const cls = SELECT.split(/\s+/);
  it("keeps the green focus border and ring", () => {
    expect(cls).toEqual(expect.arrayContaining(["focus-visible:border-ring", "focus-visible:ring-3", "focus-visible:ring-ring/20"]));
  });
  it("is a card-coloured box with the input-token border", () => {
    expect(cls).toEqual(expect.arrayContaining(["border-input", "bg-card", "text-foreground"]));
    expect(cls).not.toContain("border-gray-300");
  });
});
