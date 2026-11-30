import { describe, expect, it } from "vitest";
import { FY_MEDIA } from "@/lib/manual/rules";
import { CHANNEL_COLORS, MEDIUM_BG, MEDIUM_EDGE, MEDIUM_TEXT } from "./channel-colors";

describe("MEDIUM_BG", () => {
  it("gives each FY medium the fill of its channel colour (Print uses PRESS)", () => {
    const code = { TV: "TV", Digital: "DIGITAL", Print: "PRESS", OOH: "OOH" } as const;
    for (const m of FY_MEDIA) expect(CHANNEL_COLORS[code[m]].split(" ")[0], m).toBe(MEDIUM_BG[m]);
  });
  it("edges only Print, whose amber-500 fill is under 3:1 on white, with a 1px amber-600 ring", () => {
    expect(MEDIUM_EDGE.Print).toBe("ring-1 ring-inset ring-amber-600");
    for (const m of FY_MEDIA.filter((x) => x !== "Print")) expect(MEDIUM_EDGE[m], m).toBe("");
  });
  it("gives each medium a text colour of the same hue, with a lighter shade of that hue in dark mode", () => {
    for (const m of FY_MEDIA) {
      const hue = MEDIUM_BG[m].replace(/^bg-(\w+)-\d+$/, "$1");
      expect(MEDIUM_TEXT[m], m).toMatch(new RegExp(`^text-${hue}-700 dark:text-${hue}-400$`));
    }
  });
});
