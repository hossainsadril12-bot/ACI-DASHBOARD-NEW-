import { expect, test, type Page } from "@playwright/test";
import { hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { getActiveData } from "../src/store/datasets";
import { fileOf, publishBtn, uploadToCard } from "./helpers";
import { withE2eStore } from "./ooh-helpers";

// Guards the spacing and alignment rules (docs/spine/specs/2026-12-08-spacing-alignment-design.md) on every page.
//
// Each page has floors: the fewest header controls and card grids (1280 wide), labelled header selects and multi-column
// card grids (375 wide) it renders when this spec runs on its own. Every check asserts its count reaches the floor, so the
// guard cannot pass by measuring nothing. Each page has at least one non-zero floor.
// /competitors and /settings are not listed: their page header has no actions row and they have no card grid in any
// state, so there is nothing for the guard to measure there.
type Floors = { path: string; controls: number; grids: number; labels: number; phoneGrids: number };
const PAGES: Floors[] = [
  { path: "/", controls: 2, grids: 0, labels: 0, phoneGrids: 0 },
  { path: "/atl", controls: 2, grids: 1, labels: 0, phoneGrids: 1 },
  { path: "/digital-performance", controls: 1, grids: 0, labels: 0, phoneGrids: 0 },
  { path: "/ooh", controls: 2, grids: 1, labels: 0, phoneGrids: 1 },
  { path: "/influencer", controls: 1, grids: 0, labels: 0, phoneGrids: 0 },
  { path: "/calendar", controls: 3, grids: 1, labels: 0, phoneGrids: 1 },
  { path: "/fy-spend", controls: 1, grids: 0, labels: 0, phoneGrids: 0 },
  // The channel pages need his Channel Cost file, which beforeAll publishes when the store has none.
  { path: "/channel/electronic", controls: 2, grids: 1, labels: 0, phoneGrids: 1 },
  { path: "/channel/digital", controls: 2, grids: 1, labels: 0, phoneGrids: 1 },
  { path: "/channel/press-radio", controls: 2, grids: 1, labels: 0, phoneGrids: 1 },
  { path: "/billing/overview", controls: 4, grids: 1, labels: 1, phoneGrids: 1 },
  { path: "/billing/vendors", controls: 5, grids: 1, labels: 2, phoneGrids: 1 },
  { path: "/billing/sheet", controls: 4, grids: 0, labels: 1, phoneGrids: 0 },
  { path: "/billing/ooh", controls: 1, grids: 0, labels: 0, phoneGrids: 0 },
  { path: "/data-entry", controls: 1, grids: 1, labels: 0, phoneGrids: 0 },
  { path: "/businesses", controls: 1, grids: 0, labels: 0, phoneGrids: 0 },
];

const CHANNEL_FILE = "Channel_Cost_26-27_Nov26_Updated_V5_11.11.26.xlsx";

// A segmented control counts once (its track), so floors are per control, not per item.
// The channel pages show their header controls only with data, so his Channel Cost file is published through the
// Channel card when the e2e temp store has none. Without the client files the guard cannot reach its floors, so it fails.
test.beforeAll(async ({ browser }, testInfo) => {
  if (await withE2eStore((store) => getActiveData(store, "channel"))) return;
  if (!hasClientFiles) throw new Error("The layout guard needs the client files to publish the Channel Cost file.");
  test.setTimeout(120_000);
  const admin = await browser.newContext({ baseURL: testInfo.project.use.baseURL, storageState: testInfo.project.use.storageState });
  try {
    const page = await admin.newPage();
    const dialog = await uploadToCard(page, "channel", [fileOf(CHANNEL_FILE)]);
    await expect(dialog.getByTestId("preview-row").getByText("Ready", { exact: true })).toBeVisible();
    await publishBtn(page).click();
    await expect(page.getByText(/^Published 1 file/)).toBeVisible();
  } finally {
    await admin.close();
  }
});

/** Header-row controls: visible buttons, selects, inputs and links in the page-actions row, with their boxes. */
async function headerControls(page: Page) {
  return page.locator('[data-slot="page-actions"]').evaluateAll((rows) =>
    rows.flatMap((row) =>
      [...row.querySelectorAll<HTMLElement>("button, select, input:not([type=hidden]), a")]
        .filter((el) => el.offsetParent !== null && !el.closest("[role=menu]"))
        // A FormSelect (base-ui Select) keeps its form value in a 1px aria-hidden input beside its trigger: not a control.
        .filter((el) => !(el.matches("input") && el.getAttribute("aria-hidden") === "true" && el.tabIndex === -1))
        // A control inside another measured control is skipped.
        .filter((el) => !el.parentElement?.closest("button, a"))
        // A segmented control is 40px as a whole (3px padded track, 32px items), so its track is measured.
        // Only the segmented control (SegmentedLinks nav / SegmentedButtons role=group, both aria-labelled) is promoted.
        .map((el) => (el.parentElement?.matches("nav[aria-label], [role=group][aria-label]") ? el.parentElement : el))
        .filter((el, i, all) => all.indexOf(el) === i)
        .map((el) => {
          const r = el.getBoundingClientRect();
          const isTrack = el.matches("nav[aria-label], [role=group][aria-label]");
          // The track has an explicit h-10, so its items are measured too: 32px tall and inside the 3px padding.
          const items = isTrack
            ? [...el.children].filter((c) => c.matches("a, button")).map((c) => {
                const ir = c.getBoundingClientRect();
                return { name: (c.textContent ?? "").trim().slice(0, 30), top: ir.top, bottom: ir.bottom, height: ir.height };
              })
            : [];
          return { name: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30), top: r.top, bottom: r.bottom, height: r.height, items };
        }),
    ),
  );
}

