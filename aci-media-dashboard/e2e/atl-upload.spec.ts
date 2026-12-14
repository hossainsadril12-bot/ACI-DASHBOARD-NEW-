import { test, expect, type Locator, type Page } from "@playwright/test";
import { hasClientFiles, clientFile } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { readAtl, readAtlTitle } from "../src/lib/ingest/readers/atl";
import { monthLabel } from "../src/lib/ingest/cells";
import { UPLOAD_CARDS, notThisFileMessage } from "../src/lib/ingest/cards";
import { normName } from "../src/lib/names-normal";
import { SESSION_COOKIE, createSession } from "../src/auth/session";
import { getCatalog } from "../src/store/catalog";
import { changeOwnPassword, createStaff, setStaffActive } from "../src/store/staff";
import { E2E_ADMIN } from "./admin-credentials";
import {
  atlLine, atlPublish, atlSettled, card, checkDialog, chosen, dropdown, dropOnAtl, exactly, fileOf, listOptions, openUpload, pickOption, sheetFile,
  uploadToAtl, type Upload,
} from "./helpers";
import { withE2eStore } from "./ooh-helpers";

// The simpler ATL (TV) upload (spec docs/spine/specs/2026-12-14-atl-upload-design.md), end to end on the 3100 server
// with its temp store: first setup with his Dash Board files, a monthly file with one new brand name decided once, a
// wrong file left out of Publish N ready, a setup batch with Other files, the phone width, and a person limited to one
// business seeing only that business's chips. Built files use categories no other spec uses. Serial: each test builds
// on the categories the one before published.
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const FIRST_LINE = "This is your first ATL upload, so nothing is on your list yet. Set it up once. Next month this is skipped.";

// ---- His files (Asset/xlsx, skipped when missing): one with no business guessed (red), two guessed (Hygiene). ----
const MUSTARD_FILE = "atl/10._2026_Dash_Board_-_Mustard_Oil_-_Oct26.xlsx";
const REAL = [MUSTARD_FILE, "atl/7._2026_Dash_Board_-_Freedom-_Oct26.xlsx", "atl/8._2026_Dash_Board_-_Diaper_-_Oct26.xlsx"];

/** His file with its title and the newest month in it, as the reader reads it. */
function his(rel: string) {
  const wb = openWorkbook(new Uint8Array(clientFile(rel)));
  const title = readAtlTitle(wb);
  const data = readAtl(wb, { fileName: rel, atlCategory: { slug: "x", name: title, business: "x", ownBrands: [] } }).data;
  return { rel, title, month: monthLabel(Object.keys(data.months).sort().pop()!) };
}

// ---- Built Dash Board files: our brand first, then the competitors. GRP; spend is GRP x 100 BDT. ----
const BIZ = "E2E Monthly Co";
const OTHER_BIZ = "E2E Monthly Other Co";
const SOAP = { title: "E2E Monthly Soap", file: "e2e-monthly-soap.xlsx", ours: "E2E Monthly", rows: [["E2E Monthly", 50], ["Kilo Soap", 40], ["Lima Soap", 30]] as [string, number][] };
const RICE = { title: "E2E Monthly Rice", file: "e2e-monthly-rice.xlsx", ours: "E2E Rice", rows: [["E2E Rice", 20], ["Mike Rice", 10]] as [string, number][] };
const SETUP = { title: "E2E Setup Soap", file: "e2e-setup-soap.xlsx", ours: "E2E Setup", rows: [["E2E Setup", 15], ["November Soap", 5]] as [string, number][] };
type Tv = typeof SOAP;

/** One built Dash Board for `month` (1 to 12, in 2026), with any extra brand rows. */
const tv = (c: Tv, month: number, extra: [string, number][] = []): Upload => sheetFile(c.file, [
  [`Brand Name: ${c.title}`], ["Brand Name", new Date(Date.UTC(2026, month - 1, 1))], [null, "GRP", "Spend"],
  ...[...c.rows, ...extra].map(([b, g]) => [b, g, g * 100]),
], "GRP");
const label = (month: number) => monthLabel(`2026-${String(month).padStart(2, "0")}`);
/**
 * Each test's month, all before his newest (Oct'26): 2.1's overview opens on the newest month, and other specs
 * (table-search, page-motion) open its first row expecting one of his categories.
 */
