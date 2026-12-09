import { expect, type Locator, type Page } from "@playwright/test";
import { clientFile, makeXlsx } from "../src/lib/ingest/test-workbooks";

// Shared steps for the Data Entry upload specs (phase2a, phase2b, phase2c): one card per file, then the
// Check before publishing dialog.

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export type Upload = { name: string; mimeType: string; buffer: Buffer };

/** A client file from Asset/xlsx, optionally under another name. */
export const fileOf = (rel: string, name = rel.split("/").pop()!): Upload => ({ name, mimeType: XLSX_TYPE, buffer: clientFile(rel) });
/** A one-sheet workbook built in memory. */
export const sheetFile = (name: string, rows: unknown[][], sheetName = "S"): Upload => ({ name, mimeType: XLSX_TYPE, buffer: makeXlsx([{ name: sheetName, rows }]) });

/** Text for use inside a RegExp, matched literally. */
export const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Opens Upload Data and waits for its cards. */
export const openUpload = async (page: Page) => {
  await page.goto("/data-entry");
  await expect(page.getByTestId("upload-card").first()).toBeVisible();
};
/**
 * One Upload Data card by its id: "atl", "digital" (the card for a business with no Digital data yet),
 * "digital:<business slug>", "fy", "channel", "billing", "calendar" or "billboard".
 */
export const card = (page: Page, id: string) => page.locator(`[data-testid="upload-card"][data-card-id="${id}"]`);
/** The Check before publishing dialog. */
export const checkDialog = (page: Page) => page.getByRole("dialog");
/**
 * Gives the files to a card (`give`) until the dialog opens: a choice made before the page has hydrated is lost.
 * Returns the dialog once every file has been read (a large real file takes a while).
 */
