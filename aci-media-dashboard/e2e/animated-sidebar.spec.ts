import { test, expect, type Page } from "@playwright/test";
import { PRD_SECTIONS } from "../src/components/shell/nav-items";

// The animated sidebar: folds to a 68px icon rail (top-bar button, Ctrl+B), remembered per browser, a phone drawer.

const sidebar = (page: Page) => page.locator('[data-slot="sidebar"]');
const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });
const content = (page: Page) => page.locator('[data-slot="sidebar-wrapper"] > main');
const width = (page: Page) => sidebar(page).evaluate((el) => Math.round(el.getBoundingClientRect().width));
/** The sidebar's width one animation frame after now. */
const widthNextFrame = (page: Page) =>
  sidebar(page).evaluate((el) => new Promise<number>((r) => requestAnimationFrame(() => r(Math.round(el.getBoundingClientRect().width)))));
const stored = (page: Page) => page.evaluate(() => localStorage.getItem("aci-sidebar"));
/**
 * Ready for a sidebar click: the page's streamed content has been revealed and hydrated, which the app marks with
 * `data-sidebar-ready` on <html>. The app ignores sidebar changes before then, as it ignores a click before hydration
 * (see stream-settled.ts).
 */
const ready = (page: Page) => expect(page.locator("html")).toHaveAttribute("data-sidebar-ready", "", { timeout: 30_000 });

