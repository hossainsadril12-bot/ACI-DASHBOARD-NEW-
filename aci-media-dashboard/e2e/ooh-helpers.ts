import path from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import type { OohSite } from "../src/lib/ooh/site";
import { openStore, STORE_FILE, toFileUrl } from "../src/store/client";
import { getActiveData } from "../src/store/datasets";
import { isE2eTempStore } from "./temp-store";

// The OOH e2e helpers shared by ooh-edit.spec.ts and phase4-walk.spec.ts: the e2e temp store, small by-hand rules, and
// the 2.3 page's locators and waits.

export const OOH_PAGE = "/ooh";

type Store = Awaited<ReturnType<typeof openStore>>;
/** Opens the e2e temp store only (never a real data folder), runs `fn`, and closes it. */
export async function withE2eStore<T>(fn: (store: Store) => Promise<T>): Promise<T> {
  const dir = process.env.E2E_DATA_DIR;
  if (!isE2eTempStore(dir)) throw new Error("This spec reads only the e2e temp store.");
  const store = await openStore(toFileUrl(path.join(dir, STORE_FILE)));
  try {
    return await fn(store);
  } finally {
    store.$client.close();
  }
}
export const activeSites = () => withE2eStore((store) => getActiveData<OohSite[]>(store, "ooh-sites"));

// --- By hand ------------------------------------------------------------------------------------------------------
export const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
/** A brand text in parts: split on "/" and line breaks, spaces squeezed. */
export const parts = (brand: string) => brand.split(/[/\r\n]+/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

// --- Page helpers -------------------------------------------------------------------------------------------------
export const themeToggle = (page: Page, name: "Dark mode" | "Light mode") => page.getByTestId("topbar-actions").getByRole("button", { name, exact: true });
/** The streamed body is in, and at desktop width the page has hydrated (a click before that is lost). Visible only: while
 *  the page streams in, Next can hold a hidden copy of its body, so the table's test id can be there twice. */
export const ready = async (page: Page) => {
  await expect(page.getByTestId("ooh-sites-table").filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("status", { name: /^Loading/ })).toHaveCount(0);
  if ((page.viewportSize()?.width ?? 0) >= 768) await expect(themeToggle(page, "Dark mode").or(themeToggle(page, "Light mode"))).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
};
export const open = async (page: Page) => {
  await page.goto(OOH_PAGE);
  await ready(page);
};
/** Not filtered to visible: a viewer's `toHaveCount(0)` on it must also fail on a toolbar that is there but hidden. */
export const toolbar = (page: Page) => page.getByTestId("ooh-admin-toolbar");
/** The visible card and table only (a hidden streamed copy of the body can sit beside them for a moment). */
export const kpiSites = async (page: Page) => Number(await page.getByTestId("ooh-kpi-sites").filter({ visible: true }).locator(":scope > div > p > span").first().textContent());
export const sitesRows = (page: Page) => page.getByTestId("ooh-sites-table").filter({ visible: true }).locator("tbody tr");
/** A site's row, by its Location button's text (not by role: behind an open modal dialog the table is hidden from the
 *  accessibility tree, and case 10 reads it there). */
export const rowOf = (page: Page, location: string) => sitesRows(page).filter({ has: page.locator("button", { hasText: new RegExp(`^${esc(location)}$`) }) });
export const mapSvg = (page: Page) => page.getByRole("group", { name: "Map of Bangladesh by division" });
export const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const pinOf = (page: Page, location: string) => page.getByTestId("ooh-map").getByRole("button", { name: new RegExp(`^${esc(location)}, `) });
export const dhaka = (page: Page) => mapSvg(page).getByRole("button", { name: /^Dhaka division, / });
export const dhakaSites = async (page: Page) => Number(/, (\d+) sites?$/.exec((await dhaka(page).getAttribute("aria-label"))!)![1]);
export const banner = (page: Page) => page.getByTestId("ooh-pick-banner");
export const toast = (page: Page, text: string) => page.locator("[data-sonner-toast]").filter({ hasText: text });

/** Clicks `button` until `dialog` shows: a click before the page has hydrated is lost. */
export async function openDialog(page: Page, button: Locator, dialog: Locator = page.getByRole("dialog")) {
  await expect(async () => {
    await button.click({ timeout: 2_000 });
    await expect(dialog).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  return dialog;
}
/** The page has stopped scrolling (pick mode scrolls the map card into view). */
export async function scrolled(page: Page) {
  let last = -1;
  await expect.poll(async () => {
    const y = await page.evaluate(() => window.scrollY);
    const still = y === last;
    last = y;
    return still;
  }, { intervals: [150] }).toBe(true);
}
/** A point well inside the Dhaka shape: it and four points 8 px around it all hit the Dhaka path itself. */
export const dhakaPoint = (page: Page) => dhaka(page).evaluate((node) => {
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
export const loaded = (img: Locator) => expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);

/**
 * The dialog's panel luminance, and the WCAG contrast of every piece of text in it: each element (any tag) with a text
 * node of its own, shown on screen (not the 1 px sr-only copies), against what is painted behind it (backgrounds
 * composited up to the page). Text under an effective opacity below 1 (a disabled control, which WCAG exempts) is left out.
 */
export const readability = (root: Locator) => root.evaluate((rootEl) => {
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
