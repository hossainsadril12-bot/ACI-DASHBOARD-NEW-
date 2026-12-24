import { test, expect } from "@playwright/test";
import { hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { exactly, fileOf, listOptions, pickValue, publishToAtl } from "./helpers";
import { ensurePlanBrand } from "./plan-seed";

// Design-system dropdowns (FormSelect) and the search built into Table, against real behaviour. Seeds one of his ATL
// files (Savlon Soap), whose competitive set is a long table with a total row. A dropdown inside a dialog (the bill
// dialog) is covered in manual-entry.spec.ts ("The popup of a dropdown inside the dialog opens above it").
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const SAVLON = "atl/1._2026_Dash_Board_-_Savlon_Soap_-_Oct26.xlsx";

test("seed: Savlon Soap's ATL file", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(120_000);
  await publishToAtl(page, [fileOf(SAVLON)], "Others", /^Published 1 file/);
});

/**
 * The ATL detail for Savlon Soap's overview row. Other specs' categories (atl-competitors, atl-upload) sort before it
 * by business and have no data in the overview's month, so the first row is not his.
 */
const openDetail = async (page: import("@playwright/test").Page) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/atl");
  const row = page.getByTestId("atl-overview-row").filter({ has: page.getByRole("link", { name: "ACI Savlon Soap", exact: true }) });
  await expect(row).toBeVisible();
  // The overview's starting columns are hidden once the page hydrates. Rows above then stop wrapping and the table gets
  // shorter: a click made at that moment presses the link and lets go beside it.
  await expect(row.locator("[data-col-hidden]")).not.toHaveCount(0, { timeout: 30_000 });
  await row.getByRole("link", { name: "ACI Savlon Soap", exact: true }).click();
  await expect(page).toHaveURL(/[?&]cat=/, { timeout: 30_000 }); // his long detail: the first one is rendered cold
  return page.getByTestId("atl-detail");
};

test("Focus brand dropdown: visible shadowed list, a pick changes focus=", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  const detail = await openDetail(page);
  const before = new URL(page.url()).searchParams.get("focus");
  await page.getByRole("combobox", { name: "Focus brand" }).click();
  const list = page.getByRole("listbox");
  await expect(list).toBeVisible();
  const shadow = await list.evaluate((el) => {
    // The popup is the listbox or the nearest ancestor that carries the shadow.
    for (let n: Element | null = el; n; n = n.parentElement) {
      const s = getComputedStyle(n).boxShadow;
      if (s && s !== "none") return s;
    }
    return "none";
  });
  expect(shadow, "popup box-shadow").not.toBe("none");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);

  const options = await listOptions(page, "Focus brand");
  const other = options.find(([v]) => v && v !== (before ?? ""))!;
  expect(other, "a different brand to pick").toBeTruthy();
  await pickValue(page, "Focus brand", other[0]);
  await detail.getByRole("button", { name: "Show detail", exact: true }).click();
  await expect(page).toHaveURL(/[?&]focus=/);
  expect(new URL(page.url()).searchParams.get("focus")).not.toBe(before);
});

test("an auto-submitting dropdown submits the picked value (filter bar Brand on Plan)", async ({ page }) => {
  await ensurePlanBrand("E2E Search Brand");
  await page.goto("/plan?month=2031-06");
  const options = (await listOptions(page, exactly("Brand"))).filter(([v]) => v);
  expect(options.length, "brands in the store").toBeGreaterThan(0);
  const [value] = options[options.length - 1];
  await pickValue(page, exactly("Brand"), value);
  await expect(page).toHaveURL(new RegExp(`[?&]brand=${value}(&|#|$)`));
});

test("a long server-rendered table has its search field in the first HTML, so it never jumps down after load", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  await openDetail(page);
  expect(await page.getByTestId("atl-set-row").count(), "a long table").toBeGreaterThan(8);
  // The page as the server sends it, before any script runs: the set table's parts are server-rendered thead, tbody
  // and tr, which Table counts, so the toolbar is in this HTML.
  const res = await page.request.get(page.url());
  expect(res.ok()).toBe(true);
  const html = await res.text();
  expect(html).toContain('data-testid="atl-set"');
  expect(html).toContain('aria-label="Search competitive set"');
});

test("a long table is searchable: match, no match, clear; a short table has no search", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  const detail = await openDetail(page);
  const rows = detail.getByTestId("atl-set-row");
  const n = await rows.count();
  expect(n, "a long table").toBeGreaterThan(8);
  const total = detail.getByTestId("atl-set-total");
  await expect(total).toBeVisible();

  const search = detail.getByRole("searchbox", { name: "Search competitive set" });
  await expect(search).toBeVisible();
  const word = ((await rows.nth(0).locator("td").first().textContent()) ?? "").trim().split(/\s+/)[0];
  expect(word.length).toBeGreaterThan(0);
  await search.fill(word);
  const visible = await rows.evaluateAll((rs, w) => rs.filter((r) => !(r as HTMLElement).hidden).map((r) => r.textContent!.toLowerCase().includes(w.toLowerCase())), word);
  expect(visible.length, "some rows stay").toBeGreaterThan(0);
  expect(visible.length, "some rows hidden").toBeLessThan(n);
  expect(visible.every(Boolean), "every visible row matches").toBe(true);
  await expect(total).toBeHidden();

  await search.fill("zzqxj-no-such-text");
  await expect(detail.getByText("No rows match", { exact: false })).toBeVisible();
  await expect(rows.filter({ visible: true })).toHaveCount(0);

  await detail.getByRole("button", { name: "Clear search" }).click();
  await expect(rows.filter({ visible: true })).toHaveCount(n);
  await expect(total).toBeVisible();
  await expect(detail.getByText("No rows match")).toHaveCount(0);

  // The overview: a search field only when it is long. How many categories it holds depends on which specs ran first
  // (atl-competitors and atl-upload add theirs), so the rule is checked either way (the set table above is the positive
  // control).
  await page.goto("/atl");
  await expect(page.getByTestId("atl-overview-row").first()).toBeVisible();
  const overviewRows = await page.getByTestId("atl-overview-row").count();
  await expect(page.getByTestId("atl-overview").getByRole("searchbox")).toHaveCount(overviewRows > 8 ? 1 : 0);
});
