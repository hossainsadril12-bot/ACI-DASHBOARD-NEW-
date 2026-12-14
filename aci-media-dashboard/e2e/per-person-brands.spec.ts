import fs from "node:fs";
import { test, expect, type Browser, type Locator, type Page } from "@playwright/test";
import * as XLSX from "xlsx";
import { addBusinessesAsNew, fileOf, publishBtn, uploadToCard } from "./helpers";
import { withE2eStore } from "./ooh-helpers";
import { hasClientFiles } from "../src/lib/ingest/test-workbooks";
import type { FyRow } from "../src/lib/ingest/readers/fy";
import { fyStartOf } from "../src/lib/manual/rules";
import { fySpendView } from "../src/lib/pages/fy-spend";
import { SESSION_COOKIE, createSession } from "../src/auth/session";
import { createBrand, getCatalog } from "../src/store/catalog";
import { getActiveData } from "../src/store/datasets";
import { setRequireSignIn } from "../src/store/staff";

// Brands per person, end to end on the e2e server: the admin limits a Viewer to one brand of one business on 7.1, the
// person signs in, sets their own password, and sees only that brand on FY Media Spend, in its Excel download and on
// 7.3 My Access. The admin's own page shows the other brand (the positive control).
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const FY_FILE = "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx";
const PERSON = { id: "E2E-BR1", name: "E2E Brand Viewer", first: "first-Brand-e2e-2031", own: "own-Brand-e2e-2031-x" };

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

async function fyLoaded(page: Page) {
  await page.goto("/fy-spend");
  await expect(page.getByTestId("fy-table").filter({ visible: true })).toBeVisible({ timeout: 30_000 });
}

/** FY Media Spend as Excel: the Brand column of the brand table, without the total rows. */
async function fyBrands(page: Page): Promise<string[]> {
  await expect(page.getByTestId("download-menu").filter({ visible: true })).toHaveCount(1, { timeout: 30_000 });
  await clickUntil(page.getByTestId("download-menu"), page.getByRole("menu"));
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("menu").getByRole("menuitem", { name: "Excel (.xlsx)" }).click()]);
  const wb = XLSX.read(fs.readFileSync((await dl.path())!));
  const table = wb.SheetNames.find((n) => n !== "Summary")!;
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[table]);
  return [...new Set(rows.map((r) => String(r.Brand ?? "")))].filter((b) => b && b !== "Total");
}

/** A business with at least two visible brands on the FY page: their first brand line is "mine", the second "other". */
let pick: { biz: string; mine: string; other: string } | null = null;

test.beforeAll(async () => {
  test.skip(!hasClientFiles, "client files not present");
});

test.afterAll(async () => {
  await withE2eStore((store) => setRequireSignIn(store, false));
});

test("0. FY data is in; pick a business with two brands; the admin sees both (positive control)", async ({ page }) => {
  test.setTimeout(180_000);
  if (!(await withE2eStore((store) => getActiveData(store, "fy")))) {
    const dialog = await uploadToCard(page, "fy", [fileOf(FY_FILE)]);
    await addBusinessesAsNew(page, dialog.getByTestId("preview-row"));
    await publishBtn(page).click();
    await expect(page.getByText(/^Published 1 file: FY spend/)).toBeVisible();
  }
  pick = await withE2eStore(async (store) => {
    const fy = await getActiveData<FyRow[]>(store, "fy");
    const catalog = await getCatalog(store);
    for (const b of catalog.businesses.filter((x) => !x.hidden)) {
      const view = fySpendView({ rows: fy!.data, fyStart: fyStartOf(fy, new Date()), businessOf: catalog.businessOf, brandOf: catalog.brandOf, business: { slug: b.slug, name: b.name }, media: "All" });
      // The e2e store has few catalog brands: a line is usable when its brand is on this business, or is new and can be added.
      const lines = view.groups.flatMap((g) => g.lines).filter((l) => {
        const br = catalog.brandOf(l.name);
        return br ? !br.hidden && br.businessSlug === b.slug : true;
      });
      if (lines.length >= 2) {
        for (const l of lines.slice(0, 2)) if (!catalog.brandOf(l.name)) await createBrand(store, b.slug, l.name);
        return { biz: b.name, mine: lines[0].name, other: lines[1].name };
      }
    }
    return null;
  });
  expect(pick, "a business with two brands on the FY page").not.toBeNull();
  await fyLoaded(page);
  const table = page.getByTestId("fy-table");
  await expect(table.getByText(pick!.mine, { exact: true }).first()).toBeVisible();
  await expect(table.getByText(pick!.other, { exact: true }).first()).toBeVisible();
});

