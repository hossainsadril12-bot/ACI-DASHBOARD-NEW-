import { test, expect, type Page } from "@playwright/test";
import { PRD_PAGES } from "../src/components/shell/nav-items";
import { hydrated } from "./helpers";

// Phase 3 shell flow from an EMPTY store (runs before any upload). Do not create businesses or upload here.

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });
const openAllGroups = async (page: Page) => {
  for (const head of await nav(page).getByRole("button").all()) {
    if ((await head.getAttribute("aria-expanded")) === "false") await head.click();
  }
};

test("every sidebar link opens its page; unbuilt pages name their file", async ({ page }) => {
  test.setTimeout(180_000); // the dev server builds each menu page on its first visit
  await page.goto("/");
  await hydrated(page); // a group clicked before then stays closed, and its links never show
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

test("2.3 OOH with no data names its file; the admin uploads or adds sites on the page itself (slice B), with no upload link", async ({ page }) => {
  await page.goto("/ooh");
  await expect(page.getByText("This page needs the Billboard master sheet file.")).toBeVisible();
  const tools = page.getByTestId("ooh-admin-toolbar");
  await expect(tools.getByRole("button", { name: "Upload master sheet", exact: true })).toBeVisible();
  await expect(tools.getByRole("button", { name: "Add billboard", exact: true })).toBeVisible();
  await expect(tools.getByRole("button", { name: "Paste from Excel", exact: true })).toHaveCount(0); // nothing to paste beside yet
  await expect(page.getByRole("link", { name: "Upload it" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open its upload card" })).toHaveCount(0);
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

test("1 Home with no data names the FY file, shows no snapshot, and the admin can open the FY card", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
  await expect(page.getByText("ACI Consumer Brands · all businesses · BDT Mn unless noted")).toBeVisible();
  await expect(page.getByText("No data yet")).toBeVisible();
  await expect(page.getByText("This page needs the CB Media Spent Report file.")).toBeVisible();
  for (const id of ["home-card-spend", "home-card-month", "home-card-lastfy", "home-card-tv", "home-chart-monthly", "home-bars", "home-brands", "home-atl", "home-digital"]) {
    await expect(page.getByTestId(id), id).toHaveCount(0);
  }
  await page.getByRole("link", { name: "Upload it" }).click();
  await expect(page).toHaveURL(/\/data-entry#card-fy$/);
  await expect(page.locator("#card-fy")).toBeInViewport();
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

for (const [url, title, file, card, testIds] of [
  ["/billing/overview", "5.1 Billing Overview", "Dashboard Media Final", "billing", ["bo-card-po", "bo-chart-fy", "bo-table-media"]],
  ["/billing/vendors", "5.2 Vendor Statement", "Dashboard Media Final", "billing", ["vs-card-po", "vs-statement", "vs-vendors"]],
  ["/billing/sheet", "5.3 Media Billing Data Sheet", "Dashboard Media Final", "billing", ["bs-table", "bs-total-row", "bs-columns"]],
  ["/billing/ooh", "5.4 OOH Media Bill Details", "Billboard Billing Status", "billboard",
    ["ob-card-bills", "ob-card-po", "ob-card-bill", "ob-card-awaiting", "ob-card-balance", "ob-chart-status", "ob-chart-vendor", "ob-table", "ob-total-row"]],
] as const) {
  test(`${title} with no data names its file; the admin can open the ${card} card`, async ({ page }) => {
    await page.goto(url);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("No data yet")).toBeVisible();
    await expect(page.getByText(`This page needs the ${file} file.`)).toBeVisible();
    for (const id of testIds) await expect(page.getByTestId(id)).toHaveCount(0);
    await expect(page.getByRole("combobox", { name: /Financial year/ })).toHaveCount(0);
    await expect(page.getByRole("searchbox", { name: "Search" })).toHaveCount(0);
    await page.getByRole("link", { name: "Upload it" }).click();
    await expect(page).toHaveURL(new RegExp(`/data-entry#card-${card}$`));
    await expect(page.locator(`#card-${card}`)).toBeInViewport();
  });
}

test("7.2 Data Sources from the empty store: every row reads Nothing uploaded yet; the admin gets the links and the rate form", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "7.2 Data Sources" })).toBeVisible();
  const keys = ["atl", "digital", "fy", "channel", "billing", "calendar", "billboard"];
  for (const k of keys) {
    const row = page.getByTestId(`ds-row-${k}`);
    await expect(row.getByText("Nothing uploaded yet"), k).toBeVisible();
    await expect(row.getByText("Empty", { exact: true }), k).toBeVisible();
    await expect(row.getByRole("link", { name: "Open its upload card" }), k).toHaveAttribute("href", `/data-entry#card-${k}`);
  }
  await expect(page.getByTestId("ds-rate")).toHaveText("BDT 123 per USD");
  const form = page.getByTestId("ds-rate-form");
  await expect(form.getByLabel("BDT per 1 USD")).toHaveValue("123");
  // A refused rate writes nothing, so the store stays empty for the specs after this one.
  await expect(async () => {
    await form.getByLabel("BDT per 1 USD").fill("500");
    await form.getByRole("button", { name: "Save rate" }).click();
    await expect(form.getByText("Enter a rate between 50 and 500.")).toBeVisible({ timeout: 1500 });
  }).toPass();
  // The field keeps what he typed, so he can correct it; the rate shown stays.
  await expect(form.getByLabel("BDT per 1 USD")).toHaveValue("500");
  await expect(page.getByTestId("ds-rate")).toHaveText("BDT 123 per USD");
  await page.getByTestId("ds-row-fy").getByRole("link", { name: "Open its upload card" }).click();
  await expect(page).toHaveURL(/\/data-entry#card-fy$/);
  await expect(page.locator("#card-fy")).toBeInViewport();
});

test("7.3 My Access shows Admin and every PRD page as open", async ({ page }) => {
  await page.goto("/settings/access");
  await expect(page.getByRole("heading", { name: "7.3 My Access" })).toBeVisible();
  await expect(page.getByTestId("ma-role").getByText("Admin", { exact: true })).toBeVisible();
  await expect(page.getByTestId("ma-role").getByRole("link", { name: "Sign in" })).toHaveCount(0);
  await expect(page.getByTestId("ma-section")).toHaveText(PRD_PAGES.map((p) => `${p.code} ${p.label}`));
  // Per-person access is on now: the old "switched off for the first release" note is gone.
  await expect(page.getByText(/switched off for the first release/)).toHaveCount(0);
});

test.describe("viewer", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test("sees 7.2 with the rate as text, no rate form and no upload links", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByTestId("ds-row-atl").getByText("Nothing uploaded yet")).toBeVisible();
    await expect(page.getByTestId("ds-rate")).toHaveText("BDT 123 per USD");
    await expect(page.getByTestId("ds-rate-form")).toHaveCount(0);
    await expect(page.locator('input[name="rate"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save rate" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Open its upload card" })).toHaveCount(0);
  });
  test("sees 7.3 as a Viewer with a Sign in link", async ({ page }) => {
    await page.goto("/settings/access");
    await expect(page.getByTestId("ma-role").getByText("Viewer", { exact: true })).toBeVisible();
    await page.getByTestId("ma-role").getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/sign-in/);
  });
  test("sees 1 Home has no data yet, with no upload link", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("This page needs the CB Media Spent Report file.")).toBeVisible();
    await expect(page.getByText("Not uploaded yet. The admin uploads it in Data Entry.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Upload it" })).toHaveCount(0);
    await expect(page.locator('a[href="/data-entry#card-fy"]')).toHaveCount(0);
  });
  test("sees 2.3 OOH has no data yet, with no upload link", async ({ page }) => {
    await page.goto("/ooh");
    await expect(page.getByText("This page needs the Billboard master sheet file.")).toBeVisible();
    await expect(page.getByText("Not uploaded yet. The admin uploads it on this page.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Upload it" })).toHaveCount(0);
  });
  for (const [url, name] of [["/digital-performance", "2.2 Digital Media Performance"], ["/influencer", "2.4 Influencer Campaign Performance"]] as const) {
    test(`sees ${name} has no data yet, with no upload link`, async ({ page }) => {
      await page.goto(url);
      await expect(page.getByText("This page needs the Digital file.")).toBeVisible();
      await expect(page.getByText("Not uploaded yet. The admin uploads it in Data Entry.")).toBeVisible();
      await expect(page.getByRole("link", { name: "Upload it" })).toHaveCount(0);
    });
  }
  for (const [url, name, file] of [
    ["/billing/overview", "5.1 Billing Overview", "Dashboard Media Final"],
    ["/billing/sheet", "5.3 Media Billing Data Sheet", "Dashboard Media Final"],
    ["/billing/ooh", "5.4 OOH Media Bill Details", "Billboard Billing Status"],
  ] as const) {
    test(`sees ${name} has no data yet, with no upload link`, async ({ page }) => {
      await page.goto(url);
      await expect(page.getByText(`This page needs the ${file} file.`)).toBeVisible();
      await expect(page.getByText("Not uploaded yet. The admin uploads it in Data Entry.")).toBeVisible();
      await expect(page.getByRole("link", { name: "Upload it" })).toHaveCount(0);
    });
  }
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
  test("7.2 and 7.3 have no sideways scroll", async ({ page }) => {
    for (const [url, id] of [["/settings", "ds-rate-form"], ["/settings/access", "ma-sections"]] as const) {
      await page.goto(url);
      await expect(page.getByTestId(id)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), url).toBeLessThanOrEqual(375);
    }
  });
  test("Home, 5.3 and 5.4 with no data have no sideways scroll", async ({ page }) => {
    for (const url of ["/", "/billing/sheet", "/billing/ooh"]) {
      await page.goto(url);
      await expect(page.getByText("No data yet")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), url).toBeLessThanOrEqual(375);
    }
  });
});