test.describe("layout at 1280 x 800", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const { path, controls: controlFloor, grids: gridFloor } of PAGES) {
    test(`${path}: header controls are 40px and bottom-aligned; card grids use 24px`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");

      // No stable gutter since 13 Dec: on a short page it left the top bar 15 px short of the right edge (owner).
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollbarGutter)).toBe("auto");

      const controls = await headerControls(page);
      expect(controls.length, `${path} header controls measured`).toBeGreaterThanOrEqual(controlFloor);
      for (const c of controls) expect(Math.abs(c.height - 40), `${path} "${c.name}" is ${c.height}px tall`).toBeLessThanOrEqual(1);
      // Segmented items are 32px and sit inside the track's 3px padding (1px tolerance).
      for (const c of controls) {
        for (const it of c.items) {
          expect(Math.abs(it.height - 32), `${path} "${c.name}" item "${it.name}" is ${it.height}px tall`).toBeLessThanOrEqual(1);
          expect(it.top, `${path} "${c.name}" item "${it.name}" top`).toBeGreaterThanOrEqual(c.top + 3 - 1);
          expect(it.bottom, `${path} "${c.name}" item "${it.name}" bottom`).toBeLessThanOrEqual(c.bottom - 3 + 1);
        }
      }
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
      expect(gaps.length, `${path} card grids measured`).toBeGreaterThanOrEqual(gridFloor);
      for (const g of gaps) expect(g).toEqual({ col: "24px", row: "24px" });
    });
  }
});

test.describe("layout at 375 x 812", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  for (const { path, labels: labelFloor, phoneGrids: gridFloor } of PAGES) {
    test(`${path}: no sideways scroll; labelled header fields are full width`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");

      const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
      expect(scroll, `${path} scrolls sideways`).toBeLessThanOrEqual(client);

      // Header fields are FormSelects since 9 Dec: a label wrapping the base-ui trigger, not a native select.
      const fields = await page.locator('[data-slot="page-actions"] label:has([data-slot="select-trigger"])').evaluateAll((labels) =>
        labels.filter((l) => (l as HTMLElement).offsetParent !== null).map((l) => {
          const actions = l.closest('[data-slot="page-actions"]')!.getBoundingClientRect();
          return { label: l.getBoundingClientRect().width, row: actions.width };
        }),
      );
      expect(fields.length, `${path} labelled header fields measured`).toBeGreaterThanOrEqual(labelFloor);
      for (const f of fields) expect(Math.abs(f.label - f.row), `${path} label is ${f.label}px in a ${f.row}px row`).toBeLessThanOrEqual(1);

      const gaps = await page.locator("[data-card-grid]").evaluateAll((grids) =>
        grids.filter((g) => getComputedStyle(g).gridTemplateColumns.split(" ").length > 1).map((g) => getComputedStyle(g).columnGap),
      );
      expect(gaps.length, `${path} multi-column card grids measured`).toBeGreaterThanOrEqual(gridFloor);
      for (const g of gaps) expect(g).toBe("12px");
    });
  }
});
