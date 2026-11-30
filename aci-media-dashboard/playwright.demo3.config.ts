import os from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import { defineConfig, devices } from "@playwright/test";
import { E2E_ADMIN } from "./e2e/admin-credentials";

// Phase 3 live demo: a visible Chrome, slowed down, with a caption at every step, from an EMPTY temp store.
// Run: npm run demo:phase3. DEMO_HEADLESS=1 runs it without a window (to prove it passes); DEMO_VIDEO=1 records it;
// DEMO_PACE sets the seconds each caption stays (default 3); DEMO_PAUSE_ON_FAIL=1 pauses on a failed check.
// No Neon setup: the Phase 3 pages read only the local store, and the e2e admin signs in through the env below.
// Next 16 allows one `next dev` per folder (the dev server on 3000/3001 holds it), so this builds and runs `next start`.
const adminHash = "bcrypt:" + Buffer.from(bcrypt.hashSync(E2E_ADMIN.password, 10)).toString("base64url");
// Computed once in the main process (which starts the server) and kept for the workers through the environment.
process.env.DEMO3_DATA_DIR ??= path.join(os.tmpdir(), `media-mind-e2e-demo3-${process.pid}-${Date.now()}`);
const dataDir = process.env.DEMO3_DATA_DIR;
const PORT = 3200;
const video = process.env.DEMO_VIDEO === "1";
const videoDir = process.env.DEMO_VIDEO_DIR ?? path.join(os.tmpdir(), "phase3-demo-video");
const viewport = { width: 1440, height: 900 };

export default defineConfig({
  testDir: "./demo",
  testMatch: /phase3-demo\.spec\.ts/,
  timeout: 60 * 60_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [["list"]],
  ...(video ? { outputDir: videoDir } : {}),
  use: {
    baseURL: `http://localhost:${PORT}`,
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
      testMatch: /phase3-demo\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport },
      dependencies: ["admin-setup"],
    },
  ],
  webServer: {
    command: `npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 600_000,
    env: { MEDIA_MIND_DATA_DIR: dataDir, ADMIN_USER: E2E_ADMIN.user, ADMIN_PASSWORD_HASH: adminHash },
  },
});
