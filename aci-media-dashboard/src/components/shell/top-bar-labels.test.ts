import fs from "node:fs";
import { describe, expect, it } from "vitest";

// Owner feedback, 13 Dec (spec: docs/spine/specs/2026-12-13-topbar-labels-design.md): the date looked like a button
// that did nothing, so it is plain text. The "BDT · with VAT" badge is not in the PRD (every number shows its own
// unit, USD on 2.2) and was wrong on the Digital page, so it is gone.

const src = fs.readFileSync("src/components/shell/top-bar.tsx", "utf8");
const dateTag = src.match(/<span data-testid="topbar-date"[^>]*>/)?.[0] ?? "";

describe("top bar labels", () => {
  it("shows today's date as plain text, not a bordered pill", () => {
    expect(dateTag).not.toBe("");
    expect(dateTag).not.toMatch(/\bborder(-\S+)?\b|\brounded(-\S+)?\b|\bp[xy]?-\d/);
    expect(dateTag).toMatch(/\btext-muted-foreground\b/);
  });
  it("has no BDT · with VAT badge", () => {
    expect(src).not.toMatch(/with VAT/);
  });
});
