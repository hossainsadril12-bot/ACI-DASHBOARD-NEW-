import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// Next skips the page gate (src/proxy.ts) for a request that knows the build's preview id, and the image is public.
// So the server must never run with the keys that are in the image.
const SCRIPT = path.resolve("scripts/server/new-keys.mjs");
const ENTRYPOINT = path.resolve("scripts/server/entrypoint.sh");
const OLD = { previewModeId: "a".repeat(32), previewModeSigningKey: "b".repeat(64), previewModeEncryptionKey: "c".repeat(64) };
const MANIFEST = { version: 4, routes: { "/": { dataRoute: "/index.rsc" } }, dynamicRoutes: {}, notFoundRoutes: [], preview: OLD };
const FILES = ["server/preview-props.json", "prerender-manifest.json"];

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** A folder with the two files of a build that hold the keys. */
function app() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mm-keys-test-"));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, ".next", "server"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".next", FILES[0]), JSON.stringify(OLD));
  fs.writeFileSync(path.join(dir, ".next", FILES[1]), JSON.stringify(MANIFEST));
  return dir;
}
const read = (dir: string, file: string) => JSON.parse(fs.readFileSync(path.join(dir, ".next", file), "utf8"));
const run = (cwd: string) => spawnSync(process.execPath, [SCRIPT], { cwd, encoding: "utf8" });

describe("new-keys.mjs", () => {
  it("replaces all three keys with new random ones of the same shape, in both files", () => {
    const dir = app();
    expect(run(dir).status).toBe(0);
    const keys = read(dir, FILES[0]);
    expect(Object.keys(keys)).toEqual(Object.keys(OLD));
    expect(keys.previewModeId).toMatch(/^[0-9a-f]{32}$/);
    expect(keys.previewModeSigningKey).toMatch(/^[0-9a-f]{64}$/);
    expect(keys.previewModeEncryptionKey).toMatch(/^[0-9a-f]{64}$/);
    for (const k of Object.keys(OLD) as (keyof typeof OLD)[]) expect(keys[k]).not.toBe(OLD[k]);
    expect(keys.previewModeSigningKey).not.toBe(keys.previewModeEncryptionKey);
    expect(read(dir, FILES[1])).toEqual({ ...MANIFEST, preview: keys });
    expect(fs.readdirSync(path.join(dir, ".next", "server"))).toEqual(["preview-props.json"]); // no half-made file
  });

  it("makes other keys at every start", () => {
    const dir = app();
    run(dir);
    const first = read(dir, FILES[0]);
    run(dir);
    expect(read(dir, FILES[0]).previewModeId).not.toBe(first.previewModeId);
  });

  it.each(FILES)("fails when %s is missing or not as expected, so the server does not start", (file) => {
    const dir = app();
    fs.writeFileSync(path.join(dir, ".next", file), "{}");
    expect(run(dir).status).toBe(1);
    fs.rmSync(path.join(dir, ".next", file));
    expect(run(dir).status).toBe(1);
  });

  it("fails when another file of the build also holds the old id", () => {
    const dir = app();
    fs.writeFileSync(path.join(dir, ".next", "server", "other.js"), `const id = "${OLD.previewModeId}"`);
    const r = run(dir);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("other.js");
    expect(r.stderr).not.toContain(OLD.previewModeId);
  });
});

const hasSh = spawnSync("sh", ["-c", "exit 0"]).status === 0;
describe.skipIf(!hasSh)("entrypoint.sh", () => {
  /** Runs the entrypoint with a pretend `node` that writes down what it was asked, and fails when that has `failOn` in it. */
  function start(args: string[], failOn = "nothing") {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mm-entry-test-"));
    dirs.push(dir);
    fs.writeFileSync(path.join(dir, "node"), `#!/bin/sh\necho "node $*"\ncase "$*" in *${failOn}*) exit 1 ;; esac\n`, { mode: 0o755 });
    const slashes = dir.replace(/\\/g, "/");
    const bin = process.platform === "win32" ? slashes.replace(/^([A-Za-z]):/, (_, d: string) => `/${d.toLowerCase()}`) : slashes;
    const r = spawnSync("sh", ["-c", `PATH="${bin}:$PATH"; . "$0"`, ENTRYPOINT.replace(/\\/g, "/"), ...args], { encoding: "utf8" });
    return { status: r.status, asked: r.stdout.trim().split("\n") };
  }

  it("makes new keys before the server starts", () => {
    expect(start(["node", "server.js"])).toEqual({ status: 0, asked: ["node /app/commands/new-keys.cjs", "node server.js"] });
  });
  it("does not start the server when the keys could not be made", () => {
    const r = start(["node", "server.js"], "new-keys");
    expect(r.status).not.toBe(0);
    expect(r.asked).toEqual(["node /app/commands/new-keys.cjs"]);
  });
  it("runs the server commands by their short names", () => {
    expect(start(["backup", "--once"]).asked).toEqual(["node --disable-warning=ExperimentalWarning /app/commands/backup.cjs --once"]);
  });
});