const MONTH = { setup: 3, monthly: 4, leftOut: 5, others: 6, phone: 7 };

const chips = (page: Page) => card(page, "atl").getByTestId("atl-chip");
const chip = (page: Page, name: string) => chips(page).filter({ has: page.getByText(name, { exact: true }) });
/** A chip's month in green (it went live in the last upload). */
const greenMonth = (page: Page, name: string) => chip(page, name).locator('[data-slot="badge"]');
const chipNames = (page: Page) => chips(page).locator("span[title]").allTextContents();
const LAST_UPLOAD = /^Last upload: \d+ files?, today \d{2}:\d{2}\. See Upload History for the files\.$/;
const setupChip = (dialog: Locator, name: string) => dialog.getByTestId("setup-category").filter({ hasText: name });
const categoryRow = (dialog: Locator, name: string) => dialog.getByTestId("category-row").filter({ hasText: name });
const button = (dialog: Locator, name: string) => dialog.getByRole("button", { name, exact: true });

test("1. first setup: three Dash Board files, a red category under New business Foods, Add all, Publish 3, three green chips", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(240_000);
  const files = REAL.map(his);
  const [mustard, , diaper] = files;
  // None of the three is on the list yet, so all three are set up here.
  const before = await withE2eStore(getCatalog);
  for (const f of files) expect(before.atlOf(f.title), `${f.title} is new`).toBeNull();
  await openUpload(page);
  const first = (await chips(page).count()) === 0;

  const dialog = await dropOnAtl(page, REAL.map((rel) => fileOf(rel)));
  await expect(dialog.getByRole("heading", { name: "Check 3 files" })).toBeVisible();
  // The first ATL upload of an empty store says so (the shared e2e store has phase2c's Lux Soap by now).
  await expect(dialog.getByText(first ? FIRST_LINE : "3 new TV categories. Set them up once.", { exact: true })).toBeVisible();
  await expect(dialog.getByText("3 new TV categories", { exact: true })).toBeVisible();
  await expect(dialog.getByText("1 needs a business", { exact: true })).toBeVisible();
  await expect(setupChip(dialog, mustard.title)).toContainText("needs a business"); // red
  for (const f of files.slice(1)) await expect(setupChip(dialog, f.title)).toContainText("business guessed"); // green
  await expect(button(dialog, "Check brands")).toBeDisabled();
  await expect(dialog.getByText("Opens when the two above are done.")).toBeVisible();
  await expect(atlPublish(dialog)).toBeDisabled();

  // Step 1: the categories table. The red row goes under New business "Foods".
  await button(dialog, "Check categories").click();
  await expect(dialog.getByRole("heading", { name: "TV categories" })).toBeVisible();
  await expect(dialog.getByTestId("category-row")).toHaveCount(3);
  const confirm = button(dialog, "Confirm 3 categories");
  await expect(chosen(dropdown(dialog, `Business for ${mustard.title}`))).toHaveText("Pick a business");
  await expect(confirm).toBeDisabled();
  await pickOption(page, exactly(`Business for ${mustard.title}`), exactly("New business…"));
  await dialog.getByLabel(`New business name for ${mustard.title}`, { exact: true }).fill("Foods");
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await atlSettled(dialog);
  await expect(button(dialog, "Check categories")).toBeVisible();
  await expect(setupChip(dialog, mustard.title)).toContainText("business guessed"); // green now
  await expect(atlPublish(dialog)).toBeDisabled(); // the brands are not added yet

  // Step 2: the brands view. Diaper's competitors show the first 3 and +N more, which expands.
  await button(dialog, "Check brands").click();
  const diaperRow = dialog.getByTestId("brands-row").filter({ hasText: diaper.title });
  const more = diaperRow.getByRole("button", { name: /^Show \d+ more for / });
  const hidden = Number((await more.getAttribute("aria-label"))!.match(/^Show (\d+) more for /)![1]);
  expect(hidden).toBeGreaterThan(0);
  const names = diaperRow.locator('[data-slot="badge"]').filter({ hasNotText: "Our brand: " });
  await expect(names).toHaveCount(3);
  await more.click();
  await expect(names).toHaveCount(3 + hidden);
  await dialog.getByRole("button", { name: /^Add all \d+$/ }).click();
  await expect(dialog.getByText("Added.", { exact: true })).toBeVisible();
  await atlSettled(dialog);
  await expect(dialog.getByText("Then: 3 ready, Publish 3.", { exact: true })).toBeVisible();
  await button(dialog, "Back").click();

  // Step 3: Publish 3.
  const publish = button(dialog, "Publish 3");
  await expect(publish).toBeEnabled();
  await publish.click();
  await expect(page.getByText(/^Published 3 files/)).toBeVisible({ timeout: 120_000 });
  await expect(checkDialog(page)).toHaveCount(0);

  // The card: a chip per category with its newest month in green, and the Last upload line.
  for (const f of files) await expect(greenMonth(page, f.title), f.title).toHaveText(f.month);
  await expect(card(page, "atl").getByText(LAST_UPLOAD)).toBeVisible();
  const after = await withE2eStore(getCatalog);
  const businessOf = (title: string) => after.businesses.find((b) => b.slug === after.atlOf(title)?.businessSlug)?.name;
  expect(businessOf(mustard.title)).toBe("Foods");
  for (const f of files.slice(1)) expect(businessOf(f.title)).toBe("Hygiene");
});

