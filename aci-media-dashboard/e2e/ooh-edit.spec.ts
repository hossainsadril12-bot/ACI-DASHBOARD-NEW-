import path from "node:path";
import { test, expect, type BrowserContext, type Locator, type Page, type Route } from "@playwright/test";
import { clientFile, hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { openWorkbook } from "../src/lib/ingest/workbook";
import { readOohSites, type OohSiteRow } from "../src/lib/ingest/readers/ooh-sites";
import { sitesVersion } from "../src/lib/ooh/edits";
import type { OohSite } from "../src/lib/ooh/site";
import { getCatalog } from "../src/store/catalog";
import { openStore, STORE_FILE, toFileUrl } from "../src/store/client";
import { getActiveData, listHistory, publishVersion, restoreVersion } from "../src/store/datasets";
import { XLSX_TYPE } from "./helpers";
import { OOH_MASTER, seedOohSites } from "./ooh-seed";
import { isE2eTempStore } from "./temp-store";

// 2.3 OOH admin editing (Phase 4 slice B), end to end: the viewer's refusals, his master sheet through the dialog, Add,
// Set on map, a photo, Edit, Paste, Delete, Restore from Upload History, a stale save, a phone and dark mode. Every
// expected figure comes from his sheet, the e2e store or a hand calculation here, never from the page's own code.
// The spec leaves the sites as it found them: afterAll makes the version that was active before it started active again.
test.describe.configure({ mode: "serial", timeout: 180_000 });
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const PAGE = "/ooh";
const SITE = "E2E Test Site";
const PASTED = "E2E Paste Site";
const STALE_ONE = "E2E Stale One";
const STALE_TWO = "E2E Stale Two";
// The exact texts, written out here.
const STALE = "This data changed after you opened it. Reload to see the latest, then make your change again.";
const OUTSIDE = "That point is outside Bangladesh. Click inside the map.";
const NOT_ADMIN = "Only the admin can change data. Please sign in.";
const PASTE_OUTSIDE = "Latitude/longitude outside Bangladesh.";
const POST_ROUTES = ["/api/ooh/master/preview", "/api/ooh/master/publish", "/api/ooh/photos"] as const;

type Store = Awaited<ReturnType<typeof openStore>>;
/** Opens the e2e temp store only (never a real data folder), runs `fn`, and closes it. */
async function withE2eStore<T>(fn: (store: Store) => Promise<T>): Promise<T> {
  const dir = process.env.E2E_DATA_DIR;
  if (!isE2eTempStore(dir)) throw new Error("This spec reads only the e2e temp store.");
  const store = await openStore(toFileUrl(path.join(dir, STORE_FILE)));
  try {
    return await fn(store);
  } finally {
    store.$client.close();
  }
}
const activeSites = () => withE2eStore((store) => getActiveData<OohSite[]>(store, "ooh-sites"));

// --- By hand ------------------------------------------------------------------------------------------------------
const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
/** A brand text in parts: split on "/" and line breaks, spaces squeezed. */
const parts = (brand: string) => brand.split(/[/\r\n]+/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** The spec's merge rule by hand: a row takes the site with its SL, else the one with its location; the rest are new,
 *  and sites not in the sheet are kept. Returns the counts and every brand text after the merge. */
function mergeByHand(existing: OohSite[], rows: OohSiteRow[]) {
  const taken = new Set<number>();
  const match = new Map<number, number>();
  rows.forEach((r, i) => {
    if (typeof r.sl !== "number" || !r.sl) return;
    const j = existing.findIndex((e, k) => !taken.has(k) && e.sl === r.sl);
    if (j >= 0) { match.set(i, j); taken.add(j); }
  });
  rows.forEach((r, i) => {
    if (match.has(i)) return;
    const j = existing.findIndex((e, k) => !taken.has(k) && norm(e.location) === norm(String(r.location ?? "")));
    if (j >= 0) { match.set(i, j); taken.add(j); }
  });
  const brands = [...existing.map((e, k) => (taken.has(k) ? null : e.brand)).filter((b): b is string => b !== null), ...rows.map((r) => String(r.brand ?? ""))];
  return { updated: taken.size, added: rows.length - taken.size, kept: existing.length - taken.size, brands };
}

// --- Page helpers -------------------------------------------------------------------------------------------------
const themeToggle = (page: Page, name: "Dark mode" | "Light mode") => page.getByTestId("topbar-actions").getByRole("button", { name, exact: true });
/** The streamed body is in, and at desktop width the page has hydrated (a click before that is lost). */
const ready = async (page: Page) => {
  await expect(page.getByTestId("ooh-sites-table")).toBeVisible();
  await expect(page.getByRole("status", { name: /^Loading/ })).toHaveCount(0);
  if ((page.viewportSize()?.width ?? 0) >= 768) await expect(themeToggle(page, "Dark mode").or(themeToggle(page, "Light mode"))).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
};
const open = async (page: Page) => {
  await page.goto(PAGE);
  await ready(page);
};
const toolbar = (page: Page) => page.getByTestId("ooh-admin-toolbar");
const kpiSites = async (page: Page) => Number(await page.getByTestId("ooh-kpi-sites").locator(":scope > div > p > span").first().textContent());
const sitesRows = (page: Page) => page.getByTestId("ooh-sites-table").locator("tbody tr");
/** A site's row, by its Location button's text (not by role: behind an open modal dialog the table is hidden from the
 *  accessibility tree, and case 10 reads it there). */
const rowOf = (page: Page, location: string) => sitesRows(page).filter({ has: page.locator("button", { hasText: new RegExp(`^${esc(location)}$`) }) });
const mapSvg = (page: Page) => page.getByRole("group", { name: "Map of Bangladesh by division" });
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pinOf = (page: Page, location: string) => page.getByTestId("ooh-map").getByRole("button", { name: new RegExp(`^${esc(location)}, `) });
const dhaka = (page: Page) => mapSvg(page).getByRole("button", { name: /^Dhaka division, / });
const dhakaSites = async (page: Page) => Number(/, (\d+) sites?$/.exec((await dhaka(page).getAttribute("aria-label"))!)![1]);
const banner = (page: Page) => page.getByTestId("ooh-pick-banner");
const toast = (page: Page, text: string) => page.locator("[data-sonner-toast]").filter({ hasText: text });

/** Clicks `button` until `dialog` shows: a click before the page has hydrated is lost. */
async function openDialog(page: Page, button: Locator, dialog: Locator = page.getByRole("dialog")) {
  await expect(async () => {
    await button.click({ timeout: 2_000 });
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  return dialog;
}
/** The page has stopped scrolling (pick mode scrolls the map card into view). */
async function scrolled(page: Page) {
  let last = -1;
  await expect.poll(async () => {
    const y = await page.evaluate(() => window.scrollY);
    const still = y === last;
    last = y;
    return still;
  }, { intervals: [150] }).toBe(true);
}
/** A point well inside the Dhaka shape: it and four points 8 px around it all hit the Dhaka path itself. */
const dhakaPoint = (page: Page) => dhaka(page).evaluate((node) => {
  const r = node.getBoundingClientRect();
  const svg = node.closest("svg")!.getBoundingClientRect();
  const hits = (x: number, y: number) => x > svg.left && x < svg.right && y > svg.top && y < svg.bottom && y > 0 && y < innerHeight && document.elementFromPoint(x, y) === node;
  for (let i = 3; i < 27; i++) for (let j = 3; j < 27; j++) {
    const x = r.left + (r.width * i) / 30, y = r.top + (r.height * j) / 30;
    if ([[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]].every(([dx, dy]) => hits(x + dx, y + dy))) return { x, y };
  }
  return null;
});
/** A loaded image (not a broken one). */
const loaded = (img: Locator) => expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);

/**
 * The dialog's panel luminance, and the WCAG contrast of every piece of text in it: each element (any tag) with a text
 * node of its own, shown on screen (not the 1 px sr-only copies), against what is painted behind it (backgrounds
 * composited up to the page). Text under an effective opacity below 1 (a disabled control, which WCAG exempts) is left out.
 */
const readability = (root: Locator) => root.evaluate((rootEl) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const rgba = (css: string): number[] => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "#000";
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const over = (top: number[], under: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const lum = (c: number[]) => {
    const [r, g, b] = c.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const behind = (node: Element) => {
    const layers: number[][] = [];
    for (let el: Element | null = node; el; el = el.parentElement) layers.push(rgba(getComputedStyle(el).backgroundColor));
    return layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255, 1]);
  };
  const opacity = (node: Element) => {
    let o = 1;
    for (let el: Element | null = node; el; el = el.parentElement) o *= Number(getComputedStyle(el).opacity);
    return o;
  };
  const ownText = (el: Element) => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && /\S/.test(n.textContent ?? ""));
  const onScreen = (el: Element) => {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && cs.visibility === "visible" && cs.display !== "none";
  };
  const texts = [rootEl, ...rootEl.querySelectorAll("*")].filter((el) => ownText(el) && onScreen(el) && opacity(el) >= 0.999).map((node) => {
    const bg = behind(node);
    const fg = over(rgba(getComputedStyle(node).color), bg);
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    return { tag: node.tagName.toLowerCase(), text: (node.textContent ?? "").trim().slice(0, 40), ratio: (a + 0.05) / (b + 0.05) };
  });
  return { panelLum: lum(behind(rootEl)), texts };
});

let admin: BrowserContext;
let viewer: BrowserContext;
let page: Page;
let baseline: number | null = null;
let jpeg: Buffer;
let photoId: string;
let beforeDelete: number;

test.beforeAll(async ({ browser }, testInfo) => {
  test.skip(!hasClientFiles, "client files not present");
  // Seed his 40 sites when the store has none ("ooh-edit" sorts before "ooh-page", so on a normal run this spec seeds
  // them, and ooh-page.spec.ts finds them, restored by afterAll, and seeds none).
  if (!(await activeSites())) await seedOohSites();
  baseline = (await activeSites())!.versionId;
  const { baseURL, storageState } = testInfo.project.use;
  admin = await browser.newContext({ baseURL, storageState, viewport: { width: 1280, height: 900 } });
  viewer = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 900 } });
  page = await admin.newPage();
  // A small real JPEG, drawn on a canvas.
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 200;
    const g = c.getContext("2d")!;
    g.fillStyle = "#1e2a5a";
    g.fillRect(0, 0, 320, 200);
    g.fillStyle = "#f59e0b";
    g.fillRect(40, 40, 240, 120);
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  });
  jpeg = Buffer.from(b64, "base64");
  expect([...jpeg.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
});

