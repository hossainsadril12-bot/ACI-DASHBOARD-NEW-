import { test as setup, expect } from "@playwright/test";
import { E2E_ADMIN } from "./admin-credentials";

setup("sign in as the admin", async ({ page }) => {
  setup.setTimeout(60_000); // longer than the wait below, so that wait can run its full 30 seconds
  await page.goto("/sign-in");
  await page.getByLabel("Staff ID or user name").fill(E2E_ADMIN.user);
  await page.getByLabel("Password", { exact: true }).fill(E2E_ADMIN.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  // The first page of the run: the dev server builds Home cold, which a slow disk can stretch past 5 seconds.
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible({ timeout: 30_000 });
  await page.context().storageState({ path: "e2e/.auth/admin.json" });
});