test("2. setup of two built categories: tick both, put them under a new business, one moved, our brands, Add all, Publish 2", async ({ page }) => {
  await openUpload(page);
  const first = (await chips(page).count()) === 0;
  const dialog = await uploadToAtl(page, [tv(SOAP, MONTH.setup), tv(RICE, MONTH.setup)]);
  await expect(dialog.getByText(first ? FIRST_LINE : "2 new TV categories. Set them up once.", { exact: true })).toBeVisible();
  await expect(dialog.getByText("2 need a business", { exact: true })).toBeVisible();

  await button(dialog, "Check categories").click();
  const confirm = button(dialog, "Confirm 2 categories");
  for (const c of [SOAP, RICE]) await expect(categoryRow(dialog, c.title).getByText("Pick an own brand", { exact: true })).toBeVisible();
  // Tick both rows: the bar puts them under one new business.
  for (const c of [SOAP, RICE]) await dialog.getByLabel(`Tick ${c.title}`, { exact: true }).check();
  const bar = dialog.getByRole("group", { name: "Ticked categories" });
  await expect(bar).toContainText("2 ticked");
  await bar.getByRole("button", { name: "New business", exact: true }).click();
  await bar.getByLabel("New business name for the ticked categories", { exact: true }).fill(BIZ);
  await bar.getByLabel("New business name for the ticked categories", { exact: true }).press("Enter");
  for (const c of [SOAP, RICE]) {
    await expect(chosen(dropdown(dialog, `Business for ${c.title}`))).toHaveText("New business…");
    await expect(dialog.getByLabel(`New business name for ${c.title}`, { exact: true })).toHaveValue(BIZ);
  }
  // Rice moves to another new business in its own row.
  await dialog.getByLabel(`New business name for ${RICE.title}`, { exact: true }).fill(OTHER_BIZ);
  await expect(confirm).toBeDisabled(); // no own brand yet
  for (const c of [SOAP, RICE]) await pickOption(page, exactly(`Add one of our brands to ${c.title}`), exactly(c.ours));
  await expect(categoryRow(dialog, SOAP.title)).toContainText("+ 2 competitors");
  await expect(categoryRow(dialog, RICE.title)).toContainText("+ 1 competitor");
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await atlSettled(dialog);

  await button(dialog, "Check brands").click();
  await expect(dialog.getByRole("heading", { name: "5 new brands" })).toBeVisible();
  await expect(dialog.getByText("2 are ours. 3 are competitors, each shown under the TV category it was found in.")).toBeVisible();
  await button(dialog, "Add all 5").click();
  await expect(dialog.getByText("Added.", { exact: true })).toBeVisible();
  await atlSettled(dialog);
  await button(dialog, "Back").click();
  await button(dialog, "Publish 2").click();
  await expect(page.getByText(/^Published 2 files/)).toBeVisible({ timeout: 60_000 });
  for (const c of [SOAP, RICE]) await expect(greenMonth(page, c.title), c.title).toHaveText(label(MONTH.setup));

  const cat = await withE2eStore(getCatalog);
  const bizOf = (title: string) => cat.businesses.find((b) => b.slug === cat.atlOf(title)?.businessSlug)?.name;
  expect(bizOf(SOAP.title)).toBe(BIZ);
  expect(bizOf(RICE.title)).toBe(OTHER_BIZ);
  expect(cat.atlOf(SOAP.title)?.ownBrands).toEqual([SOAP.ours]);
});

