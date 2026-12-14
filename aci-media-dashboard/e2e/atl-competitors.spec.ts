import { test, expect, type Page } from "@playwright/test";
import { atlLine, atlSettled, checkDialog, exactly, listOptions, pickOption, sheetFile, uploadToAtl, type Upload } from "./helpers";

// ATL competitors under each TV category, end to end: an ATL file's new competitors in first setup's brands view, Add
// all, Publish; then the business page's TV categories: rename into another name (merge), hide, delete (Skipped names),
// restore, each seen on the ATL page. A built-in file with a category no other spec uses, so it needs no client files.
// Serial: each step builds on the one before.
test.describe.configure({ mode: "serial" });

const CATEGORY = "E2E Rivals Soap";
const BUSINESS = "E2E Rivals Co";
const OURS = "E2E Rivals";
/** The file's rows, in its order: our brand, then five competitors. GRP; spend is GRP x 100 BDT. */
const ROWS: [string, number][] = [[OURS, 50], ["Alpha Soap", 40], ["Bravo Soap", 30], ["Charlie Soap", 20], ["Delta Soap", 10], ["Echo Soap", 5]];
const COMPETITORS = ROWS.slice(1).map(([n]) => n);
const TOTAL_GRP = ROWS.reduce((a, [, g]) => a + g, 0); // 155

/** One ATL dashboard for Jul'26, titled CATEGORY. */
const rivals = (): Upload => {
  const jul = new Date(Date.UTC(2026, 6, 1));
  return sheetFile("e2e-rivals-soap.xlsx", [[`Brand Name: ${CATEGORY}`], ["Brand Name", jul], [null, "GRP", "Spend"], ...ROWS.map(([b, g]) => [b, g, g * 100])], "GRP");
};

/** Opens the business page from /businesses. */
const openBusiness = async (page: Page) => {
  await page.goto("/businesses");
  await page.getByRole("link", { name: BUSINESS, exact: true }).click();
  await expect(page.getByRole("heading", { name: BUSINESS, exact: true })).toBeVisible();
};
/** The category's row button in TV categories, opened (it stays open across a refresh, or opens again). */
const openCategory = async (page: Page) => {
  const toggle = page.getByRole("button", { name: CATEGORY, exact: true });
  await expect(async () => {
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true", { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
};
/** One competitor's line in the open category. */
const competitorLine = (page: Page, name: string) =>
  page.getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) });
/** Opens a competitor's menu and picks an item by its label (the item's name also holds its hint). */
const menuPick = async (page: Page, name: string, item: "Rename" | "Hide" | "Show" | "Delete") => {
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: new RegExp(`^${item}\\b`) }).click();
};

/** The ATL page on this category: the competitive set rows as [brand, GRP], and the set's total GRP. */
const atlSet = async (page: Page) => {
  await page.goto("/atl");
  const row = page.getByTestId("atl-overview-row").filter({ hasText: CATEGORY });
  await expect(row).toHaveCount(1);
  await page.goto(`/atl?cat=${encodeURIComponent((await row.getAttribute("data-slug"))!)}`);
  await expect(page.getByTestId("atl-detail")).toHaveAttribute("aria-label", `${CATEGORY} · TV competitive monitoring`);
  const rows = await page.getByTestId("atl-set-row").evaluateAll((trs) => trs.map((tr) => {
    const cells = tr.querySelectorAll("td");
    return [cells[0].querySelector("span span")!.textContent!.trim(), cells[1].textContent!.trim()] as [string, string];
  }));
  const total = (await page.getByTestId("atl-set-total").locator("td").nth(1).textContent())!.trim();
  return { rows, names: rows.map(([n]) => n), total };
};
/** The SOV ranking's brand names. */
const rankingNames = (page: Page) => page.getByTestId("atl-ranking-bar").evaluateAll((lis) => lis.map((li) => li.getAttribute("title") ?? ""));

