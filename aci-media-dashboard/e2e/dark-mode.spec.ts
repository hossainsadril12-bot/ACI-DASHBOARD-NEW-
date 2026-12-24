import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { PLATFORM_BG } from "../src/app/(modules)/digital-performance/digital-charts";
import { NOTHING_YET } from "../src/app/(modules)/data-entry/cards-state";
import { addBusinessesAsNew, card, fileOf, openUpload, publishBtn, ready, uploadToCard } from "./helpers";

// Light and dark mode (tracker p3-20): the top-bar and phone-menu toggle, the remembered choice, the device setting on a
// first visit, and a walk over every in-scope page in both themes. Each test gets a fresh browser context, so a theme
// stored by one test never reaches another; each still puts the theme back in `finally`.
test.describe.configure({ mode: "serial" });
// A stuck step fails where it is instead of using up the whole test's time.
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

const KEY = "aci-theme";
/** An Upload Data card with nothing published on it reads "In use: nothing yet". */
const NOT_IN_USE = `In use: ${NOTHING_YET}`;
type Theme = "light" | "dark";

// Screenshots for the controller, only with DK_SHOTS=1, so normal runs write no files.
const SHOTS = process.env.DK_SHOTS === "1" ? (process.env.DK_SHOTS_DIR ?? path.join(os.tmpdir(), "dk-shots")) : null;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
};

const html = (page: Page) => page.locator("html");
const DARK_CLASS = /(^|\s)dark(\s|$)/;
/** The <html> class is the theme's. */
const themed = async (page: Page, theme: Theme, what: string) => {
  if (theme === "dark") await expect(html(page), `${what}: html has the dark class`).toHaveClass(DARK_CLASS);
  else await expect(html(page), `${what}: html has no dark class`).not.toHaveClass(DARK_CLASS);
};
/** Stores the theme as next-themes does (a plain string under its key); the next page load applies it. */
const storeTheme = (page: Page, theme: Theme | null) =>
  page.evaluate(([k, t]) => (t ? localStorage.setItem(k, t) : localStorage.removeItem(k)), [KEY, theme] as const);
/** Puts the theme back to the default (no stored choice), whatever state the page is in. */
const resetTheme = async (page: Page) => {
  if (page.isClosed() || !page.url().startsWith("http")) return;
  await storeTheme(page, null).catch(() => undefined);
};

/** The top-bar toggle: a button named for what it switches to. It is a blank box until the page has hydrated. */
const barToggle = (page: Page, name: "Dark mode" | "Light mode") => page.getByTestId("topbar-actions").getByRole("button", { name, exact: true });

/**
 * The page's real content is in: `marker` is in the streamed body (the loading skeleton has the same h1, and while the
 * body sits in Next's hidden holder every box measures 0), no loading skeleton is left, the top bar's corner is in,
 * and the web fonts are loaded, so widths and screenshots are final.
 */
const pageReady = async (page: Page, marker: Locator, what: string, corner: "Sign out" | "Login" | "none" = "Sign out") => {
  await expect(marker.first(), `${what}: its content`).toBeVisible();
  await expect(page.getByRole("status", { name: /^Loading/ }), `${what}: no loading skeleton`).toHaveCount(0);
  if (corner !== "none") {
    const end = corner === "Sign out" ? page.getByRole("button", { name: "Sign out" }) : page.getByRole("link", { name: "Login", exact: true });
    await expect(end, `${what}: the top bar's corner`).toBeVisible();
  }
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
};

/** The page does not scroll sideways: the document is no wider than its viewport. */
const noSideScroll = async (page: Page, what: string, width: number) => {
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect.soft(cw, `${what}: the viewport`).toBeLessThanOrEqual(width);
  expect.soft(sw, `${what}: no page sideways scroll (scrollWidth ${sw}, clientWidth ${cw})`).toBeLessThanOrEqual(cw);
};

