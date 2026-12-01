import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseEnv } from "node:util";
import bcrypt from "bcryptjs";
import { defineConfig, devices } from "@playwright/test";
import { E2E_ADMIN } from "./e2e/admin-credentials";
import { runDir } from "./demo/demo3-paths";

// Phase 3 live demo: a visible Chrome, slowed down, with a caption at every step, from an EMPTY temp store.
// Run: npm run demo:phase3. DEMO_HEADLESS=1 runs it without a window (to prove it passes); DEMO_VIDEO=1 records it;
// DEMO_PACE sets the seconds each caption stays (default 3); DEMO_PAUSE_ON_FAIL=1 pauses on a failed check.
// Output (videos, traces) goes into a fresh run subfolder (demo/demo3-paths.ts), so a kept folder is never emptied.
// No Neon setup: the Phase 3 pages read only the local store, and the e2e admin signs in through the env below.
// The server may still open Neon, so it is told to expect the dev endpoint and refuses any other branch.
// Next 16 allows one `next dev` per folder (the dev server on 3000/3001 holds it), so this builds and runs `next start`,
// bound to 127.0.0.1 only. The temp store is removed after the run (demo/demo3-teardown.ts).
const adminHash = "bcrypt:" + Buffer.from(bcrypt.hashSync(E2E_ADMIN.password, 10)).toString("base64url");
// Computed once in the main process (which starts the server) and kept for the workers through the environment.
process.env.DEMO3_DATA_DIR ??= path.join(os.tmpdir(), `media-mind-e2e-demo3-${process.pid}-${Date.now()}`);
const dataDir = process.env.DEMO3_DATA_DIR;
const envFile = path.join(__dirname, ".env.local");
const devEndpoint = fs.existsSync(envFile) ? parseEnv(fs.readFileSync(envFile, "utf8")).NEON_DEV_ENDPOINT : undefined;
if (!devEndpoint) throw new Error("The Phase 3 demo runs only against the Neon dev branch. Set NEON_DEV_ENDPOINT in .env.local.");
const HOST = "127.0.0.1";
const PORT = 3200;
const ORIGIN = `http://${HOST}:${PORT}`;
const video = process.env.DEMO_VIDEO === "1";
const viewport = { width: 1440, height: 900 };

export default defineConfig({
  testDir: "./demo",
  testMatch: /phase3\.demo\.ts/,
  globalTeardown: "./demo/demo3-teardown.ts",
  timeout: 60 * 60_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [["list"]],
  outputDir: runDir(),
  use: {
    baseURL: ORIGIN,
    headless: process.env.DEMO_HEADLESS === "1",
    viewport,
    launchOptions: { slowMo: 300 },
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
    ...(video ? { video: { mode: "on" as const, size: viewport } } : {}),
  },
  projects: [
    { name: "admin-setup", testDir: "./e2e", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      testMatch: /phase3\.demo\.ts/,
      use: { ...devices["Desktop Chrome"], viewport },
      dependencies: ["admin-setup"],
    },
  ],
  webServer: {
    command: `npx next build && npx next start -H ${HOST} -p ${PORT}`,
    url: ORIGIN,
    reuseExistingServer: false,
    timeout: 600_000,
    env: {
      MEDIA_MIND_DATA_DIR: dataDir,
      ADMIN_USER: E2E_ADMIN.user,
      ADMIN_PASSWORD_HASH: adminHash,
      NEON_EXPECTED_ENDPOINT: devEndpoint,
    },
  },
});
