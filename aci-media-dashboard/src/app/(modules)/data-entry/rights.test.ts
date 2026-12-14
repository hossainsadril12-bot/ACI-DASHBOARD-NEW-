import { describe, expect, it } from "vitest";
import type { Person } from "@/auth/access";
import { dataEntryRights } from "./rights";

const staff = (role: "editor" | "viewer", mustChange = false, businesses: string[] | null = null): Person =>
  ({ kind: "staff", id: "ACI-1", name: "Rahim", role, sections: [], businesses, brands: null, mustChange });

// What 6 Data Entry draws for each person. The server checks again: requireDataEntry for uploads and entries,
// requireAdmin for restore, canEnterData and canGetSourceFiles for a download.
describe("dataEntryRights", () => {
  it("the admin uploads, enters data, restores old versions and downloads the files", () => {
    expect(dataEntryRights({ kind: "admin" })).toEqual({ enter: true, restore: true, download: true, lock: null });
  });
  it("an editor who sees every business uploads, enters data and downloads, but never restores", () => {
    expect(dataEntryRights(staff("editor"))).toEqual({ enter: true, restore: false, download: true, lock: null });
  });
  it("an editor limited to some businesses uploads and enters data, but gets no original files", () => {
    expect(dataEntryRights(staff("editor", false, ["salt"]))).toEqual({ enter: true, restore: false, download: false, lock: null });
  });
  it("a visitor only reads, and is asked to sign in", () => {
    expect(dataEntryRights({ kind: "visitor" })).toEqual({ enter: false, restore: false, download: false, lock: "sign-in" });
  });
  it("a viewer and an editor with a password to change only read, and are told their access is read only", () => {
    for (const p of [staff("viewer"), staff("editor", true)]) {
      expect(dataEntryRights(p)).toEqual({ enter: false, restore: false, download: false, lock: "read-only" });
    }
  });
});