test("3. monthly with a new name: Needs you, 1 new brand to check, Sort it, Same as Kilo Soap, Done, Publish 1 ready", async ({ page }) => {
  const dialog = await uploadToAtl(page, [tv(SOAP, MONTH.monthly, [["Kilo Soap BD", 7]])]);
  await expect(dialog.getByRole("heading", { name: "Check 1 file" })).toBeVisible();
  const line = atlLine(dialog, SOAP.title);
  await expect(line).toHaveAttribute("data-status", "needs");
  await expect(line.getByText("Needs you", { exact: true })).toBeVisible();
  await expect(line.getByText("1 new brand to check", { exact: true })).toBeVisible();
  await expect(line).toContainText(`· ${label(MONTH.monthly)}`);
  await expect(dialog.getByText("1 needs you", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Ready files can go live now. The rest keep last month's data until sorted.")).toBeVisible();
  await expect(button(dialog, "Sort the 1 left")).toBeVisible();
  await expect(button(dialog, "Publish 0 ready")).toBeDisabled();

  await line.getByRole("button", { name: `Sort it, ${SOAP.title}` }).click();
  await expect(dialog.getByRole("heading", { name: "1 new brand in 1 file" })).toBeVisible();
  const row = dialog.getByTestId("atl-name-row");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Kilo Soap BD");
  await expect(row).toContainText(`Found in ${SOAP.title}`);
  await expect(row.getByRole("radio", { name: "New competitor" })).toBeChecked();
  await row.getByRole("radio", { name: "Same as" }).check();
  const done = button(dialog, "Done, 1 file ready");
  await expect(done).toBeDisabled(); // until a brand is picked
  const offered = (await listOptions(page, exactly("Kilo Soap BD is the same as"))).map(([, l]) => l);
  expect(offered.sort()).toEqual(["E2E Monthly", "Kilo Soap", "Lima Soap"]); // the category's competitors and our brand
  await pickOption(page, exactly("Kilo Soap BD is the same as"), exactly("Kilo Soap"));
  await expect(done).toBeEnabled();
  await done.click();
  await atlSettled(dialog);

  // Read again with the answer: the row is ready.
  await expect(line).toHaveAttribute("data-status", "ready");
  await expect(dialog.getByText("1 ready", { exact: true })).toBeVisible();
  await button(dialog, "Publish 1 ready").click();
  await expect(page.getByText(new RegExp(`^Published 1 file: ATL, ${SOAP.title}`))).toBeVisible({ timeout: 60_000 });
  await expect(checkDialog(page)).toHaveCount(0);
  await expect(greenMonth(page, SOAP.title)).toHaveText(label(MONTH.monthly));

  // Kilo Soap BD is another spelling of Kilo Soap, not a new competitor.
  const cat = await withE2eStore(getCatalog);
  const slug = cat.atlOf(SOAP.title)!.slug;
  const mine = cat.competitors.filter((c) => c.atlSlug === slug);
  expect(mine.find((c) => c.name === "Kilo Soap")?.names.map(normName)).toContain(normName("Kilo Soap BD"));
  expect(mine.map((c) => c.name)).not.toContain("Kilo Soap BD");
});

const BAD_FILE = "not-a-dash-board.xlsx";

test("4. a wrong file left out: red with its reason, Publish 1 ready sends the ready file only, Left out:, old month kept", async ({ page }) => {
  const dialog = await uploadToAtl(page, [tv(RICE, MONTH.leftOut), sheetFile(BAD_FILE, [["a"]]), tv(SOAP, MONTH.leftOut, [["Lima Soap XL", 3]])]);
  await expect(dialog.getByRole("heading", { name: "Check 3 files" })).toBeVisible();
  for (const pill of ["1 ready", "1 needs you", "1 can't publish"]) await expect(dialog.getByText(pill, { exact: true })).toBeVisible();
  const bad = atlLine(dialog, BAD_FILE);
  await expect(bad).toHaveAttribute("data-status", "blocked");
  await expect(bad.getByText("Can't publish", { exact: true })).toBeVisible();
  await expect(bad.getByText(notThisFileMessage(UPLOAD_CARDS.find((c) => c.key === "atl")!), { exact: true })).toBeVisible();
  await expect(bad.getByRole("button", { name: `Remove ${BAD_FILE}` })).toBeVisible();
  await expect(atlLine(dialog, RICE.title)).toHaveAttribute("data-status", "ready");
  await expect(atlLine(dialog, SOAP.title)).toHaveAttribute("data-status", "needs");

  await button(dialog, "Publish 1 ready").click();
  await expect(page.getByText(new RegExp(`^Published 1 file: ATL, ${RICE.title}`))).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(`Left out: ${BAD_FILE}, ${SOAP.title}.`, { exact: true })).toBeVisible();
  await expect(checkDialog(page)).toHaveCount(0);
  await expect(greenMonth(page, RICE.title)).toHaveText(label(MONTH.leftOut));
  // Soap was left out: its chip keeps the month test 3 published, and its new name was never added.
  await expect(chip(page, SOAP.title)).toContainText(label(MONTH.monthly));
  await expect(chip(page, SOAP.title)).not.toContainText(label(MONTH.leftOut));
  const cat = await withE2eStore(getCatalog);
  const slug = cat.atlOf(SOAP.title)!.slug;
  expect(cat.competitors.filter((c) => c.atlSlug === slug).flatMap((c) => c.names.map(normName))).not.toContain(normName("Lima Soap XL"));
});

test("5. setup with Other files: a new category and a known one's new name; Sort it from Other files, Done returns to the steps", async ({ page }) => {
  const dialog = await uploadToAtl(page, [tv(SETUP, MONTH.others), tv(SOAP, MONTH.others, [["Lima Soap XL", 3]])]);
  await expect(dialog).toHaveAttribute("data-view", "setup");
  await expect(dialog.getByText("1 new TV category. Set it up once.", { exact: true })).toBeVisible();
  const others = dialog.getByRole("region", { name: "Other files" });
  const soap = atlLine(others, SOAP.title);
  await expect(soap).toHaveAttribute("data-status", "needs");
  await expect(soap.getByText("1 new brand to check", { exact: true })).toBeVisible();

  await soap.getByRole("button", { name: `Sort it, ${SOAP.title}` }).click();
  await expect(dialog).toHaveAttribute("data-view", "names");
  await expect(dialog.getByRole("heading", { name: "1 new brand in 1 file" })).toBeVisible();
  await expect(dialog.getByTestId("atl-name-row")).toContainText("Lima Soap XL");
  await button(dialog, "Done, 1 file ready").click(); // New competitor, the default
  await atlSettled(dialog);
  await expect(dialog).toHaveAttribute("data-view", "setup");
  await expect(others).toHaveCount(0); // Soap is ready now
  await expect(button(dialog, "Publish 1")).toBeDisabled(); // the new category is not set up yet

  await button(dialog, "Check categories").click();
  await pickOption(page, exactly(`Business for ${SETUP.title}`), exactly(BIZ)); // on the list since test 2
  await pickOption(page, exactly(`Add one of our brands to ${SETUP.title}`), exactly(SETUP.ours));
  await button(dialog, "Confirm 1 category").click();
  await atlSettled(dialog);
  await button(dialog, "Check brands").click();
  await button(dialog, "Add all 2").click();
  await expect(dialog.getByText("Added.", { exact: true })).toBeVisible();
  await atlSettled(dialog);
  await button(dialog, "Back").click();
  await button(dialog, "Publish 2").click();
  await expect(page.getByText(/^Published 2 files/)).toBeVisible({ timeout: 60_000 });
  for (const c of [SETUP, SOAP]) await expect(greenMonth(page, c.title), c.title).toHaveText(label(MONTH.others));
  const cat = await withE2eStore(getCatalog);
  const slug = cat.atlOf(SOAP.title)!.slug;
  expect(cat.competitors.filter((c) => c.atlSlug === slug).map((c) => c.name)).toContain("Lima Soap XL");
});

test.describe("6. phone width (375 px)", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  const noSideScroll = async (page: Page) => {
    await page.waitForLoadState("networkidle");
    return page.evaluate(() => document.documentElement.scrollWidth);
  };
  /** The box ends inside the screen and does not scroll sideways itself. */
  const fits = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().right <= 375 && el.scrollWidth <= el.clientWidth + 1);

  test("the list and the categories table fit without sideways scroll", async ({ page }) => {
    const long = "not-a-dash-board-with-a-rather-long-file-name-for-a-small-phone-screen.xlsx";
    let dialog = await uploadToAtl(page, [tv(RICE, MONTH.phone), sheetFile(long, [["a"]])]);
    await expect(atlLine(dialog, long)).toHaveAttribute("data-status", "blocked");
    expect(await noSideScroll(page)).toBeLessThanOrEqual(375);
    expect(await fits(dialog)).toBe(true);
    for (const l of await dialog.getByTestId("atl-line").all()) expect(await fits(l)).toBe(true);
    const publish = (await atlPublish(dialog).boundingBox())!;
    expect(publish.x + publish.width).toBeLessThanOrEqual(375);
    await button(dialog, "Close").click();
    await expect(checkDialog(page)).toHaveCount(0);

    const phone = { ...SETUP, title: "E2E Phone Category With A Rather Long Name For A Small Screen", file: "e2e-phone.xlsx" };
    dialog = await uploadToAtl(page, [tv(phone, MONTH.phone)]);
    await button(dialog, "Check categories").click();
    const row = categoryRow(dialog, phone.title);
    await expect(row).toBeVisible();
    expect(await noSideScroll(page)).toBeLessThanOrEqual(375);
    expect(await fits(dialog)).toBe(true);
    expect(await fits(row)).toBe(true);
    const select = (await dropdown(dialog, `Business for ${phone.title}`).boundingBox())!;
    expect(select.x + select.width).toBeLessThanOrEqual(375);
    const confirm = (await button(dialog, "Confirm 1 category").boundingBox())!;
    expect(confirm.x + confirm.width).toBeLessThanOrEqual(375);
    await button(dialog, "Close").click();
    await expect(checkDialog(page)).toHaveCount(0);
  });
});

