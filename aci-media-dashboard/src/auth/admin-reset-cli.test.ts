import { describe, expect, it } from "vitest";
import { createTestStore } from "@/store/test-store";
import { getAdminPasswordHash } from "./admin-credentials";
import { verifyPassword } from "./password";
import { runAdminReset } from "./admin-reset-cli";

const ENV_HASH = "$2a$12$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyzABCDE";

async function run(answers: string[]) {
  const store = await createTestStore();
  const out: string[] = [];
  const err: string[] = [];
  const queue = [...answers];
  const code = await runAdminReset({ ask: async () => queue.shift() ?? "", out: (s) => out.push(s), err: (s) => err.push(s), store });
  return { store, out, err, code };
}

describe("runAdminReset", () => {
  it("mismatch: exit 1, nothing changed", async () => {
    const r = await run(["a-long-password-1", "a-long-password-2"]);
    expect(r.code).toBe(1);
    expect(r.err.length).toBe(1);
    expect(r.out).toEqual([]);
    expect(await getAdminPasswordHash(r.store, ENV_HASH)).toBe(ENV_HASH);
  });

  it("short password: rule message, exit 1, nothing changed", async () => {
    const r = await run(["short", "short"]);
    expect(r.code).toBe(1);
    expect(r.err.join(" ")).toMatch(/12/);
    expect(await getAdminPasswordHash(r.store, ENV_HASH)).toBe(ENV_HASH);
  });

  it("success: prints the formatted code and the notice, new password verifies", async () => {
    const r = await run(["a-long-password-1", "a-long-password-1"]);
    expect(r.code).toBe(0);
    const text = r.out.join("\n");
    expect(text).toMatch(/[2-9A-Z]{4}(-[2-9A-Z]{4}){3}/);
    expect(text).toContain("Save this recovery code now. It is shown once. Every admin session was ended.");
    const live = await getAdminPasswordHash(r.store, ENV_HASH);
    expect(await verifyPassword("a-long-password-1", live)).toBe(true);
  });
});
