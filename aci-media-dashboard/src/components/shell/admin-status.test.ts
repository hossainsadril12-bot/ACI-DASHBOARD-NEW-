import fs from "node:fs";
import { describe, expect, it } from "vitest";

// Owner feedback, 13 Dec: Sign out keeps its outline (stroke) style but in the design system's red (--destructive).

const src = fs.readFileSync("src/components/shell/admin-status.tsx", "utf8");
const signOut = src.match(/<button type="submit"[^>]*>/)?.[0] ?? "";

describe("Sign out button", () => {
  it("is the outline button in the destructive red: red stroke and text, a light red wash on hover", () => {
    expect(signOut).toMatch(/variant: "outline"/);
    for (const cls of ["border-destructive/50", "text-destructive", "hover:bg-destructive/10", "hover:text-destructive"]) {
      expect(signOut).toContain(cls);
    }
  });
  it("uses the token, never a raw red", () => {
    expect(signOut).not.toMatch(/#[0-9a-f]{3,6}|red-\d{3}/i);
  });
});
