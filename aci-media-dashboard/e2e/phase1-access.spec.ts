import fs from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import { E2E_ADMIN } from "./admin-credentials";

// Phase 1 user flow (https://claude.ai/artifact/4dun3iBGTYWiDwicmX9E7h#phase-1), every box and arrow.
// Serial: the last test locks sign-in for 10 minutes on this throwaway server.
test.describe.configure({ mode: "serial" });

test("viewer opens the link and reads every page without signing in", async ({ page }) => {
  for (const p of ["/", "/spend", "/performance", "/digital", "/competitors", "/billing", "/uploads", "/data-entry", "/settings", "/old-settings"]) {
    const res = await page.goto(p);
    expect(res?.status(), p).toBeLessThan(400);
  }
  await expect(page.getByRole("link", { name: "Login", exact: true })).toBeVisible();
});

test("viewer sees a Login button at the far right, and no admin-only chrome", async ({ page }) => {
  await page.goto("/");
  const login = page.getByRole("link", { name: "Login", exact: true });
  await expect(login).toBeVisible();
  // Last item in the top bar's right-hand group, so it sits in the far-right corner.
  await expect(page.getByTestId("topbar-actions").locator("> *").last()).toHaveText("Login");
  // Big enough to read as the button it is (same height as the page's primary buttons).
  const box = (await login.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(36);
  expect(box.width).toBe(104);
  await expect(page.getByText("Single user")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Quick actions" })).toHaveCount(0);
  await login.click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("viewer tries to change data and the server refuses", async ({ page }) => {
  const vendor = `E2E Viewer ${Date.now()}`;
  await page.goto("/old-settings");
  await page.getByLabel("Vendor name").fill(vendor);
  await page.getByRole("button", { name: "Add vendor" }).click();
  await expect(page.locator("p[role=alert]")).toHaveText("Only the admin can change data. Please sign in.");
  await page.reload();
  await expect(page.getByText(vendor)).toHaveCount(0);
});

test("viewer cannot download a backup", async ({ request }) => {
  const res = await request.get("/api/backup");
  expect(res.status()).toBe(403);
  expect(await res.text()).toBe("Only the admin can download a backup. Please sign in.");
});

test.describe("signed-in admin", () => {
  test.use({ storageState: "e2e/.auth/admin.json" });

  test("sees Sign out, downloads one backup file", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    // Sign out takes the Login button's place in the far-right corner; no "Admin" pill, no sidebar footer.
    await expect(page.getByTestId("topbar-actions").locator("> *").last()).toContainText("Sign out");
    await expect(page.getByText("Admin", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Single user")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Quick actions" }).first()).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download backup" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^media-mind-backup-.*\.db$/);
    const head = (await fs.readFile(await download.path())).subarray(0, 16).toString("latin1");
    expect(head).toBe("SQLite format 3\u0000");
  });

  test("on a phone the top bar fits: Sign out stays last and the page does not scroll sideways", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    for (const path of ["/", "/uploads", "/data-entry"]) {
      await page.goto(path);
      await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
      await expect(page.getByTestId("topbar-actions").locator("> *").last()).toContainText("Sign out");
      await page.waitForLoadState("networkidle");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    }
  });
});

/** One sign-in try, waiting for the server's answer: every wrong try shows the same message, so the alert alone cannot
 *  tell one try from the next. */
async function tryPassword(page: Page, password: string) {
  await page.getByLabel("Staff ID or user name").fill(E2E_ADMIN.user);
  await page.getByLabel("Password").fill(password);
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/sign-in"),
    page.getByRole("button", { name: "Sign in" }).click(),
  ]);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
}

test("admin password: every wrong try gets the same message, the 5th locks, and the right password is refused while locked", async ({ page }) => {
  await page.goto("/sign-in");
  for (let i = 0; i < 4; i++) {
    await tryPassword(page, "wrong-password-123");
    await expect(page.locator("p[role=alert]")).toHaveText("Wrong staff ID or password.");
  }
  await tryPassword(page, "wrong-password-123");
  await expect(page.locator("p[role=alert]")).toContainText("Too many wrong tries. Sign-in is locked until");

  await tryPassword(page, E2E_ADMIN.password);
  await expect(page.locator("p[role=alert]")).toContainText("Too many wrong tries");
  await expect(page).toHaveURL(/\/sign-in$/);
});