const PERSON = { id: "E2E-ATL1", name: "E2E ATL Editor", first: "first-Pass-e2e-atl-2041", own: "own-Pass-e2e-atl-2041-x" };

test("7. a person limited to one business sees only that business's ATL chips", async ({ page, browser, baseURL }) => {
  // The admin, the positive control: every category, Rice (another business) among them.
  await openUpload(page);
  expect(await chipNames(page)).toEqual(expect.arrayContaining([SOAP.title, SETUP.title, RICE.title]));

  const slug = (await withE2eStore(getCatalog)).businesses.find((b) => b.name === BIZ)!.slug;
  await withE2eStore(async (store) => {
    await createStaff(store, { id: PERSON.id, name: PERSON.name, role: "editor", sections: ["spend"], businesses: [slug], password: PERSON.first }, E2E_ADMIN.user);
    await changeOwnPassword(store, PERSON.id, PERSON.first, PERSON.own);
  });
  const { token, expiresAt } = await withE2eStore((store) => createSession(store, new Date(), PERSON.id));
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  await context.addCookies([{ name: SESSION_COOKIE, value: token, url: baseURL!, httpOnly: true, secure: true, sameSite: "Lax", expires: Math.floor(expiresAt.getTime() / 1000) }]);
  try {
    const mine = await context.newPage();
    await openUpload(mine);
    await expect(card(mine, "atl").locator("input[type=file]")).toHaveCount(1); // an Editor: the drop area is there
    await expect(chip(mine, SOAP.title)).toHaveCount(1);
    expect((await chipNames(mine)).sort()).toEqual([SOAP.title, SETUP.title].sort());
    await expect(chip(mine, RICE.title)).toHaveCount(0);
  } finally {
    await context.close();
    await withE2eStore((store) => setStaffActive(store, PERSON.id, false));
  }
});
