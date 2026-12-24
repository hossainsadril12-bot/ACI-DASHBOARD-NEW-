import { test, expect, type Page } from "@playwright/test";
import { chosen, clickUntil, dropdown, ensureBusiness, exactly, hydrated, openManual, pickOption, pickQuarter, showView } from "./helpers";
import { PLAN_BIZ, useFy2031 } from "./plan-seed";

// Plan (/plan) on the store: a brand from 6.4 Businesses & Brands, a campaign over two months in the three views, a
// budget with its reason, the real spend typed on 6.2 Manual Entry, and what a visitor sees. Serial: each test goes on
// from the one before. All dates are in 2031.
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const BRAND = "E2E Plan Brand";
const CAMPAIGN = "E2E Two Month Burst";
const RENAMED = "E2E Longer Burst";
const REASON = "E2E first budget";
const NEW_REASON = "E2E budget cut";

let restoreFy: (() => Promise<void>) | null = null;
test.beforeAll(async () => {
  // Another brand's spend in every month to June 2031, so March is a reported month our brand has no row for.
  restoreFy = await useFy2031([{ biz: "E2E Other Biz", b: "E2E Other Brand", med: "TV", m: Array(12).fill(1), py: 0 }]);
});
test.afterAll(async () => {
  await restoreFy?.();
});

/** Opens Plan on one month and view, for every brand, and waits until a click reaches the app. */
const openPlan = async (page: Page, month: string, view: "timeline" | "calendar" | "list" = "timeline") => {
  await page.goto(`/plan?month=${month}&view=${view}&brand=`);
  await expect(page.getByTestId("budget-table")).toBeVisible();
  await hydrated(page);
};
const dialogOf = (page: Page) => page.getByRole("dialog");
const addCampaign = async (page: Page) => {
  await clickUntil(page.getByRole("button", { name: "Add campaign" }), dialogOf(page));
  return dialogOf(page);
};
const campaignRow = (page: Page, name: string) => page.getByTestId("plan-list").getByRole("row", { name: new RegExp(name) });
/** Our brand's cells in the budget table: Budget, Reason, Planned, Actual spend, Used, Status. */
const budgetCells = (page: Page) => page.getByTestId(`budget-${BRAND}`).locator("td:not([data-slot=phone-more])");
const expectBudget = (page: Page, cells: string[]) => expect(budgetCells(page)).toHaveText([BRAND, ...cells]);
const setBudget = async (page: Page, amount: string, reason: string) => {
  await pickOption(page, exactly("Budget brand"), exactly(BRAND));
  await page.getByLabel("Budget amount").fill(amount);
  await page.getByLabel("Budget reason").fill(reason);
  await page.getByRole("button", { name: "Set budget" }).click();
};

test("1. a brand added on Businesses & Brands is on Plan; a month without campaigns says so", async ({ page }) => {
  test.setTimeout(120_000);
  await ensureBusiness(page, PLAN_BIZ);
  await page.getByRole("link", { name: PLAN_BIZ, exact: true }).click();
  await hydrated(page);
  await clickUntil(page.getByRole("button", { name: "Add brand" }), dialogOf(page));
  await dialogOf(page).getByLabel("Brand name").fill(BRAND);
  await dialogOf(page).getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("brands-table")).toContainText(BRAND);

  await openPlan(page, "2031-12");
  await expect(page.getByTestId("plan-timeline").getByText(BRAND, { exact: true })).toBeVisible();
  await expect(page.getByText("No campaigns this month", { exact: true })).toBeVisible();
});

