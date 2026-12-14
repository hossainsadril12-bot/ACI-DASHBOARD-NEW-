import os from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import { defineConfig, devices } from "@playwright/test";
import { E2E_ADMIN } from "./e2e/admin-credentials";

// A dedicated dev server on port 3100 with a fresh temp store and a test-only admin,
// so e2e never uses a real data folder or the real admin password.
const adminHash = "bcrypt:" + Buffer.from(bcrypt.hashSync(E2E_ADMIN.password, 10)).toString("base64url");
// Computed once and shared with global-setup and global-teardown (which removes it) through the environment.
process.env.E2E_DATA_DIR ??= path.join(os.tmpdir(), `media-mind-e2e-${process.pid}-${Date.now()}`);
const dataDir = process.env.E2E_DATA_DIR;

export default defineConfig({
  // One dev server and one shared Neon dev branch: run specs one at a time.
  workers: 1,
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  use: { baseURL: "http://localhost:3100" },
  projects: [
    { name: "admin-setup", testMatch: /auth\.setup\.ts/ },
    // Phase 3 shell flow: runs first, on the empty store. Creates no businesses, brands or categories and uploads nothing.
    {
      name: "empty-store",
      use: { ...devices["Desktop Chrome"], storageState: "e2e/.auth/admin.json" },
      testMatch: /phase3-shell\.spec\.ts/,
      dependencies: ["admin-setup"],
    },
    // Runs before every other spec, so it starts with the empty business, brand and ATL category lists.
    {
      name: "fresh-store",
      use: { ...devices["Desktop Chrome"], storageState: "e2e/.auth/admin.json" },
      testMatch: /phase2c-.*\.spec\.ts/,
      dependencies: ["admin-setup", "empty-store"],
    },
    // Phase 4 walk: starts with no OOH sites, so it runs before the specs that seed them. At the end it seeds his 40
    // sites, the baseline ooh-edit.spec.ts expects.
    {
      name: "ooh-walk",
      use: { ...devices["Desktop Chrome"], storageState: "e2e/.auth/admin.json" },
      testMatch: /phase4-walk\.spec\.ts/,
      dependencies: ["admin-setup", "fresh-store"],
    },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], storageState: "e2e/.auth/admin.json" },
      dependencies: ["admin-setup", "fresh-store", "ooh-walk"],
      testIgnore: [/phase1-.*\.spec\.ts/, /phase2c-.*\.spec\.ts/, /phase3-shell\.spec\.ts/, /phase4-walk\.spec\.ts/, /mobile\.spec\.ts/, /admin-recovery\.spec\.ts/],
    },
    { name: "phase1-flow", use: { ...devices["Desktop Chrome"] }, testMatch: /phase1-.*\.spec\.ts/, dependencies: ["admin-setup"] },
    // The phone layout (375 x 812, light and dark) and the desktop check, signed in as the e2e admin. After ooh-walk: it
    // seeds his files (OOH sites among them), and ooh-walk must start with none.
    {
      name: "mobile",
      use: { ...devices["Desktop Chrome"], storageState: "e2e/.auth/admin.json" },
      testMatch: /mobile\.spec\.ts/,
      dependencies: ["admin-setup", "fresh-store", "ooh-walk"],
    },
    // Ends every admin session (it makes and uses recovery codes), so it signs in itself and runs after every other project.
    {
      name: "admin-recovery",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /admin-recovery\.spec\.ts/,
      dependencies: ["admin-setup", "empty-store", "fresh-store", "ooh-walk", "chromium", "phase1-flow", "mobile"],
    },
  ],
  webServer: {
    command: "npx next dev -p 3100",
    url: "http://localhost:3100",
    reuseExistingServer: false,
    timeout: 120000,
    env: { MEDIA_MIND_DATA_DIR: dataDir, ADMIN_USER: E2E_ADMIN.user, ADMIN_PASSWORD_HASH: adminHash },
  },
});
