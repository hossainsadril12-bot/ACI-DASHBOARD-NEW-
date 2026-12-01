import { describe, it, expect, vi, afterEach } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { withRunFolder } from "./run-folder";

describe("the run folder of a recording", () => {
  const made: string[] = [];
  const runFolder = () => {
    const parent = mkdtempSync(path.join(os.tmpdir(), "run-folder-test-"));
    made.push(parent);
    const dir = path.join(parent, "run-123");
    mkdirSync(dir);
    writeFileSync(path.join(dir, "video.webm"), "his data");
    return { parent, dir };
  };
  afterEach(() => {
    vi.restoreAllMocks();
    for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it("is deleted after a successful recording, so the raw video of his data does not stay behind", async () => {
    const { dir } = runFolder();
    await expect(withRunFolder(dir, async () => "done")).resolves.toBe("done");
    expect(existsSync(dir)).toBe(false);
  });
  it("is kept, and its path printed, when the recording fails", async () => {
    const { dir } = runFolder();
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(withRunFolder(dir, async () => { throw new Error("demo failed"); })).rejects.toThrow("demo failed");
    expect(existsSync(dir)).toBe(true);
    expect(err.mock.calls.map((c) => String(c[0])).join("\n")).toContain(dir);
  });
  it("never deletes a folder that is not a run-<digits> folder", async () => {
    const { parent } = runFolder();
    await withRunFolder(parent, async () => "done");
    expect(existsSync(parent)).toBe(true);
  });
});
