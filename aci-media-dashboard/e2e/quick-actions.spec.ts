import { test as base, expect, type Page } from "@playwright/test";
import { clickUntil, hydrated } from "./helpers";
import { ensurePlanBrand } from "./plan-seed";

// The Quick actions menu: New campaign, Upload data, Manual entry. New campaign opens Plan with an empty form each time,
// from any page and from Plan itself, and takes new=campaign out of the address, so a refresh opens nothing.
// Regression: the menu crashed the page once (group label outside a menu group), so every test fails on a page error.
const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await use(errors);
      expect(errors, "no page errors").toEqual([]);
    },
    { auto: true },
  ],
});
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

test.beforeAll(async () => {
  await ensurePlanBrand("E2E Quick Brand"); // the campaign form needs a brand to plan for
});

const openMenu = async (page: Page) => {
  await clickUntil(page.locator('[data-slot="sidebar"]').getByRole("button", { name: "Quick actions" }), page.getByRole("menu"));
  return page.getByRole("menu");
};
const quickAction = async (page: Page, name: string) => (await openMenu(page)).getByRole("menuitem", { name, exact: true }).click();
const dialogOf = (page: Page) => page.getByRole("dialog");

/** Plan is showing with an empty Add campaign form, and the address has no new= left. */
const expectEmptyForm = async (page: Page) => {
  await expect(dialogOf(page).getByText("Add campaign", { exact: true })).toBeVisible();
  await expect(dialogOf(page).getByLabel("Campaign name")).toHaveValue("");
  await expect(dialogOf(page).getByLabel("Amount 1", { exact: true })).toHaveValue("");
  await expect.poll(() => new URL(page.url()).pathname).toBe("/plan");
  await expect(page).not.toHaveURL(/new=/);
};
const closeForm = async (page: Page) => {
  await page.keyboard.press("Escape");
  await expect(dialogOf(page)).toHaveCount(0);
};
/** A refresh shows Plan, hydrated and at rest, with no form. */
const expectRefreshOpensNothing = async (page: Page) => {
  await page.reload();
  await expect(page.getByRole("button", { name: "Add campaign" })).toBeVisible();
  await hydrated(page);
  await page.waitForLoadState("networkidle");
  await expect(dialogOf(page)).toHaveCount(0);
};

test("the menu has exactly three items; New campaign opens the empty form on Plan and cleans the address", async ({ page }) => {
  await page.goto("/");
  await expect((await openMenu(page)).getByRole("menuitem")).toHaveText(["New campaign", "Upload data", "Manual entry"]);
  await quickAction(page, "New campaign");
  await expectEmptyForm(page);
  await expectRefreshOpensNothing(page);
});

test("New campaign works while already on Plan, and again after closing: the form is empty each time", async ({ page }) => {
  await page.goto("/plan?month=2031-06");
  await hydrated(page);
  for (let round = 1; round <= 2; round++) {
    await test.step(`round ${round}`, async () => {
      await quickAction(page, "New campaign");
      await expectEmptyForm(page);
      await dialogOf(page).getByLabel("Campaign name").fill(`E2E left over ${round}`); // must not be there next time
      await closeForm(page);
    });
  }
  await expectRefreshOpensNothing(page);
});

test("Plan, then Home by the menu, then New campaign: the empty form opens on the kept Plan page", async ({ page }) => {
  await page.goto("/plan?month=2031-06");
  await hydrated(page);
  await quickAction(page, "New campaign");
  await expectEmptyForm(page);
  await dialogOf(page).getByLabel("Campaign name").fill("E2E left over");
  await closeForm(page);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/");
  await quickAction(page, "New campaign");
  await expectEmptyForm(page);
  await expectRefreshOpensNothing(page);
});

test("Upload data and Manual entry land on their tabs of Data Entry", async ({ page }) => {
  await page.goto("/");
  await quickAction(page, "Upload data");
  await expect(page).toHaveURL(/\/data-entry$/);
  await expect(page.getByTestId("upload-card").first()).toBeVisible();
  await quickAction(page, "Manual entry");
  await expect(page).toHaveURL(/\/data-entry\?tab=manual$/);
  await expect(page.getByRole("group", { name: "Manual Entry sections" })).toBeVisible();
  await expect(page.getByTestId("upload-card").filter({ visible: true })).toHaveCount(0);
});