test.afterAll(async () => {
  try {
    if (baseline !== null) {
      await withE2eStore((store) => restoreVersion(store, baseline!));
      expect((await activeSites())?.versionId).toBe(baseline);
    }
  } finally {
    await admin?.close();
    await viewer?.close();
  }
});

test("1. a viewer sees no editing control, and every OOH POST route refuses the viewer with 403", async () => {
  const vp = await viewer.newPage();
  await open(vp);
  await expect(toolbar(vp)).toHaveCount(0);
  for (const name of ["Upload master sheet", "Paste from Excel", "Add billboard"]) await expect(vp.getByRole("button", { name, exact: true }), name).toHaveCount(0);
  await expect(vp.getByText("+ Photo", { exact: true })).toHaveCount(0);
  await expect(vp.getByRole("button", { name: /^(Edit|Set on map|Move pin)\b/ })).toHaveCount(0);
  await expect(vp.getByText(/^(Edit|Set on map|Move pin)$/)).toHaveCount(0);
  await vp.close();

  // Positive control: the admin's page has them all.
  await open(page);
  await expect(toolbar(page)).toBeVisible();
  for (const name of ["Upload master sheet", "Paste from Excel", "Add billboard"]) await expect(toolbar(page).getByRole("button", { name, exact: true }), name).toBeVisible();
  await expect(page.getByText("+ Photo", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Edit / }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Move pin: / }).first()).toBeVisible();

  // A viewer's real payloads, each refused before its body is read.
  const master = { name: OOH_MASTER, mimeType: XLSX_TYPE, buffer: clientFile(OOH_MASTER) };
  const bodies: Record<(typeof POST_ROUTES)[number], Record<string, string | { name: string; mimeType: string; buffer: Buffer }>> = {
    "/api/ooh/master/preview": { files: master },
    "/api/ooh/master/publish": { files: master, decisions: JSON.stringify({ baseVersionId: baseline, newBrands: [] }) },
    "/api/ooh/photos": { siteId: "0".repeat(32), baseVersionId: String(baseline), photo: { name: "p.jpg", mimeType: "image/jpeg", buffer: jpeg } },
  };
  for (const url of POST_ROUTES) {
    const res = await viewer.request.post(url, { multipart: bodies[url] });
    expect(res.status(), url).toBe(403);
    expect(await res.json(), url).toEqual({ error: NOT_ADMIN });
    // Positive control: the admin passes the gate, and an empty form is refused for what it is (400), not as a viewer.
    const own = await admin.request.post(url, { multipart: { note: "nothing" } });
    expect(own.status(), `${url} as the admin`).toBe(400);
  }
  expect((await activeSites())?.versionId, "nothing was published").toBe(baseline);
});

