import { test, expect, type Page } from "@playwright/test";
import { PRD_PAGES } from "../src/components/shell/nav-items";

// Phase 3 shell flow from an EMPTY store (runs before any upload). Do not create businesses or upload here.

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });
const openAllGroups = async (page: Page) => {
  for (const head of await nav(page).getByRole("button").all()) {
    if ((await head.getAttribute("aria-expanded")) === "false") await head.click();
  }
};

test("every sidebar link opens its page; unbuilt pages name their file", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("data-updated")).toHaveCount(0); // empty store: nothing published yet
  for (const p of PRD_PAGES) {
    await openAllGroups(page);
    await nav(page).getByRole("link", { name: p.label, exact: true }).click();
    await expect(nav(page).getByRole("link", { name: p.label, exact: true }), p.code).toHaveAttribute("aria-current", "page");
    if (!p.built) {
      await expect(page.getByRole("heading", { name: `${p.code} ${p.label}` })).toBeVisible();
      // .first(): while the page streams in, the fallback and the final note can both be in the DOM for a moment.
      await expect(page.getByText("This page is being built.").first()).toBeVisible();
      await expect(page.getByText(p.files ? `It will read: ${p.files}` : p.note!).first()).toBeVisible();
    }
  }
});

test("the admin gets the upload card link, and it opens that card", async ({ page }) => {
  await page.goto("/billing/sheet");
  await page.getByRole("link", { name: "Open its upload card" }).click();
  await expect(page).toHaveURL(/\/data-entry#card-billing$/);
  await expect(page.locator("#card-billing")).toBeInViewport();
});

for (const [url, title, testIds] of [
  ["/digital-performance", "2.2 Digital Media Performance", ["dg-card-spend", "dg-table", "dg-chart-monthly"]],
  ["/influencer", "2.4 Influencer Campaign Performance", ["inf-card-spend", "inf-table", "inf-chart-monthly"]],
] as const) {
  test(`${title} with no data names its file; the admin can open the Digital card`, async ({ page }) => {
    await page.goto(url);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("No data yet")).toBeVisible();
    await expect(page.getByText("This page needs the Digital file.")).toBeVisible();
    for (const id of testIds) await expect(page.getByTestId(id)).toHaveCount(0);
    await page.getByRole("link", { name: "Upload it" }).click();
    await expect(page).toHaveURL(/\/data-entry#card-digital$/);
    await expect(page.locator("#card-digital")).toBeInViewport();
  });
}

test("2.1 ATL Media Performance with no data names its file; the admin can open the ATL card", async ({ page }) => {
  await page.goto("/atl");
  await expect(page.getByRole("heading", { name: "2.1 ATL Media Performance" })).toBeVisible();
  await expect(page.getByText("No data yet")).toBeVisible();
  await expect(page.getByText("This page needs the ATL (TV) category file.")).toBeVisible();
  await expect(page.getByTestId("atl-overview")).toHaveCount(0);
  await expect(page.getByTestId("atl-detail")).toHaveCount(0);
  await page.getByRole("link", { name: "Upload it" }).click();
  await expect(page).toHaveURL(/\/data-entry#card-atl$/);
  await expect(page.locator("#card-atl")).toBeInViewport();
});

test("3.1 Monthly Activity Calendar with no data names its file; the admin can open the calendar card", async ({ page }) => {
  await page.goto("/calendar");
  await expect(page.getByRole("heading", { name: "3.1 Monthly Activity Calendar" })).toBeVisible();
  await expect(page.getByText("No data yet")).toBeVisible();
  await expect(page.getByText("This page needs the All Activity Calendar file.")).toBeVisible();
  await expect(page.getByTestId("calendar-gantt")).toHaveCount(0);
  await expect(page.getByTestId("cal-card-fytd")).toHaveCount(0);
  await page.getByRole("link", { name: "Upload it" }).click();
  await expect(page).toHaveURL(/\/data-entry#card-calendar$/);
  await expect(page.locator("#card-calendar")).toBeInViewport();
});

test("3.2 FY Media Spend with no data names its file; the admin can open the FY card", async ({ page }) => {
  await page.goto("/fy-spend");
  await expect(page.getByRole("heading", { name: "3.2 FY Media Spend" })).toBeVisible();
  await expect(page.getByText("No data yet")).toBeVisible();
  await expect(page.getByText("This page needs the CB Media Spent Report file.")).toBeVisible();
  await expect(page.getByTestId("fy-table")).toHaveCount(0);
  await expect(page.getByTestId("fy-card-TV")).toHaveCount(0);
  await page.getByRole("link", { name: "Upload it" }).click();
  await expect(page).toHaveURL(/\/data-entry#card-fy$/);
  await expect(page.locator("#card-fy")).toBeInViewport();
});

test("4.1 Electronic Media with no data names its file; the admin can open the channel card", async ({ page }) => {
  await page.goto("/channel/electronic");
  await expect(page.getByRole("heading", { name: "4.1 Electronic Media" })).toBeVisible();
  await expect(page.getByText("No data yet")).toBeVisible();
  await expect(page.getByText("This page needs the Channel Cost file.")).toBeVisible();
  await expect(page.getByTestId("ch-table")).toHaveCount(0);
  await expect(page.getByTestId("ch-card-fytd")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Rows shown" })).toHaveCount(0);
  await page.getByRole("link", { name: "Upload it" }).click();
  await expect(page).toHaveURL(/\/data-entry#card-channel$/);
  await expect(page.locator("#card-channel")).toBeInViewport();
});

for (const [url, title, testIds] of [
  ["/billing/overview", "5.1 Billing Overview", ["bo-card-po", "bo-chart-fy", "bo-table-media"]],
  ["/billing/vendors", "5.2 Vendor Statement", ["vs-card-po", "vs-statement", "vs-vendors"]],
] as const) {
  test(`${title} with no data names its file; the admin can open the billing card`, async ({ page }) => {
    await page.goto(url);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("No data yet")).toBeVisible();
    await expect(page.getByText("This page needs the Dashboard Media Final file.")).toBeVisible();
    for (const id of testIds) await expect(page.getByTestId(id)).toHaveCount(0);
    await expect(page.getByRole("combobox", { name: "Financial year" })).toHaveCount(0);
    await page.getByRole("link", { name: "Upload it" }).click();
    await expect(page).toHaveURL(/\/data-entry#card-billing$/);
    await expect(page.locator("#card-billing")).toBeInViewport();
  });
}

test.describe("viewer", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test("sees the being-built note with no upload link", async ({ page }) => {
    await page.goto("/billing/sheet");
    await expect(page.getByText("This page is being built.").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Open its upload card" })).toHaveCount(0);
  });
  for (const [url, name] of [["/digital-performance", "2.2 Digital Media Performance"], ["/influencer", "2.4 Influencer Campaign Performance"]] as const) {
    test(`sees ${name} has no data yet, with no upload link`, async ({ page }) => {
      await page.goto(url);
      await expect(page.getByText("This page needs the Digital file.")).toBeVisible();
      await expect(page.getByText("Not uploaded yet. The admin uploads it in Data Entry.")).toBeVisible();
      await expect(page.getByRole("link", { name: "Upload it" })).toHaveCount(0);
    });
  }
  test("sees 5.1 Billing Overview has no data yet, with no upload link", async ({ page }) => {
    await page.goto("/billing/overview");
    await expect(page.getByText("This page needs the Dashboard Media Final file.")).toBeVisible();
    await expect(page.getByText("Not uploaded yet. The admin uploads it in Data Entry.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Upload it" })).toHaveCount(0);
  });
  test("sees 2.1 ATL Media Performance has no data yet, with no upload link", async ({ page }) => {
    await page.goto("/atl");
    await expect(page.getByText("This page needs the ATL (TV) category file.")).toBeVisible();
    await expect(page.getByText("Not uploaded yet. The admin uploads it in Data Entry.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Upload it" })).toHaveCount(0);
  });
  test("sees 3.1 Monthly Activity Calendar has no data yet, with no upload link", async ({ page }) => {
    await page.goto("/calendar");
    await expect(page.getByText("Not uploaded yet. The admin uploads it in Data Entry.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Upload it" })).toHaveCount(0);
  });
  test("sees 3.2 FY Media Spend has no data yet, with no upload link", async ({ page }) => {
    await page.goto("/fy-spend");
    await expect(page.getByText("Not uploaded yet. The admin uploads it in Data Entry.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Upload it" })).toHaveCount(0);
  });
  test("sees 4.1 Electronic Media has no data yet, with no upload link", async ({ page }) => {
    await page.goto("/channel/electronic");
    await expect(page.getByText("This page needs the Channel Cost file.")).toBeVisible();
    await expect(page.getByText("Not uploaded yet. The admin uploads it in Data Entry.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Upload it" })).toHaveCount(0);
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test("the Menu drawer opens, navigates and closes", async ({ page }) => {
    await page.goto("/");
    await expect(nav(page)).toBeHidden();
    const drawer = page.getByRole("dialog");
    // The click can land before the page hydrates; retry until the drawer opens.
    await expect(async () => {
      await page.getByRole("button", { name: "Menu" }).click();
      await expect(drawer).toBeVisible({ timeout: 1500 });
    }).toPass();
    await drawer.getByRole("button", { name: /Media Spend/ }).click();
    await drawer.getByRole("link", { name: "FY Media Spend", exact: true }).click();
    await expect(page).toHaveURL(/\/fy-spend$/);
    await expect(drawer).toBeHidden();
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(375);
  });
});
