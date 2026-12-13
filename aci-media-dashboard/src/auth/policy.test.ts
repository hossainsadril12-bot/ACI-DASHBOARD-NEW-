import { describe, expect, it } from "vitest";
import * as policy from "./policy";

describe("policy", () => {
  it("lets everyone read and only the admin write", () => {
    expect(policy.can({ kind: "viewer" }, "read")).toBe(true);
    expect(policy.can({ kind: "viewer" }, "write")).toBe(false);
    expect(policy.can({ kind: "admin" }, "read")).toBe(true);
    expect(policy.can({ kind: "admin" }, "write")).toBe(true);
  });

  it("no longer carries a per-person switch: per-person access lives in access.ts", () => {
    expect(Object.keys(policy).sort()).toEqual(["can"]);
  });
});