test("1. upload: new competitors by TV category, our brand in green, first 3 and +2 more, Add all, Undo, Publish", async ({ page }) => {
  const dialog = await uploadToAtl(page, [rivals()]);
  // First setup: the category's business and our brand in the categories table.
  await expect(dialog.getByTestId("setup-category").filter({ hasText: CATEGORY })).toContainText("needs a business");
  await dialog.getByRole("button", { name: "Check categories" }).click();
  const onList = (await listOptions(page, exactly(`Business for ${CATEGORY}`))).some(([, label]) => label === BUSINESS);
  await pickOption(page, exactly(`Business for ${CATEGORY}`), exactly(onList ? BUSINESS : "New business…"));
  if (!onList) await dialog.getByLabel(`New business name for ${CATEGORY}`, { exact: true }).fill(BUSINESS);
  await pickOption(page, exactly(`Add one of our brands to ${CATEGORY}`), exactly(OURS));
  await dialog.getByRole("button", { name: "Confirm 1 category" }).click();
  await atlSettled(dialog);

  // The brands view: the competitors under their TV category.
  await dialog.getByRole("button", { name: "Check brands" }).click();
  const s = dialog.getByTestId("brands-row").filter({ hasText: CATEGORY });
  await expect(s).toHaveCount(1);
  await expect(s.getByText(CATEGORY, { exact: true })).toBeVisible();
  await expect(s.getByTitle(OURS, { exact: true })).toHaveText(`Our brand: ${OURS}`); // the green pill, read out as ours
  for (const n of COMPETITORS.slice(0, 3)) await expect(s.getByText(n, { exact: true })).toBeVisible();
  for (const n of COMPETITORS.slice(3)) await expect(s.getByText(n, { exact: true })).toHaveCount(0);
  await expect(s.getByTitle(OURS, { exact: true })).toHaveCount(1); // our brand is never offered as a competitor
  await s.getByRole("button", { name: `Show 2 more for ${CATEGORY}` }).click();
  for (const n of COMPETITORS) await expect(s.getByText(n, { exact: true })).toBeVisible();

  // Add all (our brand and the five competitors), Undo, Add all again.
  const added = dialog.getByText("Added.", { exact: true });
  await dialog.getByRole("button", { name: "Add all 6" }).click();
  await expect(added).toBeVisible();
  await atlSettled(dialog);
  await expect(dialog.getByRole("button", { name: /^Add all/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Undo" }).click();
  await expect(added).toHaveCount(0);
  await atlSettled(dialog);
  await dialog.getByRole("button", { name: "Add all 6" }).click();
  await expect(added).toBeVisible();
  await atlSettled(dialog);
  await dialog.getByRole("button", { name: "Back", exact: true }).click();

  await dialog.getByRole("button", { name: "Publish 1", exact: true }).click();
  await expect(page.getByText(new RegExp(`^Published 1 file: ATL, ${CATEGORY}`))).toBeVisible();
  await expect(checkDialog(page)).toHaveCount(0);

  const atl = await atlSet(page);
  expect(atl.names.sort()).toEqual([OURS, ...COMPETITORS].sort());
  expect(atl.total).toBe(String(TOTAL_GRP));
});

test("2. business page: TV categories lists our brand then the five competitors", async ({ page }) => {
  await openBusiness(page);
  const tv = page.getByTestId("atl-table").locator("tbody tr").filter({ hasText: CATEGORY }).first();
  await expect(tv.locator("td").nth(1)).toHaveText(OURS);
  await expect(tv.locator("td").nth(2)).toHaveText("5");
  await openCategory(page);
  await expect(competitorLine(page, OURS).getByText("Our brand", { exact: true })).toBeVisible();
  for (const n of COMPETITORS) await expect(competitorLine(page, n)).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^Show \d+ more$/ })).toHaveCount(0); // five fit
  await expect(page.getByRole("heading", { name: "Skipped names (0)" })).toBeVisible();
});

test("3. rename Bravo Soap to Alpha Soap: Rename and merge, one combined line on the ATL page", async ({ page }) => {
  await openBusiness(page);
  await openCategory(page);
  await menuPick(page, "Bravo Soap", "Rename");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Rename Bravo Soap" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save" })).toBeVisible(); // its own name: no merge yet
  await dialog.getByLabel("Competitor name").fill("Alpha Soap");
  await expect(dialog.getByText("Same name as Alpha Soap. They will merge into one.")).toBeVisible();
  await dialog.getByRole("button", { name: "Rename and merge" }).click();
  await expect(page.getByText("Merged into Alpha Soap.")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await openCategory(page);
  await expect(competitorLine(page, "Bravo Soap")).toHaveCount(0);
  await expect(competitorLine(page, "Alpha Soap").getByText("Also matches: Bravo Soap")).toBeVisible();

  const atl = await atlSet(page);
  expect(atl.rows.filter(([n]) => n === "Alpha Soap")).toEqual([["Alpha Soap", "70"]]); // 40 + 30
  expect(atl.names).not.toContain("Bravo Soap");
  expect(atl.total).toBe(String(TOTAL_GRP));
});

