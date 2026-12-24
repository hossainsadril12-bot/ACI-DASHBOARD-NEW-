import { test, expect, type Page } from "@playwright/test";
import { chosen, dropdown, exactly, hydrated, pickOption } from "./helpers";
import { ensurePlanBrand } from "./plan-seed";

// Regression: after choosing a month, a refresh or a menu click jumped back to the current month, so data entered for
// another month looked lost. Plan is the page that remembers its month and brand.
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const BRAND = "E2E Remember Brand";
let brandId = 0;
test.beforeAll(async () => {
  brandId = await ensurePlanBrand(BRAND);
});

const cookie = async (page: Page, name: string) => (await page.context().cookies()).find((c) => c.name === name)?.value;
const menuTo = (page: Page, name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name, exact: true }).click();
/** Plan shows this month and this brand's choice in the filter. */
const expectView = async (page: Page, month: string, brand: string) => {
  await expect(page.getByRole("heading", { name: month, exact: true })).toBeVisible();
  await expect(chosen(dropdown(page, "Brand"))).toHaveText(brand);
};

test("Plan keeps its month and brand over a refresh and a menu click, and a pick applies without a click", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/plan?month=2031-06");
  await hydrated(page);
  await expectView(page, "June 2031", "All brands");
  await pickOption(page, exactly("Brand"), exactly(BRAND));
  await expect(page).toHaveURL(new RegExp(`[?&]brand=${brandId}(&|$)`)); // no Apply button to press
  await expectView(page, "June 2031", BRAND);
  await hydrated(page);
  await page.getByRole("link", { name: "Next month" }).click();
  await expectView(page, "July 2031", BRAND);
  await expect.poll(() => cookie(page, "aci-month")).toBe("2031-07");
  expect(await cookie(page, "aci-plan-brand")).toBe(String(brandId));

  // The bare address, as the menu links it, and a refresh of it.
  await page.goto("/plan");
  await expectView(page, "July 2031", BRAND);
  await page.reload();
  await expectView(page, "July 2031", BRAND);
  await hydrated(page);

  // Home and the calendar have months of their own; opening them leaves Plan's month and brand alone.
  await menuTo(page, "Home");
  await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
  await page.goto("/calendar?month=2031-01");
  await expect(page.getByRole("heading", { name: "3.1 Monthly Activity Calendar" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await cookie(page, "aci-month")).toBe("2031-07");
  await hydrated(page);
  await menuTo(page, "Plan");
  await expect(page).toHaveURL(/\/plan$/);
  await expectView(page, "July 2031", BRAND);

  // Back to every brand: that is remembered too.
  await pickOption(page, exactly("Brand"), exactly("All brands"));
  await expectView(page, "July 2031", "All brands");
  await expect.poll(() => cookie(page, "aci-plan-brand")).toBeUndefined();
  await page.goto("/plan");
  await expectView(page, "July 2031", "All brands");
});

test("a brand that is gone, and a brand id kept by the old app, are ignored", async ({ page, baseURL }) => {
  // The old cookie name holds ids of the old database: a real id of today must not filter Plan through it.
  await page.context().addCookies([
    { name: "aci-plan-brand", value: "999999", url: baseURL! },
    { name: "aci-brand", value: String(brandId), url: baseURL! },
  ]);
  await page.goto("/plan?month=2031-05");
  await expectView(page, "May 2031", "All brands");
  await expect.poll(() => cookie(page, "aci-plan-brand")).toBeUndefined();
  await page.goto("/plan");
  await expectView(page, "May 2031", "All brands");
  await expect(page.getByTestId(`budget-${BRAND}`)).toBeVisible();

  // Positive control: the same id under Plan's own name does filter.
  await page.context().addCookies([{ name: "aci-plan-brand", value: String(brandId), url: baseURL! }]);
  await page.goto("/plan");
  await expectView(page, "May 2031", BRAND);
});
