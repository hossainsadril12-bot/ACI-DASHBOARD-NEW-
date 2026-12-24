import fs from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import { ADMIN_LOCK_KEY, liftLock } from "../src/auth/lockout";
import { NAV_SECTIONS } from "../src/components/shell/nav-items";
import { E2E_ADMIN } from "./admin-credentials";
import { clickUntil, escapeRegExp } from "./helpers";
import { withE2eStore } from "./ooh-helpers";

// Phase 1 user flow (https://claude.ai/artifact/4dun3iBGTYWiDwicmX9E7h#phase-1), every box and arrow.
// Serial: the last test locks sign-in for 10 minutes on this throwaway server. The lock is lifted at the end:
// admin-recovery.spec.ts signs in on the same server, and must not depend on 10 minutes having passed.
test.describe.configure({ mode: "serial" });
test.afterAll(() => withE2eStore((store) => liftLock(store, ADMIN_LOCK_KEY)));

/** The menu's pages a visitor may read: all but 7.1 User Settings, which is the admin's. */
const OPEN_PAGES = NAV_SECTIONS.flatMap((s) => s.pages.map((p) => p.href)).filter((href) => href !== "/settings/users");
/** Addresses of pages that were removed on 22 Dec. */
const REMOVED = ["/old-home", "/old-settings", "/spend", "/performance", "/digital", "/competitors", "/uploads", "/billing"];

const errorPage = (page: Page) => page.getByText("This page could not load");
/** Each removed address answers 404 with the app's own not-found page, not the error page. */
const expectRemoved = async (page: Page) => {
  for (const p of REMOVED) {
    const res = await page.goto(p);
    expect(res?.status(), p).toBe(404);
    expect(new URL(page.url()).pathname, p).toBe(p);
    await expect(page.getByText("Page not found", { exact: true }), p).toBeVisible();
    await expect(errorPage(page), p).toHaveCount(0);
  }
};

test("viewer opens the link and reads every page without signing in", async ({ page }) => {
  test.setTimeout(180_000); // the dev server builds each page on its first visit
  expect(OPEN_PAGES).toContain("/plan");
  for (const p of OPEN_PAGES) {
    const res = await page.goto(p);
    expect(res?.status(), p).toBe(200);
    expect(page.url(), p).toMatch(new RegExp(`${escapeRegExp(p)}$`)); // read here, not sent to sign in
    await expect(page.locator("main h1").filter({ visible: true }).first(), p).toBeVisible();
    await expect(errorPage(page), p).toHaveCount(0);
  }
  await expect(page.getByRole("link", { name: "Login", exact: true })).toBeVisible();
});

test("viewer gets the not-found page on every removed address", async ({ page }) => {
  await expectRemoved(page);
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

// No page draws a visitor a form any more, so the form is opened as the admin and sent after the sign-in is gone.
test("viewer tries to change data and the server refuses", async ({ browser, baseURL }) => {
  const name = `E2E Viewer ${Date.now()}`;
  const context = await browser.newContext({ baseURL, storageState: "e2e/.auth/admin.json" });
  try {
    const page = await context.newPage();
    await page.goto("/businesses");
    const dialog = page.getByRole("dialog");
    await clickUntil(page.getByRole("button", { name: "Add business" }), dialog);
    // Positive control: as the admin the same form gets past the admin check, to the check on the name.
    await dialog.getByLabel("Business name").fill("   ");
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Names must be 1 to 120 characters.");

    await context.clearCookies();
    await dialog.getByLabel("Business name").fill(name);
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Only the admin can change data. Please sign in.");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Businesses & Brands" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Login", exact: true })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.getByText(name)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add business" })).toHaveCount(0);
  } finally {
    await context.close();
  }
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

  test("gets the not-found page on every removed address too", async ({ page }) => {
    await expectRemoved(page);
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible(); // signed in the whole time
  });

  test("on a phone the top bar fits: Sign out stays last and the page does not scroll sideways", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    for (const path of ["/", "/plan", "/data-entry"]) {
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
  await page.getByLabel("Password", { exact: true }).fill(password);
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