test("2. a channel cost typed as \"5 lakh\" is refused in words and nothing is saved; the same form then saves a number", async ({ page }) => {
  const name = "E2E Lakh Campaign";
  await openPlan(page, "2031-05", "list");
  const dialog = await addCampaign(page);
  await pickOption(page, exactly("Campaign brand"), exactly(BRAND));
  await dialog.getByLabel("Campaign name").fill(name);
  await dialog.getByLabel("Amount 1", { exact: true }).fill("5 lakh");
  await dialog.getByRole("button", { name: "Save campaign" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Planned amounts must be whole taka, 0 or more");
  await expect(dialog).toBeVisible();

  const other = await page.context().newPage();
  await openPlan(other, "2031-05", "list");
  await expect(other.getByText("No campaigns this month", { exact: true })).toBeVisible();
  await expect(other.getByText(name)).toHaveCount(0);

  // Positive control: only the amount was wrong, and the other page does show a saved campaign.
  await dialog.getByLabel("Amount 1", { exact: true }).fill("500000");
  await dialog.getByRole("button", { name: "Save campaign" }).click();
  await expect(dialog).toBeHidden();
  await openPlan(other, "2031-05", "list");
  await expect(campaignRow(other, name)).toContainText("0.50");
  await other.close();
});

test("3. a campaign over two months shows in the three views, its cost split by days", async ({ page }) => {
  test.setTimeout(120_000);
  await openPlan(page, "2031-02");
  const dialog = await addCampaign(page);
  await pickOption(page, exactly("Campaign brand"), exactly(BRAND));
  await dialog.getByLabel("Campaign name").fill(CAMPAIGN);
  await dialog.getByLabel("Start date").fill("2031-02-14"); // 15 days in February, 5 in March
  await dialog.getByLabel("End date").fill("2031-03-05");
  await pickOption(page, exactly("Channel 1"), exactly("TV"));
  await dialog.getByLabel("Amount 1", { exact: true }).fill("1,000,000");
  await dialog.getByRole("button", { name: "Add channel" }).click();
  await pickOption(page, exactly("Channel 2"), exactly("Meta"));
  await dialog.getByLabel("Amount 2", { exact: true }).fill("200000");
  await expect(dialog.getByText("Total: 12,00,000 BDT (1.20M)")).toBeVisible();
  await dialog.getByRole("button", { name: "Save campaign" }).click();
  await expect(dialog).toBeHidden();

  const views = page.getByRole("navigation", { name: "Plan views" });
  const bar = page.getByTestId("plan-timeline").getByRole("button", { name: CAMPAIGN });
  await expect(bar).toBeVisible();
  await expectBudget(page, ["–", "–", "0.90", "–", "–", "No budget set"]);

  await views.getByRole("link", { name: "Calendar" }).click();
  await expect(page.getByTestId("plan-calendar").getByRole("button", { name: `${BRAND}: ${CAMPAIGN}` })).toHaveCount(15);

  await views.getByRole("link", { name: "List" }).click();
  const row = campaignRow(page, CAMPAIGN);
  await expect(row).toContainText("14 Feb to 5 Mar");
  await expect(row).toContainText("TV, Meta");
  await expect(row).toContainText("1.20");

  // The second month: the same campaign, the rest of its cost.
  await page.getByRole("link", { name: "Next month" }).click();
  await expect(page.getByRole("heading", { name: "March 2031", exact: true })).toBeVisible();
  await expect(row).toContainText("1.20");
  await expectBudget(page, ["–", "–", "0.30", "–", "–", "No budget set"]);
});

test("4. a budget needs a reason; the table shows the latest reason, the spend from Manual Entry and the status", async ({ page }) => {
  test.setTimeout(180_000);
  await openPlan(page, "2031-03");
  await setBudget(page, "1,000,000", "   ");
  await expect(page.locator("main form [role=alert]")).toHaveText("A reason is required for budget changes");
  await expectBudget(page, ["–", "–", "0.30", "–", "–", "No budget set"]);

  // The FY data has no row for this brand, so its spend is unknown: a dash and "No spend data yet", never 0 or On track.
  await setBudget(page, "1,000,000", REASON);
  await expectBudget(page, ["1.00", REASON, "0.30", "–", "–", "No spend data yet"]);

  await openManual(page);
  const fy = await showView(page, "FY media spend", "manual-fy");
  await fy.getByRole("button", { name: "+ Add brand" }).click();
  await pickOption(page, exactly("Business"), exactly(PLAN_BIZ));
  await pickOption(page, exactly("Brand"), exactly(BRAND));
  await dialogOf(page).getByRole("button", { name: "Add", exact: true }).click();
  await expect(chosen(dropdown(fy, "FY brand"))).toHaveText(BRAND);
  await expect(fy.getByText("FY 2030-31 months", { exact: false })).toBeVisible();
  await pickQuarter(fy, "Q3 Jan–Mar");
  await fy.getByLabel("TV Mar'31", { exact: true }).fill("0.95");
  await fy.getByRole("button", { name: "Save & publish" }).click();
  await expect(fy.getByText("All saved")).toBeVisible();

  await openPlan(page, "2031-03");
  await expectBudget(page, ["1.00", REASON, "0.30", "0.95", "95%", "Near limit"]);

  // A lower budget with a new reason: over budget now, by spend and by plan, and only the new reason shows.
  await setBudget(page, "250000", NEW_REASON);
  await expectBudget(page, ["0.25", NEW_REASON, "0.30 (plan is over budget)", "0.95", "380%", "Over budgetPlan over budget"]);
  await page.reload();
  await expectBudget(page, ["0.25", NEW_REASON, "0.30 (plan is over budget)", "0.95", "380%", "Over budgetPlan over budget"]);
});

test("5. a visitor reads the plan, with no form and no Add campaign", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  try {
    const page = await context.newPage();
    await openPlan(page, "2031-03");
    await expect(page.getByText("Only the admin can edit the plan. Sign in to edit.")).toBeVisible();
    const timeline = page.getByTestId("plan-timeline");
    await expect(timeline.getByText(CAMPAIGN, { exact: true })).toBeVisible();
    await expect(timeline.getByRole("button")).toHaveCount(0);
    await expect(budgetCells(page).nth(2)).toHaveText(NEW_REASON);
    await expect(page.getByRole("button", { name: "Add campaign" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Set budget" })).toHaveCount(0);
    await expect(page.getByLabel("Budget amount")).toHaveCount(0);
    // The quick action's address opens nothing for a visitor either.
    await page.goto("/plan?month=2031-03&new=campaign");
    await hydrated(page);
    await expect(page).not.toHaveURL(/new=/);
    await expect(dialogOf(page)).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("6. the admin edits the campaign, then deletes it from both months", async ({ page }) => {
  test.setTimeout(120_000);
  await openPlan(page, "2031-02", "list");
  const dialog = dialogOf(page);
  await clickUntil(campaignRow(page, CAMPAIGN), dialog);
  await expect(dialog.getByText("Edit campaign")).toBeVisible();
  await expect(dialog.getByLabel("Amount 2", { exact: true })).toHaveValue("200000");
  await dialog.getByLabel("Campaign name").fill(RENAMED);
  await dialog.getByLabel("Amount 1", { exact: true }).fill("2000000");
  await dialog.getByRole("button", { name: "Save campaign" }).click();
  await expect(dialog).toBeHidden();
  await expect(campaignRow(page, RENAMED)).toContainText("2.20");
  await expect(page.getByText(CAMPAIGN)).toHaveCount(0);
  // The brand has a row in the FY data since test 4, so February's spend is a known 0, not a dash.
  await expectBudget(page, ["–", "–", "1.65", "0.00", "–", "No budget set"]);

  // Delete asks first: said no, it stays.
  await campaignRow(page, RENAMED).click();
  page.once("dialog", (d) => d.dismiss());
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(dialog).toBeVisible();
  page.once("dialog", (d) => {
    expect(d.message()).toBe(`Delete "${RENAMED}"? This cannot be undone.`);
    return d.accept();
  });
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(dialog).toBeHidden();
  for (const month of ["2031-02", "2031-03"]) {
    await openPlan(page, month, "list");
    await expect(page.getByText(RENAMED)).toHaveCount(0);
  }
  await expect(budgetCells(page).nth(3)).toHaveText("0.00");
});
