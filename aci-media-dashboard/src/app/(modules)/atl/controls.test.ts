import { describe, expect, it } from "vitest";
import { SELECT } from "./controls";

describe("SELECT", () => {
  const cls = SELECT.split(/\s+/);
  it("keeps the violet focus border in dark mode, where dark:border-input would otherwise win", () => {
    expect(cls).toEqual(expect.arrayContaining(["focus-visible:border-primary", "dark:border-input", "dark:focus-visible:border-primary"]));
  });
  it("is a card-coloured box with a light-mode gray-300 border", () => {
    expect(cls).toEqual(expect.arrayContaining(["border-gray-300", "bg-card", "text-foreground"]));
  });
});