test("4. hide Charlie Soap: off the ATL lists, totals unchanged", async ({ page }) => {
  await openBusiness(page);
  await openCategory(page);
  await menuPick(page, "Charlie Soap", "Hide");
  await expect(competitorLine(page, "Charlie Soap").getByText("Hidden", { exact: true })).toBeVisible();

  const atl = await atlSet(page);
  expect(atl.names).not.toContain("Charlie Soap");
  expect(atl.names).toContain("Delta Soap"); // positive control: the others stay listed
  expect(await rankingNames(page)).not.toContain("Charlie Soap");
  expect(atl.total).toBe(String(TOTAL_GRP)); // its 20 GRP still count
});

test("5. delete Delta Soap: in Skipped names, gone from the ATL page, and not offered again by the same file", async ({ page }) => {
  await openBusiness(page);
  await openCategory(page);
  await menuPick(page, "Delta Soap", "Delete");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: 'Delete the "Delta Soap" row?' })).toBeVisible();
  await expect(dialog.getByText("Use this only for junk or misread rows. Only want it off the ATL page? Use Hide instead.")).toBeVisible();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText('"Delta Soap" deleted.')).toBeVisible();
  await expect(page.getByRole("heading", { name: "Skipped names (1)" })).toBeVisible();
  const skipped = page.getByTestId("skipped-table").locator("tbody tr");
  await expect(skipped).toHaveCount(1);
  await expect(skipped.locator("td").nth(0)).toHaveText("Delta Soap");
  await expect(skipped.locator("td").nth(1)).toHaveText(CATEGORY);
  await openCategory(page);
  await expect(competitorLine(page, "Delta Soap")).toHaveCount(0);

  const atl = await atlSet(page);
  expect(atl.names).not.toContain("Delta Soap");
  expect(atl.names).toContain("Echo Soap");
  expect(atl.total).toBe(String(TOTAL_GRP - 10)); // the row and its numbers are gone

  // The same file again: the category asks nothing, and no name is new (Delta Soap is skipped, not new).
  const again = await uploadToAtl(page, [rivals()]);
  const line = atlLine(again, CATEGORY);
  await expect(line).toHaveAttribute("data-status", "ready");
  await expect(line.getByText(/new brands? to check/)).toHaveCount(0);
  await expect(again.getByRole("button", { name: /^Sort/ })).toHaveCount(0);
  await expect(again.getByText("Delta Soap", { exact: true })).toHaveCount(0);
  await again.getByRole("button", { name: "Close", exact: true }).click();
  await expect(checkDialog(page)).toHaveCount(0);
});

test.describe("6. viewer", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("sees the competitors and the skipped name, but no competitor menu and no Restore", async ({ page }) => {
    await openBusiness(page);
    await openCategory(page);
    await expect(competitorLine(page, "Alpha Soap")).toHaveCount(1);
    await expect(page.getByRole("button", { name: /^Actions for / })).toHaveCount(0);
    await expect(page.getByTestId("skipped-table").locator("tbody tr")).toHaveCount(1);
    await expect(page.getByRole("button", { name: /^Restore/ })).toHaveCount(0);
  });
});

test("7. restore Delta Soap: back on the ATL page straight away", async ({ page }) => {
  await openBusiness(page);
  await expect(page.getByRole("button", { name: /^Actions for / })).toHaveCount(0); // closed category: no menus yet
  await page.getByRole("button", { name: "Restore Delta Soap" }).click();
  await expect(page.getByText('"Delta Soap" restored.')).toBeVisible();
  await expect(page.getByRole("heading", { name: "Skipped names (0)" })).toBeVisible();
  await openCategory(page);
  await expect(competitorLine(page, "Delta Soap")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Actions for Delta Soap" })).toBeVisible(); // the admin's menu, the viewer check's control

  const atl = await atlSet(page);
  expect(atl.rows.filter(([n]) => n === "Delta Soap")).toEqual([["Delta Soap", "10"]]);
  expect(atl.total).toBe(String(TOTAL_GRP));
});