test("2. the admin uploads his master sheet through the dialog: the preview's counts and unknown brands, then publish", async () => {
  const rows = readOohSites(openWorkbook(new Uint8Array(clientFile(OOH_MASTER)))).data;
  const before = (await activeSites())!;
  const m = mergeByHand(before.data, rows);
  const catalog = await withE2eStore((store) => getCatalog(store));
  const unknown = [...new Map(m.brands.flatMap(parts).filter((p) => !catalog.brandOf(p)).map((p) => [norm(p), p])).keys()].sort();

  await open(page);
  const dialog = await openDialog(page, toolbar(page).getByRole("button", { name: "Upload master sheet", exact: true }));
  await expect(dialog.getByRole("heading", { name: "Upload master sheet" })).toBeVisible();
  await dialog.getByLabel("Choose the master sheet").setInputFiles({ name: OOH_MASTER, mimeType: XLSX_TYPE, buffer: clientFile(OOH_MASTER) });
  const preview = dialog.getByTestId("ooh-master-preview");
  await expect(preview).toBeVisible({ timeout: 30_000 });

  const kept = m.kept ? ` ${m.kept} ${plural(m.kept, "site", "sites")} already in the dashboard ${plural(m.kept, "is", "are")} not in this sheet and will be kept.` : "";
  const summary = `${rows.length} billboard ${plural(rows.length, "row", "rows")} read. ${m.updated} ${plural(m.updated, "updates an existing site", "update existing sites")}, ${m.added} ${plural(m.added, "is new", "are new")}.${kept}`;
  await expect(preview.locator("p").nth(1)).toHaveText(summary);
  // The baseline is the seed (his 40, ids e2e-site-N): no other spec publishes OOH sites before this one. Anything else
  // is a store this spec did not expect, and fails here by name.
  const seeded = before.versionId === baseline && before.data.length === 40 && before.data.every((s, i) => s.id === `e2e-site-${i + 1}`);
  expect(seeded, `the baseline is the seeded 40 (found version ${before.versionId} with ${before.data.length} sites, ids ${before.data.slice(0, 3).map((s) => s.id).join(", ")}…)`).toBe(true);
  await expect(preview.locator("p").nth(1)).toHaveText("40 billboard rows read. 40 update existing sites, 0 are new.");
  // "Not on your list": the test's own list, from his rows and the e2e catalog.
  const names = preview.getByRole("region", { name: "Brands not on your list" }).locator("li > span:first-child");
  if (unknown.length) {
    await expect(preview.getByRole("heading", { name: "Not on your list" })).toBeVisible();
    expect((await names.allTextContents()).map(norm).sort()).toEqual(unknown);
  } else {
    await expect(names).toHaveCount(0);
  }

  const kpiBefore = await kpiSites(page);
  await dialog.getByRole("button", { name: `Update ${rows.length} sites`, exact: true }).click();
  await expect(toast(page, `${rows.length} billboard sites updated from the master sheet.`)).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect.poll(() => kpiSites(page)).toBe(kpiBefore + m.added);

  const after = (await activeSites())!;
  expect(after.versionId).toBeGreaterThan(before.versionId);
  // Upload History: a new OOH sites row on top, in use, with his file to download.
  await page.goto("/data-entry?tab=history");
  const top = page.getByTestId("history-table").locator("tbody tr").first();
  await expect(top.locator("td").nth(1)).toHaveText("OOH master sheet");
  await expect(top.locator("td").nth(2)).toHaveText(`OOH sites, ${after.data.length} sites`);
  await expect(top.locator("td").nth(3)).toHaveText(OOH_MASTER);
  await expect(top.getByText("In use", { exact: true })).toBeVisible();
  const href = await top.getByRole("link", { name: "Download", exact: true }).getAttribute("href");
  const file = await admin.request.get(href!);
  expect(file.status()).toBe(200);
  expect(Buffer.compare(await file.body(), clientFile(OOH_MASTER))).toBe(0);
});