/**
 * Every visible element whose computed background is white. Colours are read through a 1px canvas, so `#fff`,
 * `rgb(255, 255, 255)` and `oklch(1 0 0)` all count; a white of at least half opacity counts (a faint white wash in
 * dark mode does not). `allowed` are the hits on the allowlist: the sidebar's Quick actions pill, white by design.
 */
const whiteBackgrounds = (page: Page, within = "body") =>
  page.evaluate((root) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const seen = new Map<string, boolean>();
    const white = (c: string) => {
      if (c === "rgba(0, 0, 0, 0)" || c === "transparent") return false;
      if (!seen.has(c)) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "rgba(0, 0, 0, 0)";
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        seen.set(c, a >= 128 && r >= 250 && g >= 250 && b >= 250);
      }
      return seen.get(c)!;
    };
    /** The allowlist: the Quick actions pill (white on the navy sidebar in both themes). */
    const allowlisted = (el: Element) => el.matches("button") && el.textContent?.trim() === "Quick actions";
    const offenders: string[] = [];
    let allowed = 0;
    for (const el of document.querySelector(root)!.querySelectorAll("*")) {
      const bg = getComputedStyle(el).backgroundColor;
      if (!white(bg)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      if (allowlisted(el)) { allowed++; continue; }
      const cls = typeof el.className === "string" ? el.className : "";
      offenders.push(`<${el.tagName.toLowerCase()} class="${cls.slice(0, 120)}"> "${(el.textContent ?? "").trim().slice(0, 40)}" bg ${bg}`);
    }
    return { offenders, allowed };
  }, within);

/** A colour as sRGB [r, g, b], read through a 1px canvas. */
const rgbOf = (page: Page, color: string) =>
  page.evaluate((c) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, color);

type InScope = { code: string; url: string; marker: (page: Page) => Locator };
const noData = (page: Page) => page.getByText("No data yet", { exact: true });
const withData = (id: string) => (page: Page) => page.getByTestId(id).or(noData(page));

/** Every in-scope page (PRD 1 to 7.3, 2.3 (empty state or data) and the not-found page); 6.4's business page is added once its slug is known. */
const IN_SCOPE: InScope[] = [
  { code: "1", url: "/", marker: withData("home-card-spend") },
  { code: "2.1", url: "/atl", marker: withData("atl-overview") },
  { code: "2.2", url: "/digital-performance", marker: withData("dg-card-spend") },
  { code: "2.3", url: "/ooh", marker: (p) => p.getByTestId("ooh-sites-table").or(p.getByText("This page needs the Billboard master sheet file.")) },
  { code: "2.4", url: "/influencer", marker: withData("inf-card-spend") },
  { code: "3.1", url: "/calendar", marker: withData("calendar-chart") },
  { code: "3.2", url: "/fy-spend", marker: withData("fy-table") },
  { code: "4.1", url: "/channel/electronic", marker: withData("ch-table") },
  { code: "4.2", url: "/channel/digital", marker: withData("ch-table") },
  { code: "4.3", url: "/channel/press-radio", marker: withData("ch-table") },
  { code: "5.1", url: "/billing/overview?fy=all", marker: withData("bo-card-po") },
  { code: "5.2", url: "/billing/vendors", marker: withData("vs-statement") },
  { code: "5.3", url: "/billing/sheet?fy=all", marker: withData("bs-table") },
  { code: "5.4", url: "/billing/ooh?fy=all", marker: withData("ob-table") },
  { code: "6.1", url: "/data-entry", marker: (p) => p.getByTestId("upload-card") },
  { code: "6.2", url: "/data-entry?tab=manual", marker: (p) => p.getByTestId("manual-channel").or(p.getByTestId("manual-fy")).or(p.getByTestId("manual-bills")) },
  { code: "6.3", url: "/data-entry?tab=history", marker: (p) => p.getByTestId("history-table") },
  { code: "6.4", url: "/businesses", marker: (p) => p.getByTestId("businesses-table") },
  { code: "7.2", url: "/settings", marker: (p) => p.getByTestId("ds-rate-form") },
  { code: "7.3", url: "/settings/access", marker: (p) => p.getByTestId("ma-sections") },
  { code: "not-found", url: "/does-not-exist", marker: (p) => p.getByText("Page not found", { exact: true }) },
];
/** Pages shot at 375 in dark too. */
const PHONE_SHOTS = new Set(["1", "5.4", "7.2"]);

