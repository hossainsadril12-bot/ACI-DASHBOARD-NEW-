import { describe, expect, it } from "vitest";
import type { Person } from "@/auth/access";
import { dataEntryRights } from "./rights";

const staff = (role: "editor" | "viewer", mustChange = false): Person =>
  ({ kind: "staff", id: "ACI-1", name: "Rahim", role, sections: [], businesses: null, mustChange });

// What 6 Data Entry draws for each person. The server checks again: requireDataEntry for uploads and entries,
// requireAdmin for restore.
describe("dataEntryRights", () => {
  it("the admin uploads, enters data and restores old versions", () => {
    expect(dataEntryRights({ kind: "admin" })).toEqual({ enter: true, restore: true });
  });
  it("an editor uploads and enters data, but never restores", () => {
    expect(dataEntryRights(staff("editor"))).toEqual({ enter: true, restore: false });
  });
  it("a viewer, an editor with a password to change and a visitor only read", () => {
    for (const p of [staff("viewer"), staff("editor", true), { kind: "visitor" } as const]) {
      expect(dataEntryRights(p)).toEqual({ enter: false, restore: false });
    }
  });
});