test("2b. a stale master sheet publish: Reload clears the old preview, so the admin previews again", async () => {
  await open(page);
  const dialog = await openDialog(page, toolbar(page).getByRole("button", { name: "Upload master sheet", exact: true }));
  await dialog.getByLabel("Choose the master sheet").setInputFiles({ name: OOH_MASTER, mimeType: XLSX_TYPE, buffer: clientFile(OOH_MASTER) });
  await expect(dialog.getByTestId("ooh-master-preview")).toBeVisible({ timeout: 30_000 });
  // Someone else's change after the preview: a new version of the same sites, straight into the e2e store.
  const current = (await activeSites())!;
  const elsewhere = await withE2eStore((store) => publishVersion(store, { ...sitesVersion(current.data, "E2E change elsewhere"), source: "manual" }));
  await dialog.getByRole("button", { name: /^Update \d+ sites?$/ }).click();
  const alert = dialog.getByRole("alert");
  await expect(alert.locator("p")).toHaveText(STALE);
  expect((await activeSites())!.versionId, "the stale publish changed nothing").toBe(elsewhere.versionId);
  await alert.getByRole("button", { name: "Reload", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(dialog.getByTestId("ooh-master-preview")).toHaveCount(0);
  await expect(dialog.getByText("Choose the master sheet, or drop it here", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Update sites", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("3. Add billboard: a site with no coordinates shows as Not on map, and Total sites goes up by 1", async () => {
  await open(page);
  const total = await kpiSites(page);
  const dialog = await openDialog(page, toolbar(page).getByRole("button", { name: "Add billboard", exact: true }));
  await expect(dialog.getByRole("heading", { name: "Add billboard" })).toBeVisible();
  await dialog.getByLabel("Location*", { exact: true }).fill(SITE);
  await dialog.getByLabel("Brand", { exact: true }).fill("ACI Pure Salt");
  await dialog.getByLabel("Start", { exact: true }).fill("2026-08-01");
  await dialog.getByLabel("End", { exact: true }).fill("2027-07-31");
  await dialog.getByLabel("Cost (BDT)", { exact: true }).fill("120000");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(toast(page, `Added ${SITE}.`)).toBeVisible();
  // A saved Add turns into Edit for the new site, ready for photos.
  await expect(dialog.getByRole("heading", { name: "Edit billboard" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Upload photo" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const row = rowOf(page, SITE);
  await expect(row).toHaveCount(1);
  await expect(row.getByText("Not on map", { exact: true }).first()).toBeVisible();
  await expect(row.locator("td").nth(9)).toHaveText("1,20,000");
  await expect.poll(() => kpiSites(page)).toBe(total + 1);
  const stored = (await activeSites())!.data.find((s) => s.location === SITE)!;
  expect(stored.id).toMatch(/^[0-9a-f]{32}$/);
  expect([stored.lat, stored.lng, stored.cost]).toEqual([null, null, 120000]);

  // A site with no pin is where Set on map would show. The admin gets it in the row and in the site's pop-up (positive
  // control); a viewer gets neither Set on map nor Move pin, in the row or the pop-up.
  const pickButtons = /^(Set on map|Move pin)\b/;
  await expect(row.getByRole("button", { name: `Set on map: ${SITE}`, exact: true })).toBeVisible();
  const adminPopup = await openDialog(page, row.getByRole("button", { name: SITE, exact: true }));
  await expect(adminPopup.getByRole("button", { name: "Set on map", exact: true })).toBeVisible();
  await expect(adminPopup.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const vp = await viewer.newPage();
  try {
    await open(vp);
    const viewerRow = rowOf(vp, SITE);
    await expect(viewerRow).toHaveCount(1);
    await expect(viewerRow.locator("td").nth(12), "the Map pin cell: the pill and nothing else").toHaveText("Not on map");
    await expect(viewerRow.getByRole("button", { name: pickButtons })).toHaveCount(0);
    await expect(vp.getByRole("button", { name: `Set on map: ${SITE}`, exact: true })).toHaveCount(0);
    const popup = await openDialog(vp, viewerRow.getByRole("button", { name: SITE, exact: true }));
    await expect(popup.getByRole("heading")).toContainText(SITE);
    await expect(popup.getByRole("button", { name: pickButtons })).toHaveCount(0);
    await expect(popup.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
    await expect(popup.getByRole("button", { name: "Close" }).first()).toBeVisible();
  } finally {
    await vp.close();
  }
});

test("4. Set on map: the banner, a click outside Bangladesh, Esc, then a click in Dhaka places the pin and focuses it", async () => {
  await open(page);
  const dhakaBefore = await dhakaSites(page);
  const setOnMap = page.getByRole("button", { name: `Set on map: ${SITE}`, exact: true });
  await expect(async () => {
    await setOnMap.click({ timeout: 2_000 });
    await expect(banner(page)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(banner(page)).toContainText(`Click on the map to place '${SITE}'`);
  await scrolled(page);

  // The panel's bottom-left corner is outside the outline and west of the Bangladesh box.
  const svgBox = (await mapSvg(page).boundingBox())!;
  await page.mouse.click(svgBox.x + 4, svgBox.y + svgBox.height - 4);
  await expect(banner(page).getByRole("alert")).toHaveText(OUTSIDE);
  await expect(pinOf(page, SITE)).toHaveCount(0);
  const untouched = (await activeSites())!.data.find((s) => s.location === SITE)!;
  expect([untouched.lat, untouched.lng], "the outside click saved nothing").toEqual([null, null]);

  // Esc leaves pick mode and gives focus back to the button that started it.
  await page.keyboard.press("Escape");
  await expect(banner(page)).toHaveCount(0);
  await expect(setOnMap).toBeFocused();

  await setOnMap.click();
  await expect(banner(page)).toBeVisible();
  await scrolled(page);
  const at = await dhakaPoint(page);
  expect(at, "a free point inside Dhaka").not.toBeNull();
  await page.mouse.click(at!.x, at!.y);
  await expect(toast(page, `Saved the pin for ${SITE}.`)).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  const pin = pinOf(page, SITE);
  await expect(pin).toHaveCount(1);
  // Keyboard focus is on the new pin's <g>.
  await expect(pin).toBeFocused();
  expect(await pin.evaluate((el) => el.tagName.toLowerCase())).toBe("g");
  await expect.poll(() => dhakaSites(page)).toBe(dhakaBefore + 1);
  const row = rowOf(page, SITE);
  await expect(row.locator("td").nth(3)).toHaveText("Dhaka");
  await expect(row.getByRole("button", { name: `Move pin: ${SITE}`, exact: true })).toBeVisible();
  const stored = (await activeSites())!.data.find((s) => s.location === SITE)!;
  for (const n of [stored.lat!, stored.lng!]) expect(Math.round(n * 1e6) / 1e6).toBe(n); // 6 decimals
});

test("4b. Move pin, then Edit at once: the form waits for the page, shows the new coordinates, and Save keeps the pin", async () => {
  await open(page);
  const old = (await activeSites())!.data.find((s) => s.location === SITE)!;
  expect(old.lat, "case 4 placed a pin").not.toBeNull();
  // Hold the page's refresh (a GET with the RSC header), so Edit opens while the page still shows the old pin: the
  // window in which a form filled from the page would save the old coordinates back over the new ones.
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  let heldCount = 0;
  const onPage = (url: URL) => url.pathname === PAGE;
  const hold = async (route: Route) => {
    if (route.request().method() === "GET" && route.request().headers()["rsc"]) {
      heldCount++;
      await held;
    }
    await route.fallback();
  };
  await page.route(onPage, hold);
  try {
    const movePin = rowOf(page, SITE).getByRole("button", { name: `Move pin: ${SITE}`, exact: true });
    await expect(async () => {
      await movePin.click({ timeout: 2_000 });
      await expect(banner(page)).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await scrolled(page);
    const at = await dhakaPoint(page); // the old pin covers its own point, so this is a different one
    expect(at, "a free point inside Dhaka").not.toBeNull();
    await page.mouse.click(at!.x, at!.y);
    await expect(toast(page, `Saved the pin for ${SITE}.`)).toBeVisible();
    const moved = (await activeSites())!.data.find((s) => s.location === SITE)!;
    expect([moved.lat, moved.lng], "the pin moved").not.toEqual([old.lat, old.lng]);
    await expect.poll(() => heldCount, { message: "the page's refresh is held" }).toBeGreaterThan(0);

    const dialog = await openDialog(page, page.getByRole("button", { name: `Edit ${SITE}`, exact: true }));
    // While the page is behind, the form is not there to fill from the old site.
    await expect(dialog.getByText("Loading the latest…", { exact: true })).toBeVisible();
    await expect(dialog.getByLabel("Latitude", { exact: true })).toHaveCount(0);
    release();
    const lat = dialog.getByLabel("Latitude", { exact: true });
    await expect(lat).toHaveValue(String(moved.lat));
    await expect(dialog.getByLabel("Longitude", { exact: true })).toHaveValue(String(moved.lng));
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(toast(page, `Saved ${SITE}.`)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const after = (await activeSites())!.data.find((s) => s.location === SITE)!;
    expect([after.lat, after.lng], "Save kept the new pin").toEqual([moved.lat, moved.lng]);
    expect(after.cost).toBe(old.cost);
  } finally {
    release();
    await page.unroute(onPage, hold);
  }
});

test("5. a photo: thumbnail, the pin's hover tooltip, and the photo route's headers", async () => {
  await open(page);
  const dialog = await openDialog(page, page.getByRole("button", { name: `Add a photo of ${SITE}`, exact: true }));
  await expect(dialog.getByRole("heading", { name: "Edit billboard" })).toBeVisible();
  await dialog.getByLabel("Choose a photo").setInputFiles({ name: "billboard.jpg", mimeType: "image/jpeg", buffer: jpeg });
  const thumb = dialog.getByRole("img", { name: `Photo 1 of ${SITE}` });
  await expect(thumb).toBeVisible({ timeout: 30_000 });
  await loaded(thumb);
  await expect(dialog.getByRole("heading", { name: /^Photos/ })).toContainText("1 of 4");
  photoId = /\/api\/ooh\/photos\/([0-9a-f]{32})$/.exec((await thumb.getAttribute("src"))!)![1];
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The table's thumbnail.
  const tableThumb = page.getByRole("button", { name: `Photos of ${SITE}`, exact: true }).locator("img");
  await expect(tableThumb).toBeVisible();
  await expect(tableThumb).toHaveAttribute("src", `/api/ooh/photos/${photoId}`);
  await loaded(tableThumb);

  // The pin's hover tooltip shows the photo.
  await mapSvg(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
  const pin = pinOf(page, SITE);
  const tooltip = page.getByRole("tooltip");
  await expect(async () => {
    await page.mouse.move(0, 0);
    await pin.hover();
    await expect(tooltip).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(tooltip).toContainText(SITE);
  const tipImg = tooltip.locator("img");
  await expect(tipImg).toHaveAttribute("src", `/api/ooh/photos/${photoId}`);
  await loaded(tipImg);

  // The photo route, as anyone (no sign-in): the stored JPEG with its security headers.
  const res = await viewer.request.get(`/api/ooh/photos/${photoId}`);
  expect(res.status()).toBe(200);
  const h = res.headers();
  expect(h["content-type"]).toBe("image/jpeg");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["cache-control"]).toBe("public, max-age=31536000, immutable");
  expect(h["content-security-policy"]).toBe("default-src 'none'; img-src 'self'");
  expect(h["strict-transport-security"]).toBe("max-age=31536000; includeSubDomains");
  expect(h["x-frame-options"]).toBe("DENY");
  expect([...(await res.body()).subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
});

test("6. Edit: the cost changes to 1,50,000 and the photo is kept", async () => {
  await open(page);
  const dialog = await openDialog(page, page.getByRole("button", { name: `Edit ${SITE}`, exact: true }));
  await expect(dialog.getByRole("heading", { name: "Edit billboard" })).toBeVisible();
  await expect(dialog.getByRole("img", { name: `Photo 1 of ${SITE}` })).toBeVisible();
  const cost = dialog.getByLabel("Cost (BDT)", { exact: true });
  await expect(cost).toHaveValue("120000");
  await cost.fill("150000");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(toast(page, `Saved ${SITE}.`)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const row = rowOf(page, SITE);
  await expect(row.locator("td").nth(9)).toHaveText("1,50,000");
  await expect(row.getByRole("button", { name: `Photos of ${SITE}`, exact: true })).toBeVisible();
  const stored = (await activeSites())!.data.find((s) => s.location === SITE)!;
  expect(stored.cost).toBe(150000);
  expect(stored.photos).toEqual([photoId]);
});

test("7. Paste from Excel: one valid row and one with latitude 10; 1 to add, 1 skipped with the reason", async () => {
  await open(page);
  const total = await kpiSites(page);
  const dialog = await openDialog(page, toolbar(page).getByRole("button", { name: "Paste from Excel", exact: true }));
  // His column order: SL, Location, Brand, Size, Start, End, Amount, Vendor, Latitude, Longitude.
  const good = ["", PASTED, "ACI Pure Salt", "20x10 ft", "2026-08-01", "2027-07-31", "50,000", "E2E Vendor", "23.75", "90.4"];
  const bad = ["", "E2E Bad Latitude", "ACI Pure Salt", "20x10 ft", "2026-08-01", "2027-07-31", "50,000", "E2E Vendor", "10", "90.4"];
  await dialog.getByLabel("Rows from Excel").fill([good, bad].map((r) => r.join("\t")).join("\n"));
  const preview = dialog.getByTestId("ooh-paste-preview");
  await expect(preview.getByRole("heading", { name: "1 row to add", exact: true })).toBeVisible();
  await expect(preview.getByRole("heading", { name: "1 row skipped", exact: true })).toBeVisible();
  const skipped = preview.locator("li");
  await expect(skipped).toHaveCount(1);
  await expect(skipped).toContainText("Line 2");
  await expect(skipped).toContainText("E2E Bad Latitude");
  await expect(skipped.getByText(PASTE_OUTSIDE, { exact: true })).toBeVisible();
  await expect(preview.locator("tbody tr")).toHaveCount(1);
  await expect(preview.locator("tbody tr td").nth(1)).toHaveText(PASTED);
  await dialog.getByRole("button", { name: "Add 1 site", exact: true }).click();
  await expect(toast(page, "Pasted 1 site")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => kpiSites(page)).toBe(total + 1);
  await expect(rowOf(page, PASTED)).toHaveCount(1);
  await expect(rowOf(page, "E2E Bad Latitude")).toHaveCount(0);
});

test("8. Delete asks with the exact words, then the site is gone", async () => {
  await open(page);
  const total = await kpiSites(page);
  beforeDelete = (await activeSites())!.versionId;
  const dialog = await openDialog(page, page.getByRole("button", { name: `Edit ${SITE}`, exact: true }));
  await dialog.getByRole("button", { name: "Delete site", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Delete site" });
  await expect(confirm).toBeVisible();
  await expect(confirm.locator("p").first()).toHaveText(`Delete ${SITE}? You can restore it from Upload History.`);
  await confirm.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(toast(page, `Deleted ${SITE}.`)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(rowOf(page, SITE)).toHaveCount(0);
  await expect(pinOf(page, SITE)).toHaveCount(0);
  await expect.poll(() => kpiSites(page)).toBe(total - 1);
});

test("9. Restore the version before the delete from Upload History: the site is back with its photo", async () => {
  const history = await withE2eStore((store) => listHistory(store, { limit: 200 }));
  const at = history.findIndex((r) => r.versionId === beforeDelete);
  expect(at, "the version before the delete is listed").toBeGreaterThan(0);
  await page.goto("/data-entry?tab=history");
  const row = page.getByTestId("history-table").locator("tbody tr").nth(at);
  await expect(row.locator("td").nth(2)).toHaveText(history[at].label);
  await expect(row.getByText("Manual edit", { exact: true })).toBeVisible();
  const asked: string[] = [];
  page.once("dialog", (d) => { asked.push(d.message()); void d.accept(); });
  await row.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(toast(page, `Restored. ${history[at].label} uses this upload again.`)).toBeVisible();
  expect(asked).toEqual([`Use this upload for ${history[at].label} again? Only that dataset changes.`]);
  await expect.poll(async () => (await activeSites())?.versionId).toBe(beforeDelete);

  await open(page);
  await expect(rowOf(page, SITE)).toHaveCount(1);
  const thumb = page.getByRole("button", { name: `Photos of ${SITE}`, exact: true }).locator("img");
  await expect(thumb).toHaveAttribute("src", `/api/ooh/photos/${photoId}`);
  await loaded(thumb);
  await expect(pinOf(page, SITE)).toHaveCount(1);
});

test("10. a stale save: two pages open Add; the second save gets the exact stale message, and Reload works", async () => {
  const second = await admin.newPage();
  try {
    await open(page);
    await open(second);
    const one = await openDialog(page, toolbar(page).getByRole("button", { name: "Add billboard", exact: true }));
    const two = await openDialog(second, toolbar(second).getByRole("button", { name: "Add billboard", exact: true }));
    await one.getByLabel("Location*", { exact: true }).fill(STALE_ONE);
    await two.getByLabel("Location*", { exact: true }).fill(STALE_TWO);

    await one.getByRole("button", { name: "Save", exact: true }).click();
    await expect(toast(page, `Added ${STALE_ONE}.`)).toBeVisible();
    await two.getByRole("button", { name: "Save", exact: true }).click();
    const alert = two.getByRole("alert");
    await expect(alert).toHaveText(new RegExp(`^${esc(STALE)}`));
    await expect(alert.locator("p")).toHaveText(STALE);
    expect((await activeSites())!.data.some((s) => s.location === STALE_TWO), "the stale save changed nothing").toBe(false);

    // Reload brings the first page's site in and clears the message; the save then goes through.
    await alert.getByRole("button", { name: "Reload", exact: true }).click();
    await expect(two.getByRole("alert")).toHaveCount(0);
    await expect(rowOf(second, STALE_ONE)).toHaveCount(1);
    await two.getByLabel("Location*", { exact: true }).fill(STALE_TWO);
    await two.getByRole("button", { name: "Save", exact: true }).click();
    await expect(toast(second, `Added ${STALE_TWO}.`)).toBeVisible();
    await expect(rowOf(second, STALE_TWO)).toHaveCount(1);
  } finally {
    await second.close();
  }
});

/** The admin dialogs the phone and dark-mode checks open, each from its own button; `fill` brings up its preview. */
const DIALOGS: { name: string; button: (p: Page) => Locator; fill?: (d: Locator) => Promise<void> }[] = [
  { name: "Upload master sheet", button: (p) => toolbar(p).getByRole("button", { name: "Upload master sheet", exact: true }) },
  {
    name: "Upload master sheet", button: (p) => toolbar(p).getByRole("button", { name: "Upload master sheet", exact: true }),
    fill: async (d) => {
      await d.getByLabel("Choose the master sheet").setInputFiles({ name: OOH_MASTER, mimeType: XLSX_TYPE, buffer: clientFile(OOH_MASTER) });
      await expect(d.getByTestId("ooh-master-preview")).toBeVisible({ timeout: 30_000 });
    },
  },
  { name: "Paste from Excel", button: (p) => toolbar(p).getByRole("button", { name: "Paste from Excel", exact: true }) },
  {
    name: "Paste from Excel", button: (p) => toolbar(p).getByRole("button", { name: "Paste from Excel", exact: true }),
    fill: async (d) => {
      const rows = [
        ["", "E2E Preview Site", "ACI Pure Salt", "20x10 ft", "2026-08-01", "2027-07-31", "50,000", "E2E Vendor", "23.75", "90.4"],
        ["", "E2E Preview Bad", "Brand Nobody Has", "20x10 ft", "2026-08-01", "2027-07-31", "50,000", "E2E Vendor", "10", "90.4"],
      ];
      await d.getByLabel("Rows from Excel").fill(rows.map((r) => r.join("\t")).join("\n"));
      await expect(d.getByTestId("ooh-paste-preview").getByText(PASTE_OUTSIDE, { exact: true })).toBeVisible();
    },
  },
  { name: "Add billboard", button: (p) => toolbar(p).getByRole("button", { name: "Add billboard", exact: true }) },
  { name: "Edit billboard", button: (p) => p.getByRole("button", { name: `Edit ${SITE}`, exact: true }) },
];
const label = (d: (typeof DIALOGS)[number]) => `${d.name}${d.fill ? " with its preview" : ""}`;
/** Opens one of DIALOGS, fills it, and waits until its open animation (and any other) has finished. */
async function showDialog(page: Page, d: (typeof DIALOGS)[number]) {
  const dialog = await openDialog(page, d.button(page));
  await expect(dialog.getByRole("heading", { name: d.name })).toBeVisible();
  await d.fill?.(dialog);
  await expect.poll(() => dialog.evaluate((el) => el.getAnimations({ subtree: true }).length), { message: `${label(d)}: animations done` }).toBe(0);
  return dialog;
}

test("11. phone, 375 px: every admin dialog fits, with no sideways page scroll", async () => {
  await page.setViewportSize({ width: 375, height: 812 });
  try {
    await open(page);
    for (const d of DIALOGS) {
      const dialog = await showDialog(page, d);
      const box = (await dialog.boundingBox())!;
      expect(box.x, `${label(d)}: left edge`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${label(d)}: right edge`).toBeLessThanOrEqual(375);
      const inner = await dialog.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
      expect(inner.sw, `${label(d)}: no sideways scroll inside`).toBeLessThanOrEqual(inner.cw);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${label(d)}: no page sideways scroll`).toBeLessThanOrEqual(375);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  } finally {
    await page.setViewportSize({ width: 1280, height: 900 });
  }
});

test("12. dark mode: the admin dialogs are readable; the theme is put back", async () => {
  await open(page);
  const html = page.locator("html");
  try {
    await expect(async () => {
      await themeToggle(page, "Dark mode").click({ timeout: 2_000 });
      await expect(html).toHaveClass(/(^|\s)dark(\s|$)/, { timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    for (const d of DIALOGS) {
      const dialog = await showDialog(page, d);
      await page.mouse.move(0, 0); // no hover colours
      await expect(dialog.locator(":hover")).toHaveCount(0);
      const { panelLum, texts } = await readability(dialog);
      expect(texts.length, label(d)).toBeGreaterThan(3);
      // A dark panel, and every piece of text on it (buttons on their own fill) at 4.5:1 or more.
      expect(panelLum, `${label(d)}: a dark panel`).toBeLessThan(0.1);
      expect(texts.filter((f) => f.ratio < 4.5), `${label(d)}: text under 4.5:1`).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  } finally {
    // A failed check can leave a dialog open over the toggle: close it first.
    for (let i = 0; i < 3 && (await page.getByRole("dialog").count()); i++) await page.keyboard.press("Escape");
    if (await themeToggle(page, "Light mode").isVisible()) await themeToggle(page, "Light mode").click();
    await expect.soft(html).not.toHaveClass(/(^|\s)dark(\s|$)/);
  }
});