const untilChecked = async (page: Page, files: Upload[], give: () => Promise<void>) => {
  const dialog = checkDialog(page);
  await expect(async () => {
    await give();
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(dialog.getByTestId("preview-row")).toHaveCount(files.length, { timeout: 30_000 });
  return dialog;
};
/** Opens Upload Data, chooses the files on one card, and returns the dialog once every file has been read. */
export const uploadToCard = async (page: Page, id: string, files: Upload[]) => {
  await openUpload(page);
  return untilChecked(page, files, () => card(page, id).locator("input[type=file]").setInputFiles(files));
};
/** Opens Upload Data, drops the files on one card, and returns the dialog once every file has been read. */
export const dropOnCard = async (page: Page, id: string, files: Upload[]) => {
  await openUpload(page);
  const dataTransfer = await page.evaluateHandle((list) => {
    const dt = new DataTransfer();
    for (const f of list) {
      const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
      dt.items.add(new File([bytes], f.name, { type: f.mimeType }));
    }
    return dt;
  }, files.map((f) => ({ name: f.name, mimeType: f.mimeType, base64: f.buffer.toString("base64") })));
  return untilChecked(page, files, () => card(page, id).dispatchEvent("drop", { dataTransfer }));
};
export const publishBtn = (page: Page) => checkDialog(page).getByRole("button", { name: "Publish", exact: true });
export const historyRows = async (page: Page) => {
  await page.goto("/data-entry?tab=history");
  return page.getByTestId("history-table").locator("tbody tr");
};

/** A file block's Ready chip. */
export const ready = (row: Locator) => row.getByText("Ready", { exact: true });
/** Waits until no preview request is running, so the block controls are enabled again. */
export const settled = (page: Page) => expect(page.locator("ul[aria-busy=true]")).toHaveCount(0);

/** A string as an exact-match RegExp, for names that other names contain ("Business for a.xlsx" in "Business for aa.xlsx"). */
export const exactly = (s: string) => new RegExp(`^${escapeRegExp(s)}$`);
/** The design-system dropdown (FormSelect) whose accessible name is exactly `name`. */
export const dropdown = (scope: Page | Locator, name: string) => scope.getByRole("combobox", { name: exactly(name) });
/** The text a dropdown shows (its trigger also holds the arrow glyph). */
export const chosen = (dd: Locator) => dd.locator('[data-slot="select-value"]');

/**
 * Picks `name` in a Business select when it is on the list, else "New business…" with the name typed in its box
 * and Enter (which sends it on a Digital file, and does nothing in the New category block).
 */
export const pickBusiness = async (page: Page, selectLabel: string, boxLabel: string, name: string) => {
  const onList = (await listOptions(page, exactly(selectLabel))).some(([, label]) => label === name);
  if (onList) {
    await pickOption(page, exactly(selectLabel), exactly(name));
    return;
  }
  await pickOption(page, exactly(selectLabel), exactly("New business…"));
  const box = page.getByLabel(boxLabel, { exact: true });
  await box.fill(name);
  await box.press("Enter");
};

/**
 * An ATL file's category decision, until the file is Ready. A new category keeps the suggested business and our
 * brands; where no business is suggested (his "Others" files), `business` is picked or added. A category already on
 * the list asks nothing.
 */
export const addAtlCategory = async (page: Page, row: Locator, business: string) => {
  const ask = row.getByText(/^New category found: /);
  await expect(ready(row).or(ask).first()).toBeVisible({ timeout: 30_000 });
  if (await ask.isVisible()) {
    await settled(page);
    const title = (await ask.textContent())!.replace(/^New category found: /, "");
    const select = `Business for category ${title}`;
    if ((await chosen(dropdown(page, select)).textContent())?.trim() === "Pick the business…") await pickBusiness(page, select, `New business name for ${title}`, business);
    await row.getByRole("button", { name: "Add category" }).click();
  }
  await expect(ready(row)).toBeVisible({ timeout: 30_000 });
  await settled(page);
};

/** Chooses a business in the shared Business filter (buttons when there are few, else the searchable dropdown). */
export const chooseBusiness = async (page: Page, name: string) => {
  const buttons = page.getByRole("group", { name: "Business" });
  if (await buttons.count()) return buttons.getByRole("button", { name, exact: true }).click();
  // A click before the page has hydrated opens nothing: click again until the menu's search box shows.
  const search = page.getByLabel("Search businesses");
  await expect(async () => {
    if (!(await search.isVisible())) await page.getByRole("button", { name: /^Business: / }).click();
    await expect(search).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await search.fill(name);
  await page.getByRole("menuitemradio", { name, exact: true }).click();
};

/** Decides every new business in a file as new (Add all as new, or the one name's select), until it is Ready. */
export const addBusinessesAsNew = async (page: Page, row: Locator) => {
  await expect(ready(row).or(row.getByText("New business", { exact: true })).first()).toBeVisible();
  await settled(page);
  const all = row.getByRole("button", { name: "Add all as new" });
  if (await all.isVisible()) await all.click();
  else {
    for (const select of await row.getByRole("combobox", { name: /^Decision for / }).all()) {
      if ((await chosen(select).textContent())?.trim() === "Decide…") {
        await select.click();
        await page.getByRole("option", { name: "Add as new", exact: true }).click();
        await expect(page.getByRole("listbox")).toHaveCount(0);
      }
    }
  }
  await expect(ready(row)).toBeVisible();
  await settled(page);
};

/**
 * A StatCard value (UnitValue, "1,814.46 BDT Mn" or "58%"): it is drawn inside the card's padding, and with `oneLine` the figure
 * and its unit sit on one line. `figure` first puts another figure in its place, as the page would draw it.
 */
export const cardValueFits = async (cardBox: Locator, what: string, opts: { oneLine: boolean; figure?: string }) => {
  const r = await cardBox.evaluate((el, f) => {
    const value = el.querySelector(":scope > div > p > span")!;
    if (f) value.firstChild!.textContent = `${f} `;
    const s = getComputedStyle(el);
    const c = el.getBoundingClientRect();
    const v = value.getBoundingClientRect();
    return {
      text: value.textContent ?? "", lines: value.getClientRects().length, left: v.left, right: v.right, width: v.width,
      inLeft: c.left + parseFloat(s.paddingLeft), inRight: c.right - parseFloat(s.paddingRight),
    };
  }, opts.figure);
  expect(r.text, `${what}: a figure`).toMatch(/^[\d,.]+/);
  expect(r.width, `${what}: the value is drawn`).toBeGreaterThan(0);
  expect(r.left, `${what}: the value inside the card's padding`).toBeGreaterThanOrEqual(r.inLeft - 0.5);
  expect(r.right, `${what}: the value inside the card's padding`).toBeLessThanOrEqual(r.inRight + 0.5);
  if (opts.oneLine) expect(r.lines, `${what}: figure and unit on one line`).toBe(1);
};

/** Picks `option` in the design-system dropdown named `name` (FormSelect), and waits for its list to close. */
export const pickOption = async (page: Page, name: string | RegExp, option: string | RegExp) => {
  await page.getByRole("combobox", { name }).click();
  await page.getByRole("option", { name: option }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
};

/** Value and label of every option of the dropdown named `name` (opens its list, reads it, closes it). */
export const listOptions = async (page: Page, name: string | RegExp) => {
  await page.getByRole("combobox", { name }).click();
  await expect(page.getByRole("option").first()).toBeVisible();
  const opts = await page.getByRole("option").evaluateAll((os) => os.map((o) => [o.getAttribute("data-option-value") ?? "", o.textContent!.trim()]));
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  return opts as [string, string][];
};

/** Picks the option whose submitted value is `value` in the dropdown named `name` (when the label is not at hand). */
export const pickValue = async (page: Page, name: string | RegExp, value: string) => {
  await page.getByRole("combobox", { name }).click();
  await page.locator(`[role="option"][data-option-value=${JSON.stringify(value)}]`).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
};
