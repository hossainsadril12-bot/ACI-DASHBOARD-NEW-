import os from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { register } from "./instrumentation";

// Start-up needs the store settings and nothing else: no database address, no outside service.
const start = (over: Record<string, string> = {}) => {
  const env: Record<string, string> = {
    NEXT_RUNTIME: "nodejs",
    MEDIA_MIND_DATA_DIR: path.join(os.tmpdir(), "media-mind-start-up-check"),
    ADMIN_USER: "test-admin",
    ADMIN_PASSWORD_HASH: "bcrypt:" + Buffer.from(bcrypt.hashSync("only-for-this-test", 4)).toString("base64url"),
    ...over,
  };
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return register();
};
afterEach(() => vi.unstubAllEnvs());

describe("register", () => {
  it("starts with only the store settings", async () => {
    await expect(start()).resolves.toBeUndefined();
  });
  it("still refuses to start without a data folder or a proper admin hash", async () => {
    await expect(start({ MEDIA_MIND_DATA_DIR: "" })).rejects.toThrow(/MEDIA_MIND_DATA_DIR is not set/);
    await expect(start({ ADMIN_PASSWORD_HASH: "plain" })).rejects.toThrow(/ADMIN_PASSWORD_HASH/);
  });
});