test.describe("desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("folds to the rail, stays folded after a reload, Ctrl+B and a group icon unfold it, links navigate client-side", async ({ page }) => {
    const mismatches: string[] = [];
    page.on("console", (m) => { if (/hydrated but some attributes|hydration (failed|mismatch)/i.test(m.text())) mismatches.push(m.text().slice(0, 300)); });
    await page.goto("/");
    await ready(page);

    await test.step("1. the top-bar button folds the sidebar to the 68px rail", async () => {
      expect(await width(page)).toBe(256);
      const before = (await content(page).boundingBox())!.x;
      const collapse = page.getByRole("button", { name: "Collapse sidebar", exact: true });
      await expect(collapse).toHaveAttribute("aria-expanded", "true");
      await collapse.click();
      // Positive control for step 7: without reduced motion the width is still on its way one frame later.
      expect(await widthNextFrame(page), "animated, not instant").toBeGreaterThan(68);
      await expect.poll(() => width(page), { message: "the spring settles at the rail width" }).toBe(68);
      for (const s of PRD_SECTIONS) {
        const role = s.pages.length === 1 ? "link" : "button";
        await expect(nav(page).getByRole(role, { name: s.label, exact: true }), `rail: ${s.label}`).toBeVisible();
      }
      await expect(page.getByText("Consumer Brands", { exact: true })).toBeHidden();
      expect((await content(page).boundingBox())!.x, "the page moved left").toBeLessThan(before);
      const expand = page.getByRole("button", { name: "Expand sidebar", exact: true });
      await expect(expand).toHaveAttribute("aria-expanded", "false");
      await expect(expand).toHaveAttribute("title", /Ctrl\+B/);
      expect(await stored(page)).toBe("collapsed");
    });

    await test.step("2. a reload paints the rail from the first frame and keeps it", async () => {
      // Record the sidebar's width (and the boot attribute) on every frame from the very start of the new document.
      // Frames only render once the stylesheets have loaded, so each entry is a painted frame.
      await page.addInitScript(() => {
        const seen: [number, string | null][] = [];
        (window as unknown as { __frames: typeof seen }).__frames = seen;
        const tick = () => {
          const el = document.querySelector('[data-slot="sidebar"]');
          const w = el ? Math.round(el.getBoundingClientRect().width) : 0;
          if (w > 0) seen.push([w, document.documentElement.getAttribute("data-sidebar-boot")]);
          if (seen.length < 120) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await page.reload({ waitUntil: "domcontentloaded" });
      // Before waiting for idle: the boot script has already marked the page, and the sidebar is the rail.
      await expect.poll(() => page.evaluate(() => (window as unknown as { __frames: unknown[] }).__frames.length)).toBeGreaterThan(0);
      expect(await width(page)).toBe(68);
      // Still before the shell has synced: the rail already looks folded (no clipped expanded content), icons in place.
      expect(await page.locator("html").getAttribute("data-sidebar-ready"), "checked before settle").toBeNull();
      await expect(page.getByRole("link", { name: "ACI Media home" }).getByText("Consumer Brands")).toBeHidden();
      await expect(nav(page).getByText("Campaign Performance", { exact: true })).toBeHidden();
      const iconX = () => nav(page).locator("a, button").first().locator("span[aria-hidden=true]").first().evaluate((e) => Math.round(e.getBoundingClientRect().x));
      const bootX = await iconX();
      await ready(page);
      // The shell syncs the stored state, then hands the width back to React.
      await expect(page.locator("html")).not.toHaveAttribute("data-sidebar-boot", /.*/);
      await page.waitForTimeout(500);
      expect(await width(page)).toBe(68);
      const frames = await page.evaluate(() => (window as unknown as { __frames: [number, string | null][] }).__frames);
      expect(Math.abs((await iconX()) - bootX), "first nav icon does not move at settle").toBeLessThanOrEqual(1);
      expect(frames[0], "the first painted frame: the boot rule is on and the sidebar is the rail").toEqual([68, "collapsed"]);
      expect(new Set(frames.map(([w]) => w)), "every painted frame shows the rail").toEqual(new Set([68]));
      expect(await stored(page)).toBe("collapsed");
      // The fold was applied after the streamed content settled: no content left behind as a hidden copy, and the
      // rail's own attributes (not the server's expanded ones) are on the page.
      expect(await page.locator('body > div[hidden][id^="S:"]').count(), "no orphaned streamed segment").toBe(0);
      await expect(nav(page).getByRole("button", { name: "Media Spend", exact: true })).toHaveAttribute("title", "Media Spend");
    });

    await test.step("3. Ctrl+B unfolds it (the first-paint rule no longer pins the width)", async () => {
      await page.keyboard.press("Control+B");
      await expect.poll(() => width(page)).toBe(256);
      expect(await stored(page)).toBe("expanded");
      await expect(page.getByText("Consumer Brands", { exact: true })).toBeVisible();
    });

    await test.step("4. in the rail, a group's icon unfolds the sidebar and opens the group", async () => {
      await page.keyboard.press("Control+B");
      await expect.poll(() => width(page)).toBe(68);
      await expect(nav(page).getByRole("link", { name: "Monthly Activity Calendar", exact: true })).toHaveCount(0);
      await nav(page).getByRole("button", { name: "Media Spend", exact: true }).click();
      await expect.poll(() => width(page)).toBe(256);
      await expect(nav(page).getByRole("button", { name: /Media Spend$/ })).toHaveAttribute("aria-expanded", "true");
      await expect(nav(page).getByRole("link", { name: "Monthly Activity Calendar", exact: true })).toBeVisible();
      expect(await stored(page)).toBe("expanded");
    });

    await test.step("5. a page link navigates client-side and is marked current", async () => {
      await page.evaluate(() => { (window as unknown as { __marker: number }).__marker = 42; });
      const link = nav(page).getByRole("link", { name: "Monthly Activity Calendar", exact: true });
      await link.click();
      await expect(page).toHaveURL(/\/calendar$/);
      await expect(link).toHaveAttribute("aria-current", "page");
      expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker), "no full reload").toBe(42);
    });

    expect(mismatches, "React reported no hydration mismatch").toEqual([]);
  });

  test("7. with reduced motion the fold completes within one frame", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await ready(page);
    expect(await width(page)).toBe(256);
    await page.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
    expect(await widthNextFrame(page)).toBe(68);
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("6. the Menu drawer: nav and theme switch, Escape returns focus, a link closes it, no sideways scroll", async ({ page }) => {
    await page.goto("/");
    await expect(sidebar(page)).toBeHidden();
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await expect(drawer).toBeHidden();

    await ready(page);
    // One click, no retry: it must open the drawer the first time (a request made before settle is queued, not dropped).
    await menu.click();
    await expect(drawer).toBeVisible({ timeout: 5_000 });
    await expect(drawer.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(drawer.getByRole("button", { name: /^(Dark|Light) mode$/ })).toBeVisible();
    await expect.poll(() => drawer.evaluate((d) => d.contains(document.activeElement)), "focus moves into the drawer").toBe(true);
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(menu).toBeFocused();

    await menu.click();
    await expect(drawer).toBeVisible();
    await drawer.getByRole("button", { name: /Billing & Statement$/ }).click();
    await drawer.getByRole("link", { name: "Billing Overview", exact: true }).click();
    await expect(page).toHaveURL(/\/billing\/overview$/);
    await expect(drawer).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
});
