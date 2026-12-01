import { describe, it, expect, vi, afterEach } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { parseEnv } from "node:util";

// The Playwright config checks need .env.local with NEON_DEV_ENDPOINT (the config refuses to load without it).
const envFile = path.resolve(__dirname, "../.env.local");
const hasDevEndpoint = existsSync(envFile) && Boolean(parseEnv(readFileSync(envFile, "utf8")).NEON_DEV_ENDPOINT);

describe("demo3 config", () => {
  it("is not picked up by the old demo config", async () => {
    const { readdirSync } = await import("node:fs");
    const specs = readdirSync(path.resolve(__dirname)).filter((f) => /\.spec\.ts$/.test(f));
    expect(specs).not.toContain("phase3-demo.spec.ts");
  });
  it("leaves the old demo config only the .spec.ts walkthroughs", async () => {
    const old = (await import("../playwright.demo.config")).default;
    const match = old.testMatch as RegExp;
    expect(match).toBeInstanceOf(RegExp);
    expect(match.test("live-demo.spec.ts")).toBe(true);
    expect(match.test("phase3.demo.ts")).toBe(false);
    expect(match.test("demo3-config.test.ts")).toBe(false);
  });
  it("writes every run into its own subfolder", async () => {
    delete process.env.DEMO_OUT_DIR;
    process.env.DEMO3_RUN_STAMP = "123";
    const { runDir } = await import("./demo3-paths");
    expect(runDir()).toBe(path.join(os.tmpdir(), "phase3-demo-runs", "run-123"));
  });
  it("takes a run stamp only when it is digits", async () => {
    delete process.env.DEMO_OUT_DIR;
    process.env.DEMO3_RUN_STAMP = "../../kept";
    const { runDir } = await import("./demo3-paths");
    const dir = runDir();
    expect(path.dirname(dir)).toBe(path.join(os.tmpdir(), "phase3-demo-runs"));
    expect(path.basename(dir)).toMatch(/^run-\d+$/);
    expect(process.env.DEMO3_RUN_STAMP).toMatch(/^\d+$/);
  });
});

describe.skipIf(!hasDevEndpoint)("playwright.demo3.config", () => {
  const load = async () => (await import("../playwright.demo3.config")).default;

  it("runs only the Phase 3 demo, under its own name", async () => {
    const config = await load();
    const chromium = config.projects!.find((p) => p.name === "chromium")!;
    for (const match of [config.testMatch, chromium.testMatch]) {
      expect(String(match)).toBe(String(/phase3\.demo\.ts/));
    }
  });
  it("removes the temp store after the run", async () => {
    expect((await load()).globalTeardown).toBe("./demo/demo3-teardown.ts");
  });
  it("binds the server to 127.0.0.1 only", async () => {
    const config = await load();
    const server = Array.isArray(config.webServer) ? config.webServer[0] : config.webServer!;
    expect(server.command).toBe("npx next build && npx next start -H 127.0.0.1 -p 3200");
    expect(server.url).toBe("http://127.0.0.1:3200");
    expect(config.use!.baseURL).toBe("http://127.0.0.1:3200");
  });
  it("lets the server use only the Neon dev branch", async () => {
    const { readFileSync } = await import("node:fs");
    const { parseEnv } = await import("node:util");
    const config = await load();
    const server = Array.isArray(config.webServer) ? config.webServer[0] : config.webServer!;
    const dev = parseEnv(readFileSync(path.resolve(__dirname, "../.env.local"), "utf8")).NEON_DEV_ENDPOINT;
    // Compared as a boolean so a failure never prints the endpoint.
    expect(Boolean(dev) && server.env?.NEON_EXPECTED_ENDPOINT === dev).toBe(true);
  });
  it("writes Playwright output into this run's subfolder", async () => {
    const { runDir } = await import("./demo3-paths");
    expect((await load()).outputDir).toBe(runDir());
  });
});

describe("demo3 teardown", () => {
  afterEach(() => vi.restoreAllMocks());

  it("the global teardown removes the store named by DEMO3_DATA_DIR", async () => {
    const { mkdtempSync } = await import("node:fs");
    const teardown = (await import("./demo3-teardown")).default;
    const dir = mkdtempSync(path.join(os.tmpdir(), "media-mind-e2e-demo3-wiring-"));
    const before = process.env.DEMO3_DATA_DIR;
    process.env.DEMO3_DATA_DIR = dir;
    try {
      await teardown();
      expect(existsSync(dir)).toBe(false);
    } finally {
      if (before === undefined) delete process.env.DEMO3_DATA_DIR;
      else process.env.DEMO3_DATA_DIR = before;
      // A failing run must not leave its folder behind.
      (await import("node:fs")).rmSync(dir, { recursive: true, force: true });
    }
  });
  it("names a leftover store folder in one line when the exit retry also fails", async () => {
    const fs = (await import("node:fs")).default;
    const { removeTempStore } = await import("./demo3-teardown");
    const dir = path.join(os.tmpdir(), "media-mind-e2e-demo3-locked");
    vi.spyOn(fs, "rmSync").mockImplementation(() => { throw new Error("EBUSY"); });
    let onExit: (() => void) | undefined;
    vi.spyOn(process, "once").mockImplementation(((event: string, fn: () => void) => { if (event === "exit") onExit = fn; return process; }) as typeof process.once);
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    removeTempStore(dir);
    expect(onExit, "a retry is set for exit").toBeTypeOf("function");
    expect(err).not.toHaveBeenCalled();
    onExit!();
    expect(err).toHaveBeenCalledTimes(1);
    expect(String(err.mock.calls[0][0])).toContain(dir);
    expect(String(err.mock.calls[0][0])).not.toContain("\n");
  });
  it("removes the run's temp store folder", async () => {
    const { mkdtempSync, existsSync } = await import("node:fs");
    const { removeTempStore } = await import("./demo3-teardown");
    const dir = mkdtempSync(path.join(os.tmpdir(), "media-mind-e2e-demo3-test-"));
    removeTempStore(dir);
    expect(existsSync(dir)).toBe(false);
  });
  it("leaves a temp folder whose name is not a media-mind-e2e store", async () => {
    const { mkdtempSync, existsSync, rmSync } = await import("node:fs");
    const { removeTempStore } = await import("./demo3-teardown");
    const dir = mkdtempSync(path.join(os.tmpdir(), "other-demo3-test-"));
    try {
      removeTempStore(dir);
      expect(existsSync(dir)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("leaves a media-mind-e2e folder that is not directly in the temp folder", async () => {
    const { mkdtempSync, mkdirSync, existsSync, rmSync } = await import("node:fs");
    const { removeTempStore } = await import("./demo3-teardown");
    const parent = mkdtempSync(path.join(os.tmpdir(), "demo3-parent-test-"));
    const dir = path.join(parent, "media-mind-e2e-nested");
    mkdirSync(dir);
    try {
      removeTempStore(dir);
      expect(existsSync(dir)).toBe(true);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
  it("does nothing without a folder", async () => {
    const { removeTempStore } = await import("./demo3-teardown");
    expect(() => removeTempStore(undefined)).not.toThrow();
  });
});