/** Every in-scope page plus the first business's 6.4 page. */
const pagesToWalk = async (page: Page): Promise<InScope[]> => {
  await page.goto("/businesses");
  await pageReady(page, page.getByTestId("businesses-table"), "6.4");
  const href = await page.getByTestId("businesses-table").locator('a[href^="/businesses/"]').first().getAttribute("href");
  expect(href, "a business to open on 6.4").toMatch(/^\/businesses\/[^/]+$/);
  const at = IN_SCOPE.findIndex((p) => p.code === "6.4") + 1;
  return [...IN_SCOPE.slice(0, at), { code: "6.4-business", url: href!, marker: (p) => p.getByTestId("brands-table").or(p.getByText("No brands yet.")) }, ...IN_SCOPE.slice(at)];
};

/** Opens each page at `width` in `theme`: no sideways scroll; in dark, no white background but the allowlist. */
const walk = async (page: Page, pages: InScope[], theme: Theme, width: number) => {
  await page.setViewportSize({ width, height: width < 768 ? 812 : 800 });
  await storeTheme(page, theme);
  for (const p of pages) {
    const what = `${p.code} ${theme} ${width}`;
    await page.goto(p.url);
    await pageReady(page, p.marker(page), what);
    await themed(page, theme, what);
    await noSideScroll(page, what, width);
    if (theme === "dark") {
      const { offenders, allowed } = await whiteBackgrounds(page);
      expect.soft(offenders, `${what}: no white background`).toEqual([]);
      // Positive control: the scan does see white, on the Quick actions pill in the sidebar (hidden on a phone).
      expect.soft(allowed, `${what}: the scan finds the Quick actions pill`).toBe(width >= 768 ? 1 : 0);
      if (width >= 768 || PHONE_SHOTS.has(p.code)) await shot(page, `${p.code}-dark-${width}`);
    }
  }
};

test("his FY, billing, billboard and channel files are in the store (uploaded here when not in use yet)", async ({ page }) => {
  test.skip(!hasClientFiles, "client files not present");
  test.setTimeout(300_000);
  const FILES = [
    ["fy", "CB_media_Spent_Report_2026-27_V4_-_Oct_26_Updated_27.10.26.xlsx", "new-businesses"],
    ["billing", "Dashboard_Media_Final_Fixed_26th_October_2026.xlsx", "new-businesses"],
    ["billboard", "Billboard_Billing_Status_Updated_10th_Nov26.xlsx", "new-businesses"],
    ["channel", "Channel_Cost_26-27_Nov26_Updated_V5_11.11.26.xlsx", "ready"],
  ] as const;
  for (const [id, file, decide] of FILES) {
    await openUpload(page);
    // Earlier specs in this project upload most of these; the same file again would only add a warning.
    if (!(await card(page, id).textContent())!.includes(NOT_IN_USE)) continue;
    const dialog = await uploadToCard(page, id, [fileOf(file)]);
    const row = dialog.getByTestId("preview-row");
    if (decide === "new-businesses") await addBusinessesAsNew(page, row);
    else await expect(ready(row)).toBeVisible({ timeout: 30_000 });
    await publishBtn(page).click();
    await expect(page.getByText(/^Published 1 file/)).toBeVisible({ timeout: 60_000 });
  }
  await openUpload(page);
  for (const [id] of FILES) {
    await expect(card(page, id), `${id}: the card is drawn`).toContainText("In use: ");
    await expect(card(page, id), `${id} is in use`).not.toContainText(NOT_IN_USE);
  }
});

