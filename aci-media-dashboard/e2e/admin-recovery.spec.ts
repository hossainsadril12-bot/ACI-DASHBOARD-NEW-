import { test, expect, type Page } from "@playwright/test";
import { E2E_ADMIN } from "./admin-credentials";

// The admin forgets the password and resets it with a recovery code. Runs in its own project (no shared session):
// every step here ends admin sessions. It puts the password back at the end, though the real protection is the fresh
// temp store each run gets (see playwright.config.ts): a run that stops half way leaves nothing behind.
const NEW_PASSWORD = "e2e-recovered-Password-7421";

const signIn = async (page: Page, password: string) => {
  await page.goto("/sign-in");
  await page.getByLabel("Staff ID or user name").fill(E2E_ADMIN.user);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
};
/** signOutAction redirects to "/", which shows the page or the sign-in page; either way the Sign out button is gone. */
const signOut = async (page: Page) => {
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL((url) => ["/", "/sign-in"].includes(url.pathname));
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
};
const fillReset = async (page: Page, code: string, password: string) => {
  await page.goto("/sign-in/reset");
  await page.getByLabel("Admin user name").fill(E2E_ADMIN.user);
  await page.getByLabel("Recovery code").fill(code);
  await page.getByLabel("New password", { exact: true }).fill(password);
  await page.getByLabel("Repeat new password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Reset password" }).click();
};
/** The code in the recovery code box (the one on screen), not any other code element on the page. */
const shownCode = async (page: Page) => (await page.getByTestId("recovery-code").innerText()).trim();

test("the eye on the sign-in page shows the typed password, hides it, and a refused sign-in hides it too", async ({ page }) => {
  await page.goto("/sign-in");
  const box = page.getByLabel("Password", { exact: true });
  await page.getByLabel("Staff ID or user name").fill("nobody-here");
  await box.fill("not-a-real-password");
  await expect(box).toHaveAttribute("type", "password");
  const show = async () => {
    // A press before React has hydrated does nothing: press again until the text shows.
    await expect(async () => {
      await page.getByRole("button", { name: "Show password" }).click({ timeout: 2_000 });
      await expect(box).toHaveAttribute("type", "text", { timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
  };
  await show();
  await expect(box).toHaveValue("not-a-real-password");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(box).toHaveAttribute("type", "password");
  await expect(box).toHaveValue("not-a-real-password");

  await show();
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("p[role=alert]")).toHaveText("Wrong staff ID or password.");
  await expect(box).toHaveAttribute("type", "password");
});

test("the admin forgets the password and resets it with a recovery code", async ({ page }) => {
  test.setTimeout(180_000);

  await signIn(page, E2E_ADMIN.password);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

  // Make the first code. It asks for the current password. Escape and an outside click must not close the dialog while the code shows.
  await page.goto("/settings/access");
  // The page can be clicked before React has hydrated, and then the dialog never opens: click again until it does.
  await expect(async () => {
    await page.getByRole("button", { name: /^Make a (new )?code$/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Current password", { exact: true }).fill("not-the-admin-password");
  await dialog.getByRole("button", { name: "Make new code" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByLabel("Current password", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(dialog.getByText("Your new recovery code")).toHaveCount(0);
  await dialog.getByLabel("Current password", { exact: true }).fill(E2E_ADMIN.password);
  await dialog.getByRole("button", { name: "Make new code" }).click();
  await expect(dialog.getByText("Your new recovery code")).toBeVisible();
  const code1 = await shownCode(page);
  expect(code1.replace(/-/g, "")).toMatch(/^[A-Z0-9]{16}$/);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await page.mouse.click(5, 5); // Outside the dialog.
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(code1)).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);

  await signOut(page);

  // A wrong code gets the vague error.
  await fillReset(page, "ZZZZ-ZZZZ-ZZZZ-ZZZZ", NEW_PASSWORD);
  await expect(page.locator("#reset-error")).toContainText("The user name or recovery code is wrong. Check both and try again.");

  // The right code resets the password; Continue waits for the tick.
  await fillReset(page, code1, NEW_PASSWORD);
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible();
  const code2 = await shownCode(page);
  expect(code2).not.toBe(code1);
  await expect(page.getByRole("link", { name: "Continue" })).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByRole("link", { name: "Continue" })).not.toHaveAttribute("href", /.*/);
  await page.getByLabel("I've saved my new code").check();
  await page.getByRole("link", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await signOut(page);

  // The old password is refused; the new one works.
  await signIn(page, E2E_ADMIN.password);
  await expect(page.locator("p[role=alert]")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
  await signIn(page, NEW_PASSWORD);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await signOut(page);

  // Put the password back with the second code.
  await fillReset(page, code2, E2E_ADMIN.password);
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible();
  await page.getByLabel("I've saved my new code").check();
  await page.getByRole("link", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/$/);
  await signOut(page);
  await signIn(page, E2E_ADMIN.password);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});
