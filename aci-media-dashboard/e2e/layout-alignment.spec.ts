import { expect, test, type Page } from "@playwright/test";

// Guards the spacing and alignment rules (docs/spine/specs/2026-12-08-spacing-alignment-design.md) on every page.
const PAGES = [
  "/", "/atl", "/digital-performance", "/ooh", "/influencer", "/calendar", "/fy-spend",
  "/channel/electronic", "/channel/digital", "/channel/press-radio",
  "/billing/overview", "/billing/vendors", "/billing/sheet", "/billing/ooh",
  "/data-entry", "/businesses", "/competitors", "/settings",
];

/** Header-row controls: visible buttons, selects, inputs and links in the page-actions row, with their boxes. */
async function headerControls(page: Page) {
  return page.locator('[data-slot="page-actions"]').evaluateAll((rows) =>
    rows.flatMap((row) =>
      [...row.querySelectorAll<HTMLElement>("button, select, input:not([type=hidden]), a")]
        .filter((el) => el.offsetParent !== null && !el.closest("[role=menu]"))
        // A segmented group's items are measured, not the group; a control inside another measured control is skipped.
        .filter((el) => !el.parentElement?.closest("button, a"))
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { name: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30), top: r.top, bottom: r.bottom, height: r.height };
        }),
    ),
  );
}

test.describe("layout at 1280 x 800", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const path of PAGES) {
    test(`${path}: header controls are 40px and bottom-aligned; card grids use 24px`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");

      expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollbarGutter)).toBe("stable");

      const controls = await headerControls(page);
      for (const c of controls) expect(Math.abs(c.height - 40), `${path} "${c.name}" is ${c.height}px tall`).toBeLessThanOrEqual(1);
      // Controls that share a line (overlapping vertically) end on the same bottom edge.
      for (const a of controls) {
        for (const b of controls) {
          if (a.top < b.bottom && b.top < a.bottom) {
            expect(Math.abs(a.bottom - b.bottom), `${path} "${a.name}" vs "${b.name}"`).toBeLessThanOrEqual(1);
          }
        }
      }

      const gaps = await page.locator("[data-card-grid]").evaluateAll((grids) =>
        grids.map((g) => ({ col: getComputedStyle(g).columnGap, row: getComputedStyle(g).rowGap })),
      );
      for (const g of gaps) expect(g).toEqual({ col: "24px", row: "24px" });
    });
  }
});

test.describe("layout at 375 x 812", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  for (const path of PAGES) {
    test(`${path}: no sideways scroll; labelled header fields are full width`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");

      const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
      expect(scroll, `${path} scrolls sideways`).toBeLessThanOrEqual(client);

      const fields = await page.locator('[data-slot="page-actions"] label:has(select)').evaluateAll((labels) =>
        labels.filter((l) => (l as HTMLElement).offsetParent !== null).map((l) => {
          const actions = l.closest('[data-slot="page-actions"]')!.getBoundingClientRect();
          return { label: l.getBoundingClientRect().width, row: actions.width };
        }),
      );
      for (const f of fields) expect(Math.abs(f.label - f.row)).toBeLessThanOrEqual(1);

      const gaps = await page.locator("[data-card-grid]").evaluateAll((grids) =>
        grids.filter((g) => getComputedStyle(g).gridTemplateColumns.split(" ").length > 1).map((g) => getComputedStyle(g).columnGap),
      );
      for (const g of gaps) expect(g).toBe("12px");
    });
  }
});