test("the top-bar toggle switches the html class, by click and by keyboard, and the choice stays after a reload", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  try {
    // Light to start (Playwright's device setting is light and nothing is stored): the button offers dark.
    await themed(page, "light", "first load");
    await barToggle(page, "Dark mode").click();
    await themed(page, "dark", "after the click");
    await expect(barToggle(page, "Light mode")).toBeVisible();
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY), "stored under aci-theme").toBe("dark");
    // The button is at least 40px.
    const box = (await barToggle(page, "Light mode").boundingBox())!;
    expect(Math.min(box.width, box.height), "the toggle is at least 40px").toBeGreaterThanOrEqual(40);

    // The choice stays after a reload, on another page too.
    await page.reload();
    await themed(page, "dark", "after a reload");
    await expect(barToggle(page, "Light mode")).toBeVisible();
    await page.goto("/fy-spend");
    await themed(page, "dark", "on another page");

    // By keyboard: Tab reaches the toggle, Enter switches back to light, and the focus stays on it.
    await page.goto("/");
    await expect(barToggle(page, "Light mode")).toBeVisible();
    await page.locator("body").focus();
    let tabs = 0;
    while ((await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))) !== "Light mode") {
      expect(++tabs, "Tab reaches the toggle").toBeLessThanOrEqual(80);
      await page.keyboard.press("Tab");
    }
    await page.keyboard.press("Enter");
    await themed(page, "light", "after Enter");
    await expect(barToggle(page, "Dark mode")).toBeFocused();
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe("light");
    await page.reload();
    await themed(page, "light", "light after a reload");
  } finally {
    await resetTheme(page);
  }
});

test("the first visit follows the device's dark setting", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: "dark" });
  try {
    await page.goto("/");
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY), "nothing stored: a first visit").toBeNull();
    await themed(page, "dark", "device dark, first visit");
    await expect(barToggle(page, "Light mode")).toBeVisible();
    // Positive control: it follows the setting (not stuck on dark), and a stored choice wins over it.
    await page.emulateMedia({ colorScheme: "light" });
    await themed(page, "light", "device switched to light");
    await page.emulateMedia({ colorScheme: "dark" });
    await themed(page, "dark", "device back to dark");
    await storeTheme(page, "light");
    await page.reload();
    await themed(page, "light", "a stored light choice wins over the device's dark");
  } finally {
    await resetTheme(page);
    await page.emulateMedia({ colorScheme: null });
  }
});

test("the phone menu has the toggle; the open menu in dark has no white background but the Quick actions pill", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  try {
    await themed(page, "light", "phone, first load");
    // The top bar hides its own toggle on a phone.
    await expect(page.getByTestId("topbar-actions").getByRole("button", { name: /^(Dark|Light) mode$/ })).toHaveCount(0);
    const drawer = page.getByRole("dialog", { name: "Menu" });
    // A click before the page hydrates opens nothing: retry until the drawer is open.
    await expect(async () => {
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await expect(drawer).toBeVisible({ timeout: 1_500 });
    }).toPass({ timeout: 30_000 });
    const toggle = drawer.getByRole("button", { name: "Dark mode", exact: true });
    await expect(toggle).toBeVisible();
    expect((await toggle.boundingBox())!.height, "the menu toggle is at least 40px").toBeGreaterThanOrEqual(40);
    await toggle.click();
    await themed(page, "dark", "after the menu toggle");
    await expect(drawer.getByRole("button", { name: "Light mode", exact: true })).toBeVisible();
    await expect(drawer, "the drawer stays open").toBeVisible();
    const { offenders, allowed } = await whiteBackgrounds(page, '[role="dialog"]');
    expect(offenders, "the open menu in dark: no white background").toEqual([]);
    expect(allowed, "positive control: the scan finds the Quick actions pill in the menu").toBe(1);
    await shot(page, "menu-dark-375");
    await page.reload();
    await themed(page, "dark", "phone, after a reload");
  } finally {
    await resetTheme(page);
  }
});

