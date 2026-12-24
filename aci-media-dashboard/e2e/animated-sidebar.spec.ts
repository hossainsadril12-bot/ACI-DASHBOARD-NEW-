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
/**
 * Holds the page before it settles, deterministically: the app settles in an idle callback (stream-settled.ts), so
 * idle callbacks are held from the start of every document until `releaseSettle`. Hydration is not held.
 */
const holdSettle = (page: Page) =>
  page.addInitScript(() => {
    const real = window.requestIdleCallback.bind(window);
    const held: [IdleRequestCallback, IdleRequestOptions | undefined][] = [];
    let open = false;
    window.requestIdleCallback = (callback, options) => {
      if (open) return real(callback, options);
      held.push([callback, options]);
      return 0;
    };
    (window as unknown as { __releaseSettle: () => void }).__releaseSettle = () => {
      open = true;
      for (const [callback, options] of held.splice(0)) real(callback, options);
    };
  });
const releaseSettle = (page: Page) => page.evaluate(() => (window as unknown as { __releaseSettle: () => void }).__releaseSettle());
/** Waits until React has hydrated `selector` (its props are on the element), so a click reaches the app. */
const hydrated = (page: Page, selector: string) =>
  page.waitForFunction((sel) => {
    const el = document.querySelector(sel);
    return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
  }, selector);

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
      await holdSettle(page);
      await page.reload({ waitUntil: "domcontentloaded" });
      // Computed styles need the stylesheets in; they are what the first frame paints with.
      await page.waitForFunction(() => [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].every((l) => l.sheet));
      // One synchronous look at the page before it settles (settle is held, so this cannot race it): the boot rule is
      // on, the shell has not synced, and the rail already looks folded (no clipped expanded content).
      const boot = await page.evaluate(() => {
        const aside = document.querySelector('[data-slot="sidebar"]')!;
        const look = (sel: string) => {
          const el = aside.querySelector(sel);
          if (!el) return "missing";
          const cs = getComputedStyle(el);
          return cs.display === "none" || cs.visibility === "hidden" ? "hidden" : "shown (display " + cs.display + ")";
        };
        // Labels stay in the accessibility tree (they name the rail's rows), so the boot rule clips them to a 1px box
        // instead of removing them.
        const clipped = (sel: string) => {
          const el = aside.querySelector(sel);
          if (!el) return "missing";
          const cs = getComputedStyle(el);
          if (cs.display === "none") return "display none (no accessible name)";
          const r = el.getBoundingClientRect();
          return r.width <= 1 && r.height <= 1 && cs.overflow === "hidden" ? "visually hidden" : `shown (${Math.round(r.width)}x${Math.round(r.height)})`;
        };
        const icon = aside.querySelector('nav[aria-label="Main"] :is(a, button) svg');
        return {
          ready: document.documentElement.getAttribute("data-sidebar-ready"),
          boot: document.documentElement.getAttribute("data-sidebar-boot"),
          width: Math.round(aside.getBoundingClientRect().width),
          brand: look('[data-slot="sidebar-brand-text"]'),
          label: clipped('[data-slot="sidebar-menu-label"]'),
          chevron: look('[data-slot="sidebar-menu-chevron"]'),
          footer: look('[data-slot="sidebar-footer"]'),
          iconX: icon ? Math.round(icon.getBoundingClientRect().x) : null,
        };
      });
      expect(boot, "before settle: the rail look from the boot rule alone").toEqual({
        ready: null,
        boot: "collapsed",
        width: 68,
        brand: "hidden",
        label: "visually hidden",
        chevron: "hidden",
        footer: "hidden",
        iconX: expect.any(Number),
      });
      // Still before settle: the rail's rows keep their names (the labels are clipped, not removed).
      await expect(nav(page).locator("a").first(), "first row named before settle").toHaveAccessibleName(/Home/);
      await expect(nav(page).locator("button").first(), "first section button named before settle").toHaveAccessibleName(/Campaign Performance/);
      expect(await page.locator("html").getAttribute("data-sidebar-ready"), "still before settle").toBeNull();
      await releaseSettle(page);
      await ready(page);
      // The shell syncs the stored state, then hands the width back to React.
      await expect(page.locator("html")).not.toHaveAttribute("data-sidebar-boot", /.*/);
      await page.waitForTimeout(500);
      expect(await width(page)).toBe(68);
      const frames = await page.evaluate(() => (window as unknown as { __frames: [number, string | null][] }).__frames);
      const iconX = await nav(page).locator(":is(a, button) svg").first().evaluate((e) => Math.round(e.getBoundingClientRect().x));
      expect(Math.abs(iconX - boot.iconX!), "first nav icon does not move at settle").toBeLessThanOrEqual(1);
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

  test("a toggle made before the page settles acts on what is on screen", async ({ page }) => {
    const desktopToggle = 'button[data-slot="sidebar-trigger"][title*="Ctrl+B"]';
    await page.goto("/");
    await ready(page);
    await page.evaluate(() => localStorage.setItem("aci-sidebar", "collapsed"));
    await holdSettle(page);

    await test.step("remembered fold: the rail says Expand, and a click before settle expands it", async () => {
      await page.reload({ waitUntil: "domcontentloaded" });
      await hydrated(page, desktopToggle);
      const expand = page.getByRole("button", { name: "Expand sidebar", exact: true });
      await expect(expand, "named after what is on screen before settle").toHaveAttribute("aria-expanded", "false");
      expect(await page.locator("html").getAttribute("data-sidebar-ready"), "still before settle").toBeNull();
      await expand.click();
      await releaseSettle(page);
      await ready(page);
      await expect.poll(() => width(page)).toBe(256);
      expect(await stored(page)).toBe("expanded");
      await expect(page.getByRole("button", { name: "Collapse sidebar", exact: true })).toHaveAttribute("aria-expanded", "true");
    });

    await test.step("expanded: a click before settle folds it, instantly (no spring under the first-paint rule)", async () => {
      await page.reload({ waitUntil: "domcontentloaded" });
      await hydrated(page, desktopToggle);
      await page.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
      // Record every frame's width from the release on. Looked up on each frame: the menu streams in, so the sidebar on
      // screen now can still be the fallback one, which the person's own replaces.
      await page.evaluate(() => {
        const seen: number[] = [];
        (window as unknown as { __w: number[] }).__w = seen;
        const tick = () => {
          seen.push(Math.round(document.querySelector('[data-slot="sidebar"]')!.getBoundingClientRect().width));
          if (seen.length < 40) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await releaseSettle(page);
      await ready(page);
      await expect.poll(() => page.evaluate(() => (window as unknown as { __w: number[] }).__w.length)).toBe(40);
      const widths = await page.evaluate(() => (window as unknown as { __w: number[] }).__w);
      expect(widths[0], "still expanded when the recording starts").toBe(256);
      expect(widths.filter((w) => w !== 68 && w !== 256), "no in-between widths").toEqual([]);
      expect(widths.at(-1)).toBe(68);
      expect(await stored(page)).toBe("collapsed");
    });
  });

  test("hover: one highlight glides down the whole list (open group included) without blinking, and fades out on leave", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const menu = nav(page).locator('[data-slot="sidebar-menu"]').first();
    const pill = menu.locator(':scope > [role="presentation"]');
    const frame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
    // An open group, so the sweep also crosses its sub-page rows.
    await nav(page).getByRole("button", { name: /Media Spend$/ }).click();
    await expect(nav(page).getByRole("link", { name: "Monthly Activity Calendar", exact: true })).toBeVisible();
    await page.mouse.move(900, 450);
    await page.waitForTimeout(600);

    const rows = menu.locator(":is(a, button)");
    const first = (await rows.first().boundingBox())!;
    const last = (await rows.last().boundingBox())!;
    const x = first.x + 120;
    // Record the highlight's opacity on every frame, from before the pointer arrives.
    await pill.evaluate((el) => {
      const seen: number[] = [];
      const w = window as unknown as { __op: number[]; __opStop: boolean };
      w.__op = seen;
      w.__opStop = false;
      const tick = () => {
        seen.push(parseFloat(getComputedStyle(el).opacity));
        if (!w.__opStop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    // A slow sweep, 2 px per frame, from the first row to the last: it crosses every 2 px gap between rows.
    for (let y = first.y + 4; y <= last.y + last.height - 4; y += 2) {
      await page.mouse.move(x, y);
      await frame();
    }
    await frame();
    const seen = await page.evaluate(() => (window as unknown as { __op: number[] }).__op.slice());
    const shown = seen.findIndex((o) => o >= 0.95);
    expect(shown, "the highlight appeared").toBeGreaterThanOrEqual(0);
    const dips = seen.slice(shown).filter((o) => o < 0.95);
    expect(dips, `no frame dims the highlight after it appears (${seen.length - shown} frames)`).toEqual([]);

    await test.step("only the highlight paints: a hovered row (top row and sub-page row) has no background of its own", async () => {
      const own = (name: string) =>
        nav(page).getByRole("link", { name, exact: true }).evaluate((el) => getComputedStyle(el).backgroundColor);
      await rows.last().hover();
      await page.waitForTimeout(300);
      expect(await rows.last().evaluate((el) => getComputedStyle(el).backgroundColor), "last row").toBe("rgba(0, 0, 0, 0)");
      await nav(page).getByRole("link", { name: "Monthly Activity Calendar", exact: true }).hover();
      await page.waitForTimeout(300);
      expect(await own("Monthly Activity Calendar"), "sub-page row").toBe("rgba(0, 0, 0, 0)");
      expect(parseFloat(await pill.evaluate((el) => getComputedStyle(el).opacity)), "the highlight is on it").toBeGreaterThanOrEqual(0.95);
    });

    await test.step("leaving the list fades the highlight out", async () => {
      await page.mouse.move(900, 450);
      await expect.poll(() => pill.evaluate((el) => parseFloat(getComputedStyle(el).opacity))).toBe(0);
      await page.evaluate(() => { (window as unknown as { __opStop: boolean }).__opStop = true; });
    });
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

  test("Menu tapped before the page settles opens the drawer at settle and saves no fold", async ({ page }) => {
    await holdSettle(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await hydrated(page, 'button[data-slot="sidebar-trigger"][aria-label="Menu"]');
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    await expect(menu, "the drawer is closed, so Menu says so before settle").toHaveAttribute("aria-expanded", "false");
    await menu.click();
    expect(await page.locator("html").getAttribute("data-sidebar-ready"), "tapped before settle").toBeNull();
    await releaseSettle(page);
    await ready(page);
    await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    expect(await stored(page), "a phone tap is not a desktop fold").toBeNull();
  });

  test("the drawer keeps focus inside: Tab from the last control wraps to the first, Shift+Tab back", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(drawer).toBeVisible();
    const inside = () => drawer.evaluate((d) => d.contains(document.activeElement));
    await expect.poll(inside, "focus moves into the drawer").toBe(true);
    const first = drawer.getByRole("link", { name: "ACI Media home", exact: true });
    const last = drawer.getByRole("button", { name: /^(Dark|Light) mode$/ });
    await expect(first, "the first control has focus on open").toBeFocused();

    await last.focus();
    await page.keyboard.press("Tab");
    await expect(first, "Tab from the last control wraps to the first").toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(last, "Shift+Tab from the first control wraps to the last").toBeFocused();

    // A full lap each way: focus never leaves the dialog and never lands on a hidden control.
    for (const key of ["Tab", "Shift+Tab"]) {
      for (let i = 0; i < 25; i++) {
        await page.keyboard.press(key);
        const where = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          const d = document.querySelector('[role="dialog"][aria-label="Menu"]');
          return { inside: !!el && !!d?.contains(el), visible: !!el && el.getClientRects().length > 0 };
        });
        expect(where, `${key} #${i + 1}`).toEqual({ inside: true, visible: true });
      }
    }
  });

  test("Escape in the drawer's Quick actions menu closes the menu only; a second Escape closes the drawer", async ({ page }) => {
    await page.goto("/");
    await ready(page);
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(drawer).toBeVisible();
    await drawer.getByRole("button", { name: /Quick actions/ }).click();
    const item = page.getByRole("menuitem", { name: "New campaign" });
    await expect(item).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(item).toBeHidden();
    // Give a wrongly bubbled Escape time to close the drawer (its slide-out would start at once).
    await page.waitForTimeout(400);
    await expect(drawer, "the drawer stays open").toBeVisible();
    await expect.poll(() => drawer.evaluate((d) => d.contains(document.activeElement)), "focus is back in the drawer").toBe(true);
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
  });
});