test("1-5. the admin limits a Viewer to one brand; they see only that brand on the page, in the download and on My Access", async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const p = pick!;
  const admin = await freshContext(browser, baseURL);
  const { token, expiresAt } = await withE2eStore((store) => createSession(store));
  await admin.addCookies([{ name: SESSION_COOKIE, value: token, url: baseURL!, httpOnly: true, secure: true, sameSite: "Lax", expires: Math.floor(expiresAt.getTime() / 1000) }]);
  const person = await freshContext(browser, baseURL);
  try {
    // 1. 7.1: Add person, Viewer, Media Spend, Some businesses, that business, Some brands, one brand.
    const page = await admin.newPage();
    await page.goto("/settings/users");
    const dialog = page.getByRole("dialog");
    await clickUntil(page.getByRole("button", { name: "Add person" }), dialog);
    await dialog.getByLabel("Staff ID", { exact: true }).fill(PERSON.id);
    await dialog.getByLabel("Name", { exact: true }).fill(PERSON.name);
    await dialog.getByLabel("First password", { exact: true }).fill(PERSON.first);
    await dialog.getByRole("radio", { name: /^Viewer/ }).check();
    await dialog.getByRole("group", { name: "Sections" }).getByRole("checkbox", { name: "Media Spend", exact: true }).check();
    const businesses = dialog.getByRole("group", { name: "Businesses" });
    await businesses.getByRole("radio", { name: "Some businesses", exact: true }).check();
    await businesses.getByRole("checkbox", { name: p.biz, exact: true }).check();
    const brands = businesses.getByRole("group", { name: `Brands for ${p.biz}` });
    await brands.getByRole("radio", { name: "Some brands", exact: true }).check();
    await brands.getByRole("checkbox", { name: p.mine, exact: true }).check();
    await dialog.getByRole("button", { name: "Add person", exact: true }).click();
    await expect(page.getByText(`Added ${PERSON.name}. They set their own password at first sign-in.`)).toBeVisible();
    const row = page.getByTestId("users-table").getByRole("row").filter({ hasText: PERSON.id });
    await expect(row).toContainText(p.biz);
    await expect(row).toContainText("1 brand");

    // 2. The person signs in and sets their own password; they land on their first page.
    const me = await person.newPage();
    await signIn(me, PERSON.id, PERSON.first);
    await expect(me).toHaveURL(/\/change-password$/);
    await me.getByLabel("Current password", { exact: true }).fill(PERSON.first);
    await me.getByLabel("New password", { exact: true }).fill(PERSON.own);
    await me.getByLabel("Repeat new password", { exact: true }).fill(PERSON.own);
    await me.getByRole("button", { name: "Save password" }).click();
    await expect(me).toHaveURL(/\/calendar$/);

    // 3. FY Media Spend: their brand and their business total; never the other brand.
    await fyLoaded(me);
    const table = me.getByTestId("fy-table");
    await expect(table.getByText(p.mine, { exact: true }).first()).toBeVisible();
    await expect(table.getByText(`${p.biz} total`, { exact: true })).toBeVisible();
    await expect(me.getByText(p.other, { exact: true })).toHaveCount(0);

    // 4. The Excel download has only their brand.
    expect(await fyBrands(me)).toEqual([p.mine]);

    // 5. 7.3 My Access names it.
    await me.goto("/settings/access");
    await expect(me.getByTestId("ma-brands")).toContainText(`${p.biz}: ${p.mine}`);
  } finally {
    await admin.close();
    await person.close();
  }
});