test("every in-scope page in dark at 1280 and 375: no white background but the allowlist, no sideways scroll", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  try {
    const pages = await pagesToWalk(page);
    // Positive control for the scan: a white box put on a dark page is found.
    await storeTheme(page, "dark");
    await page.goto("/");
    await pageReady(page, IN_SCOPE[0].marker(page), "control");
    await themed(page, "dark", "control");
    const before = (await whiteBackgrounds(page)).offenders.length;
    await page.evaluate(() => {
      const d = document.createElement("div");
      d.id = "white-probe";
      d.style.cssText = "width:24px;height:24px;background:oklch(1 0 0)";
      document.querySelector("main")!.append(d);
    });
    expect((await whiteBackgrounds(page)).offenders.length - before, "positive control: a white box is found").toBe(1);
    await page.evaluate(() => document.getElementById("white-probe")!.remove());

    await walk(page, pages, "dark", 1280);
    await walk(page, pages, "dark", 375);
  } finally {
    await page.setViewportSize({ width: 1280, height: 800 });
    await resetTheme(page);
  }
});

test("every in-scope page in light at 1280 and 375: no sideways scroll", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  try {
    const pages = await pagesToWalk(page);
    await walk(page, pages, "light", 1280);
    await walk(page, pages, "light", 375);
  } finally {
    await page.setViewportSize({ width: 1280, height: 800 });
    await resetTheme(page);
  }
});

/** The top bar's row and its right-hand actions sit inside the viewport: nothing in the bar is pushed off the right edge. */
const topBarFits = async (page: Page, what: string) => {
  const r = await page.getByTestId("topbar-actions").evaluate((el) => {
    const row = el.parentElement!;
    return { actionsRight: el.getBoundingClientRect().right, rowScroll: row.scrollWidth, rowClient: row.clientWidth, vw: document.documentElement.clientWidth };
  });
  expect.soft(r.actionsRight, `${what}: the top bar's actions end inside the viewport`).toBeLessThanOrEqual(r.vw + 0.5);
  expect.soft(r.rowScroll, `${what}: the top bar's row does not overflow`).toBeLessThanOrEqual(r.rowClient);
};

/** The breadcrumb shows the page's name in full: not cut to an ellipsis or a dot. */
const crumbShows = async (page: Page, name: string, what: string) => {
  const crumb = page.getByTestId("topbar-page");
  await expect(crumb, `${what}: the breadcrumb names the page`).toHaveText(name);
  await expect(crumb, `${what}: the page name is visible`).toBeVisible();
  const r = await crumb.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect.soft(r.scroll, `${what}: the page name is not cut short (${r.client}px of ${r.scroll}px shown)`).toBeLessThanOrEqual(r.client);
};

