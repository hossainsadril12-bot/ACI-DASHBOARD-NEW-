import fs from "node:fs";
import { test, expect, type Browser, type Locator, type Page } from "@playwright/test";
import * as XLSX from "xlsx";
import { addBusinessesAsNew, fileOf, publishBtn, uploadToCard } from "./helpers";
import { withE2eStore } from "./ooh-helpers";
import { hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { SESSION_COOKIE, createSession } from "../src/auth/session";
import { getCatalog } from "../src/store/catalog";
import { getActiveData } from "../src/store/datasets";
import { setRequireSignIn } from "../src/store/staff";

// Per-person access, end to end on the e2e server: the admin adds an Editor limited to one business on 7.1 User
// Settings, the person signs in, sets their own password, and sees only their sections and their business (pages,
// Business filter, the FY Media Spend download). Then the admin switches Require sign-in on, and off again.
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const FY_FILE = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
const PERSON = { id: "E2E-ED1", name: "E2E Editor One", first: "first-Pass-e2e-2031", own: "own-Pass-e2e-2031-x" };

/** A context with no cookies: a visitor, or someone about to sign in. */
const freshContext = (browser: Browser, baseURL: string | undefined) => browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });

/** Clicks `target` until `shown` is visible: a click before the page has hydrated is lost. */
async function clickUntil(target: Locator, shown: Locator) {
  await expect(async () => {
    if (!(await shown.isVisible())) await target.click({ timeout: 2_000 });
    await expect(shown).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

async function signIn(page: Page, user: string, password: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Staff ID or user name").fill(user);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

const signOut = (page: Page) => page.getByRole("button", { name: "Sign out" }).click();

async function openMenu(page: Page) {
  await expect(page.getByTestId("download-menu").filter({ visible: true })).toHaveCount(1, { timeout: 30_000 });
  await clickUntil(page.getByTestId("download-menu"), page.getByRole("menu"));
  return page.getByRole("menu");
}

/** Closes the menu and waits until it is gone: a menu still fading out would look open to the next openMenu. */
async function closeMenu(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
}

/** FY Media Spend as Excel: the Group column of the brand table (business names, then Grand total). */
async function fyGroups(page: Page) {
  const menu = await openMenu(page);
  const [dl] = await Promise.all([page.waitForEvent("download"), menu.getByRole("menuitem", { name: "Excel (.xlsx)" }).click()]);
  const wb = XLSX.read(fs.readFileSync((await dl.path())!));
  expect(wb.SheetNames[0]).toBe("Summary");
  const table = wb.SheetNames.find((n) => n !== "Summary")!;
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[table]);
  return { groups: [...new Set(rows.map((r) => String(r.Group)))], summary: XLSX.utils.sheet_to_csv(wb.Sheets.Summary) };
}

/** The FY page has streamed in and its table is showing. */
async function fyLoaded(page: Page) {
  await page.goto("/fy-spend");
  await expect(page.getByTestId("fy-table").filter({ visible: true })).toBeVisible({ timeout: 30_000 });
}

/** The Business filter: buttons (few businesses) or the dropdown's trigger (many). */
const businessFilter = (page: Page) => page.getByRole("group", { name: "Business" }).or(page.getByRole("button", { name: /^Business: / }));

const requireSwitch = (page: Page) => page.getByRole("switch", { name: "Require sign-in" });

/** Sets Require sign-in on 7.1 as the admin, and waits for the saved message. */
async function setRequire(page: Page, on: boolean) {
  await page.goto("/settings/users");
  const sw = requireSwitch(page);
  await expect(sw).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    if ((await sw.getAttribute("aria-checked")) !== String(on)) await sw.click({ timeout: 2_000 });
    await expect(sw).toHaveAttribute("aria-checked", String(on), { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByText(on ? "Require sign-in is on. Everyone must sign in." : "Require sign-in is off. Anyone can read every page.")).toBeVisible();
}

let biz = "";
let other = "";

test.beforeAll(async () => {
  test.skip(!hasClientFiles, "client files not present");
});

// Whatever happens above, later specs expect Require sign-in off.
test.afterAll(async () => {
  await withE2eStore((store) => setRequireSignIn(store, false));
});

test("0. FY data is in, and the admin's FY download has several businesses (the positive control)", async ({ page }) => {
  test.setTimeout(180_000);
  if (!(await withE2eStore((store) => getActiveData(store, "fy")))) {
    const dialog = await uploadToCard(page, "fy", [fileOf(FY_FILE)]);
    await addBusinessesAsNew(page, dialog.getByTestId("preview-row"));
    await publishBtn(page).click();
    await expect(page.getByText(/^Published 1 file: FY spend/)).toBeVisible();
  }
  const visible = new Set((await withE2eStore(getCatalog)).businesses.filter((b) => !b.hidden).map((b) => b.name));
  await fyLoaded(page);
  const { groups } = await fyGroups(page);
  const businesses = groups.filter((g) => visible.has(g));
  expect(businesses.length, `FY groups ${groups.join(", ")}`).toBeGreaterThan(1);
  [biz, other] = businesses;
  // The admin sees the Business filter, the other business on the page, and the source file in the menu.
  await expect(businessFilter(page).first()).toBeVisible();
  await expect(page.getByTestId("fy-table").getByText(`${other} total`, { exact: true })).toBeVisible();
  const menu = await openMenu(page);
  await expect(menu.getByRole("menuitem", { name: FY_FILE })).toBeVisible();
  await closeMenu(page);
  expect((await page.request.get("/api/download/source/fy")).status()).toBe(200);
});

test("1-7. the admin adds an Editor for one business; they sign in, set a password and see only what they were given", async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  expect(biz, "test 0 chose the business").not.toBe("");
  const context = await freshContext(browser, baseURL);
  // The admin at this desk has their own session, so signing out here leaves the session other specs share.
  const { token, expiresAt } = await withE2eStore((store) => createSession(store));
  await context.addCookies([{ name: SESSION_COOKIE, value: token, url: baseURL!, httpOnly: true, secure: true, sameSite: "Lax", expires: Math.floor(expiresAt.getTime() / 1000) }]);
  const page = await context.newPage();
  try {
    // 1. 7.1 User Settings: Add person.
    await page.goto("/settings/users");
    await expect(page.getByRole("heading", { name: "7.1 User Settings" })).toBeVisible();
    const dialog = page.getByRole("dialog");
    await clickUntil(page.getByRole("button", { name: "Add person" }), dialog);
    await dialog.getByLabel("Staff ID", { exact: true }).fill(PERSON.id);
    await dialog.getByLabel("Name", { exact: true }).fill(PERSON.name);
    await dialog.getByLabel("First password", { exact: true }).fill(PERSON.first);
    await dialog.getByRole("radio", { name: /^Editor/ }).check();
    const sections = dialog.getByRole("group", { name: "Sections" });
    await sections.getByRole("checkbox", { name: "Media Spend", exact: true }).check();
    await sections.getByRole("checkbox", { name: "Billing & Statement", exact: true }).check();
    const businesses = dialog.getByRole("group", { name: "Businesses" });
    await businesses.getByRole("radio", { name: "Some businesses", exact: true }).check();
    await businesses.getByRole("checkbox", { name: biz, exact: true }).check();
    await dialog.getByRole("button", { name: "Add person", exact: true }).click();
    await expect(page.getByText(`Added ${PERSON.name}. They set their own password at first sign-in.`)).toBeVisible();
    await expect(dialog).toHaveCount(0);
    const row = page.getByTestId("users-table").getByRole("row").filter({ hasText: PERSON.id });
    await expect(row).toContainText("Editor");
    await expect(row).toContainText("Media Spend, Billing & Statement");
    await expect(row).toContainText(biz);
    await expect(row).toContainText("Must set password");

    // 2. The admin signs out; the person signs in with the password the admin typed.
    await signOut(page);
    await expect(page.getByRole("link", { name: "Login", exact: true })).toBeVisible();
    await signIn(page, PERSON.id, PERSON.first);

    // 3. They must set their own password first; any other page sends them back here.
    await expect(page).toHaveURL(/\/change-password$/);
    await expect(page.getByRole("heading", { name: "Set your own password" })).toBeVisible();
    await page.goto("/fy-spend");
    await expect(page).toHaveURL(/\/change-password$/);
    await page.getByLabel("Current password", { exact: true }).fill(PERSON.first);
    await page.getByLabel("New password", { exact: true }).fill(PERSON.own);
    await page.getByLabel("Repeat new password", { exact: true }).fill(PERSON.own);
    await page.getByRole("button", { name: "Save password" }).click();
    // Their first page: the first page of their first section (3.1 Monthly Activity Calendar).
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(page.locator("h1").first()).toContainText("Monthly Activity Calendar");

    // 4. The sidebar: Media Spend, Billing & Statement, Data Entry (an Editor), and Settings (7.2 and 7.3, open to every person).
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect.poll(async () => (await nav.getByRole("button").allInnerTexts()).map((t) => t.trim())).toEqual(["Media Spend", "Billing & Statement", "Data Entry", "Settings"]);
    // Open every group (a click before the page has hydrated is lost; the group holding this page starts open).
    for (const head of await nav.getByRole("button").all()) {
      await expect(async () => {
        if ((await head.getAttribute("aria-expanded")) !== "true") await head.click({ timeout: 2_000 });
        await expect(head).toHaveAttribute("aria-expanded", "true", { timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
    }
    const links = nav.getByRole("link");
    await expect.poll(async () => (await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")))).sort()).toEqual(
      ["/billing/ooh", "/billing/overview", "/billing/sheet", "/billing/vendors", "/calendar", "/data-entry", "/data-entry?tab=history", "/data-entry?tab=manual", "/fy-spend", "/settings", "/settings/access"],
    );
    await expect(page.getByText(PERSON.name)).toBeVisible();

    // 5. A page they were not given: No access, and Sign out works from there.
    await page.goto("/atl");
    await expect(page).toHaveURL(/\/no-access$/);
    await expect(page.getByRole("heading", { name: "No access" })).toBeVisible();
    await signOut(page);
    await expect(page.getByRole("link", { name: "Login", exact: true })).toBeVisible();
    // Signing in again with their own password goes straight to their first page.
    await signIn(page, PERSON.id, PERSON.own);
    await expect(page).toHaveURL(/\/calendar$/);

    // 6. One business: no Business filter, and no other business on the page.
    await fyLoaded(page);
    await expect(page.locator("h1").first()).toContainText("FY Media Spend");
    await expect(businessFilter(page)).toHaveCount(0);
    await expect(page.getByTestId("fy-table").getByText(`${biz} total`, { exact: true })).toBeVisible();
    await expect(page.getByText(`${other} total`, { exact: true })).toHaveCount(0);

    // 7. The FY Media Spend download has only their business, and no source Excel.
    const menu = await openMenu(page);
    await expect(menu.getByText("Source Excel", { exact: true })).toHaveCount(0);
    await expect(menu.getByRole("menuitem", { name: FY_FILE })).toHaveCount(0);
    await closeMenu(page);
    const { groups, summary } = await fyGroups(page);
    expect(groups.filter((g) => g !== "Grand total")).toEqual([biz]);
    expect(summary).toContain(`Business: ${biz}`);
    expect((await page.request.get("/api/download/source/fy")).status()).toBe(403);

    await signOut(page);
    await expect(page.getByRole("link", { name: "Login", exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("8-9. the admin switches Require sign-in on: a visitor is sent to Sign in; off again: they read Home", async ({ page, browser, baseURL }) => {
  const visitor = await freshContext(browser, baseURL);
  try {
    const v = await visitor.newPage();
    // Positive control: while it is off, a visitor reads Home.
    await v.goto("/");
    await expect(v).toHaveURL(/\/$/);
    await expect(v.getByRole("link", { name: "Login", exact: true })).toBeVisible();

    await setRequire(page, true);
    await v.goto("/");
    await expect(v).toHaveURL(/\/sign-in$/);
    await expect(v.getByText("Sign in with the staff ID and password the admin gave you.")).toBeVisible();

    // 9. Off again, so later specs read every page as before.
    await setRequire(page, false);
    await v.goto("/");
    await expect(v).toHaveURL(/\/$/);
    await expect(v.getByRole("link", { name: "Login", exact: true })).toBeVisible();
  } finally {
    await visitor.close();
  }
});
