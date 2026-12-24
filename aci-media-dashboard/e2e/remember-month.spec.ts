import { test, expect, type Page } from "@playwright/test";

// Regression: after choosing a month, a refresh or a page load (page.goto, since /spend left the menu) jumped back to the current month,
// so data entered for another month looked lost.
const shown = async (page: Page, url: string) => {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
};
const cookie = async (page: Page, name: string) => (await page.context().cookies()).find((c) => c.name === name)?.value;

test("the chosen month is kept across pages and refreshes, and applies without a click", async ({ page }) => {
  await shown(page, "/spend?month=2031-06");
  await shown(page, "/plan");
  await expect(page.getByRole("heading", { name: "June 2031", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "June 2031", exact: true })).toBeVisible();

  await shown(page, "/spend");
  const month = page.getByRole("form", { name: "Filters" }).getByLabel("Month");
  await expect(month).toHaveValue("2031-06");

  await month.fill("2031-07");
  await expect(page).toHaveURL(/month=2031-07/);
  await page.waitForLoadState("networkidle");
  await shown(page, "/performance");
  await expect(page.getByRole("form", { name: "Filters" }).getByLabel("Month")).toHaveValue("2031-07");

  // Home links to other months; opening Home must not change the remembered month.
  await shown(page, "/old-home");
  expect(await cookie(page, "aci-month")).toBe("2031-07");
});

test("Competitors does not lock other pages to one brand, and a deleted brand is ignored", async ({ page }) => {
  await page.context().addCookies([{ name: "aci-brand", value: "999999", url: "http://localhost:3000" }]);
  await shown(page, "/spend?month=2031-06");
  await expect(page.getByRole("form", { name: "Filters" }).getByLabel("Brand")).toHaveValue("");
  expect(await cookie(page, "aci-brand")).toBeUndefined();

  await shown(page, "/competitors?month=2031-05");
  expect(await cookie(page, "aci-brand")).toBeUndefined();
  expect(await cookie(page, "aci-month")).toBe("2031-05");
});