test("the top bar fits at 768 and 1024 in both themes with the page name in the breadcrumb, keeps its date and backup label at 1280 and hides the date at 375", async ({ page }) => {
  const date = page.getByTestId("topbar-date");
  const backupLabel = page.getByTestId("topbar-actions").getByText("Download backup", { exact: true });
  try {
    for (const theme of ["light", "dark"] as const) {
      await page.goto("/");
      await storeTheme(page, theme);
      for (const [width, height] of [[768, 1024], [1024, 768]] as const) {
        await page.setViewportSize({ width, height });
        for (const [url, marker, name] of [["/", withData("home-card-spend"), "Home"], ["/billing/vendors", withData("vs-statement"), "Vendor Statement"]] as const) {
          const what = `${url} ${theme} ${width}x${height}`;
          await page.goto(url);
          await pageReady(page, marker(page), what);
          await themed(page, theme, what);
          await noSideScroll(page, what, width);
          await topBarFits(page, what);
          await crumbShows(page, name, what);
          // Below xl the backup is an icon button, named for screen readers.
          await expect(page.getByRole("link", { name: "Download backup" }), `${what}: the backup button`).toBeVisible();
          await expect(backupLabel, `${what}: no backup label`).toBeHidden();
        }
      }
      // 1280 keeps the date and the backup label; a phone hides the date (the Menu is there instead).
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/");
      await pageReady(page, withData("home-card-spend")(page), `1280 ${theme}`);
      await expect(date, `1280 ${theme}: the date shows`).toBeVisible();
      await expect(backupLabel, `1280 ${theme}: the backup label shows`).toBeVisible();
      // No money badge since 13 Dec: the PRD has each number show its own unit (owner).
      await expect(page.getByTestId("topbar-actions").getByText("BDT · with VAT", { exact: true }), `1280 ${theme}: no money badge`).toHaveCount(0);
      await topBarFits(page, `1280 ${theme}`);
      await crumbShows(page, "Home", `1280 ${theme}`);
      await page.setViewportSize({ width: 375, height: 812 });
      await page.reload();
      await pageReady(page, withData("home-card-spend")(page), `375 ${theme}`);
      await expect(date, `375 ${theme}: no date`).toBeHidden();
      await noSideScroll(page, `375 ${theme}`, 375);
      await topBarFits(page, `375 ${theme}`);
    }
  } finally {
    await page.setViewportSize({ width: 1280, height: 800 });
    await resetTheme(page);
  }
});

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("sign-in in dark: no white background, no sideways scroll at 1280 and 375", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/sign-in");
    try {
      await storeTheme(page, "dark");
      for (const width of [1280, 375]) {
        const what = `sign-in dark ${width}`;
        await page.setViewportSize({ width, height: width < 768 ? 812 : 800 });
        await page.goto("/sign-in");
        // The sign-in page hides its own Login button (it would point at the page you are on).
        await pageReady(page, page.getByRole("heading", { name: "Sign in", exact: true }), what, "none");
        await expect(page.getByRole("link", { name: "Login", exact: true }), `${what}: no Login button on the sign-in page`).toHaveCount(0);
        await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
        await themed(page, "dark", what);
        await noSideScroll(page, what, width);
        const { offenders, allowed } = await whiteBackgrounds(page);
        expect.soft(offenders, `${what}: no white background`).toEqual([]);
        // A viewer has no Quick actions pill.
        expect.soft(allowed, `${what}: no Quick actions pill for a viewer`).toBe(0);
        await shot(page, `sign-in-dark-${width}`);
      }
    } finally {
      await page.setViewportSize({ width: 1280, height: 800 });
      await resetTheme(page);
    }
  });
});

test("TikTok's swatch on 2.2 is near-black in light and a light grey in dark", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/digital-performance");
  /** The page's own colour for TikTok's class (2.2's chart and legend use PLATFORM_BG), drawn inside 2.2's main. */
  const tiktok = async () => rgbOf(page, await page.evaluate((cls) => {
    const s = document.createElement("span");
    s.className = cls;
    s.style.cssText = "display:block;width:12px;height:12px";
    document.querySelector("main")!.append(s);
    const bg = getComputedStyle(s).backgroundColor;
    s.remove();
    return bg;
  }, PLATFORM_BG.TikTok));
  try {
    await pageReady(page, withData("dg-card-spend")(page), "2.2 light");
    await themed(page, "light", "2.2 light");
    // Positive control: in light it is the near-black.
    expect(Math.max(...(await tiktok())), "light: near-black").toBeLessThan(80);
    await storeTheme(page, "dark");
    await page.reload();
    await pageReady(page, withData("dg-card-spend")(page), "2.2 dark");
    await themed(page, "dark", "2.2 dark");
    expect(Math.min(...(await tiktok())), "dark: a light grey, not near-black").toBeGreaterThan(180);
  } finally {
    await resetTheme(page);
  }
});
