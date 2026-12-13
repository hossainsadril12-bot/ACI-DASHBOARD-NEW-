import { test, expect, type Locator, type Page } from "@playwright/test";
import { hasClientFiles } from "../src/lib/ingest/test-workbooks";
import { addAtlCategory, fileOf, publishBtn, uploadToCard } from "./helpers";

// Page motion and premium hover (spec docs/spine/specs/2026-12-09-page-motion-design.md, Proof), sampled on every
// animation frame as in animated-sidebar.spec.ts: pages appear (and replay), the table row highlight glides without
// blinking and skips rows it never takes, menu highlights glide from the keyboard, segmented markers slide one group at
// a time, and a linked card lifts only without reduced motion. Seeds Savlon Soap's ATL file for a long table with a
// total row, as table-search.spec.ts does; only the table checks depend on it (a serial group), the others stand alone.
test.use({ viewport: { width: 1440, height: 900 }, actionTimeout: 20_000, navigationTimeout: 60_000 });

const SAVLON = "atl/1._2026_Dash_Board_-_Savlon_Soap_-_Oct26.xlsx";
type Box = { x: number; y: number; width: number; height: number };
type Win = Window & Record<string, unknown>;

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });
/** The page's streamed content is revealed and hydrated (the app marks it on <html>), so a click reaches the app. */
const ready = (page: Page) => expect(page.locator("html")).toHaveAttribute("data-sidebar-ready", "", { timeout: 30_000 });
const frame = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
const rect = (l: Locator): Promise<Box> =>
  l.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
const opacity = (l: Locator) => l.evaluate((el) => parseFloat(getComputedStyle(el).opacity));
const near = (a: number, b: number, tol = 1) => Math.abs(a - b) <= tol;

// --- Page blocks: the page-enter motion on `[data-page-enter]`'s blocks, recorded on every frame -------------------

/**
 * Starts a frame sampler over the page blocks (`[data-page-enter] > :not(div)` and `[data-page-enter] > div > *`) that
 * are on screen. Per block it keeps the time it was first seen and the time its computed opacity first reached 1; per
 * frame the lowest block opacity and the page heading. A loading skeleton's block runs its own pulse, not page-enter,
 * and is left out.
 */
const startBlocks = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as Win;
    const first = new Map<Element, number>();
    const done = new Map<Element, number>();
    const frames: { min: number; head: string }[] = [];
    w.__blocks = { first, done, frames };
    w.__blocksStop = false;
    const tick = (t: number) => {
      let min = 1;
      for (const el of document.querySelectorAll("[data-page-enter] > :not(div), [data-page-enter] > div > *")) {
        if (!el.checkVisibility()) continue;
        const cs = getComputedStyle(el);
        if (cs.animationName !== "none" && cs.animationName !== "page-enter") continue;
        const o = parseFloat(cs.opacity);
        if (!first.has(el)) first.set(el, t);
        if (o >= 1 && !done.has(el)) done.set(el, t);
        min = Math.min(min, o);
      }
      const h1 = [...document.querySelectorAll("[data-page-enter] h1")].find((h) => h.checkVisibility());
      frames.push({ min, head: h1?.textContent?.trim() ?? "" });
      if (!w.__blocksStop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

/** Stops the sampler. `slow`: blocks still on screen that took over 600 ms (or never) to reach opacity 1. */
const readBlocks = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as Win;
    w.__blocksStop = true;
    const { first, done, frames } = w.__blocks as { first: Map<Element, number>; done: Map<Element, number>; frames: { min: number; head: string }[] };
    const slow: string[] = [];
    let worst = 0;
    for (const [el, seen] of first) {
      const at = done.get(el);
      if (at === undefined) {
        // A block that left (a fallback replaced by the content) need not finish; one still on screen must.
        if (el.isConnected && el.checkVisibility()) slow.push(`${el.tagName.toLowerCase()} never reached 1 (opacity ${getComputedStyle(el).opacity})`);
        continue;
      }
      worst = Math.max(worst, at - seen);
      if (at - seen > 600) slow.push(`${el.tagName.toLowerCase()} took ${Math.round(at - seen)} ms`);
    }
    return { frames, slow, worst: Math.round(worst), blocks: first.size };
  });

/** The lowest computed opacity of the page blocks on screen now. */
const blocksNow = (page: Page) =>
  page.evaluate(() => Math.min(1, ...[...document.querySelectorAll("[data-page-enter] > :not(div), [data-page-enter] > div > *")]
    .filter((el) => el.checkVisibility() && ["none", "page-enter"].includes(getComputedStyle(el).animationName))
    .map((el) => parseFloat(getComputedStyle(el).opacity))));

/** Page blocks kept in the DOM but hidden (Next's Activity keeps a visited page hidden for Back). */
const hiddenBlocks = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll("[data-page-enter] > *")].filter((el) => !el.checkVisibility()).length);

/** From Home, a sidebar link to the calendar: a client-side navigation. */
const sidebarToCalendar = async (page: Page) => {
  await nav(page).getByRole("button", { name: /Media Spend$/ }).click();
  const link = nav(page).getByRole("link", { name: "Monthly Activity Calendar", exact: true });
  await expect(link).toBeVisible();
  await page.evaluate(() => { (window as unknown as Win).__marker = 42; });
  await link.click();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/calendar/i);
  expect(await page.evaluate(() => (window as unknown as Win).__marker), "no full reload").toBe(42);
};

test("1. after a sidebar navigation every page block reaches opacity 1 within 600 ms; Back to a kept page ends at 1", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await startBlocks(page);
  await sidebarToCalendar(page);
  await expect.poll(() => blocksNow(page), { message: "the calendar's blocks end at opacity 1" }).toBe(1);
  await page.waitForTimeout(700);
  const forward = await readBlocks(page);
  // Positive control: the motion is really there (a frame with a block below opacity 1).
  expect(forward.frames.some((f) => f.min < 1), "the blocks animated in").toBe(true);
  expect(forward.slow, `every block reached opacity 1 within 600 ms (slowest ${forward.worst} ms of ${forward.blocks})`).toEqual([]);

  // Precondition for the Back check: Next keeps Home in the DOM, hidden in Activity, while /calendar shows.
  const kept = await hiddenBlocks(page);
  expect(kept, "Home's page blocks are kept hidden (Activity) while on /calendar").toBeGreaterThan(0);
  test.info().annotations.push({ type: "home kept hidden", description: `${kept} hidden page blocks while on /calendar` });
  await startBlocks(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
  await expect.poll(() => blocksNow(page), { message: "Home's blocks end at opacity 1" }).toBe(1);
  await page.waitForTimeout(700);
  const back = await readBlocks(page);
  expect(back.slow, `after Back every block reaches opacity 1 (slowest ${back.worst} ms)`).toEqual([]);
  const replayed = back.frames.some((f) => f.head === "Home" && f.min < 1);
  test.info().annotations.push({ type: "back replay", description: replayed ? "the appear motion replayed on Back" : "no replay on Back (blocks shown at opacity 1)" });
  console.log(`[page-motion] home kept hidden: ${kept} blocks; Back replayed: ${replayed}; forward slowest ${forward.worst} ms, back slowest ${back.worst} ms`);
});

test("4. with reduced motion the page blocks are at opacity 1 on the first frame after navigation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await ready(page);
  await startBlocks(page);
  await sidebarToCalendar(page);
  await page.waitForTimeout(700);
  const { frames } = await readBlocks(page);
  const shown = frames.filter((f) => /calendar/i.test(f.head));
  expect(shown.length, "frames with the calendar on screen").toBeGreaterThan(5);
  expect(shown[0].min, "the first frame of the new page").toBe(1);
  expect(frames.filter((f) => f.min < 1), "no frame shows a block below opacity 1").toEqual([]);
});

// --- Content replacing its fallback: the page-enter script (components/shell/page-enter-script.ts) ------------------
// In next dev a client navigation is one request with no prefetch, so a loading fallback cannot be made to show from
// the test. These tests do what React does on the swap, in the real browser with the real CSS and the real script.

const EASE = "cubic-bezier(0.23, 1, 0.32, 1)";
/** A block's `page-enter` animation: its delay, whether its keyframes move it, its first keyframe's easing, its state. */
type Enter = { delay: number; transform: boolean; easing: string; state: string };
type Swapped = {
  /** Right after the swap, before the script's callback ran: what the CSS alone gave the clones. */
  before: { header: Enter[]; blocks: Enter[][] };
  /** After the script's callback, before any frame. */
  after: { header: Enter[]; blocks: Enter[][] };
  /** Every frame for 600 ms: the clone header's opacity, each clone block's opacity and its page-enter animations. */
  frames: { header: number; blocks: number[]; enter: Enter[][] }[];
};

/**
 * In one synchronous step, as React does when content replaces its fallback, deep clones of the visible page header
 * and body take the place of the originals (after a `pushState` to `address` first, when given). Then samples every
 * frame for 600 ms.
 */
const swapPage = (page: Page, address?: string) =>
  page.evaluate(async (to): Promise<Swapped> => {
    const box = document.querySelector("[data-page-enter]")!;
    const shown = (tag: string) => {
      const el = [...box.children].find((c) => c.tagName === tag && c.checkVisibility());
      if (!el) throw new Error(`no shown ${tag.toLowerCase()} in [data-page-enter]`);
      return el;
    };
    const read = (el: Element): Enter[] =>
      el.getAnimations().filter((a) => (a as CSSAnimation).animationName === "page-enter").map((a) => {
        const k = (a.effect as KeyframeEffect).getKeyframes();
        return { delay: Number(a.effect!.getTiming().delay), transform: k.some((f) => "transform" in f), easing: String(k[0]?.easing), state: a.playState };
      });
    const [header, body] = [shown("HEADER"), shown("DIV")];
    const [h, b] = [header.cloneNode(true) as Element, body.cloneNode(true) as Element];
    if (to) history.pushState(null, "", to);
    header.replaceWith(h);
    body.replaceWith(b);
    const blocks = [...b.children];
    const before = { header: read(h), blocks: blocks.map(read) };
    // The script's MutationObserver callback was queued by the swap, so it runs before this one.
    await new Promise<void>((r) => queueMicrotask(r));
    const after = { header: read(h), blocks: blocks.map(read) };
    const frames: Swapped["frames"] = [];
    const start = performance.now();
    await new Promise<void>((done) => {
      const tick = () => {
        frames.push({ header: parseFloat(getComputedStyle(h).opacity), blocks: blocks.map((el) => parseFloat(getComputedStyle(el).opacity)), enter: blocks.map(read) });
        if (performance.now() - start < 600) requestAnimationFrame(tick);
        else done();
      };
      requestAnimationFrame(tick);
    });
    return { before, after, frames };
  }, address);

/** The page is on screen and settled: every page block at opacity 1, no loading skeleton. */
const settled = async (page: Page) => {
  await ready(page);
  await expect(page.getByRole("status", { name: /^Loading/ })).toHaveCount(0);
  await expect.poll(() => blocksNow(page), { message: "every page block is at opacity 1" }).toBe(1);
};

/** The swap kept the page: the header never dims, the blocks fade in with no delay and no movement, all end at 1. */
const expectFadeOnce = (s: Swapped) => {
  // Precondition: the clones did get the appear from the CSS (with its stagger and movement), so something animated.
  expect(s.before.header.length, "the clone header got a page-enter animation").toBeGreaterThan(0);
  expect(s.before.blocks.length, "the page body has blocks").toBeGreaterThan(1);
  expect(s.before.blocks.every((b) => b.length > 0), "every clone block got a page-enter animation").toBe(true);
  expect(s.before.blocks.every((b) => b[0].delay > 0 && b[0].transform), "the CSS alone staggers and moves the blocks").toBe(true);
  expect(s.frames.length, "frames sampled").toBeGreaterThan(10);
  expect(Math.min(...s.frames.map((f) => f.header)), "the header never dims").toBeGreaterThanOrEqual(0.99);
  const all = [s.after.blocks, ...s.frames.map((f) => f.enter)].flat(2);
  expect(s.after.blocks.flat().length, "the blocks still fade after the script ran").toBeGreaterThan(0);
  expect(all.filter((e) => e.delay !== 0 || e.transform), "every block fades with no delay and no movement").toEqual([]);
  expect(s.after.blocks.flat().filter((e) => e.easing !== EASE), "the fade keeps the page ease").toEqual([]);
  expect(s.frames.at(-1)!.blocks.filter((o) => o < 1), "every block ends at opacity 1").toEqual([]);
};

// Proves the fallback swap at the same address: the header was on screen and stays shown, the blocks fade in once.
test("9a. content replacing its fallback at the same address: the header stays shown, the blocks fade in once with no delay", async ({ page }) => {
  await page.goto("/atl");
  await settled(page);
  expectFadeOnce(await swapPage(page));
});

// Proves the script tells a new page apart by its address: the header and the staggered blocks still appear.
test("9b. content at a new address still gets the full appear", async ({ page }) => {
  await page.goto("/atl");
  await settled(page);
  const s = await swapPage(page, "/some-new-path?x=1");
  expect(s.after.header.length, "the header's appear was not finished at once").toBeGreaterThan(0);
  expect(s.frames[0].header, "the header starts below opacity 1").toBeLessThan(1);
  expect(s.after.blocks.length, "the page body has two or more blocks").toBeGreaterThan(1);
  expect(s.after.blocks[1][0]?.delay, "the 2nd block keeps its stagger").toBe(80);
  expect(s.after.blocks[1][0]?.transform, "the 2nd block keeps its movement").toBe(true);
  await page.goto("/atl");
});

// Proves a block that streams in after the page is shown fades in on its own, without waiting for the stagger.
test("9c. a block streamed into the page body later fades in with no delay and no movement", async ({ page }) => {
  await page.goto("/atl");
  await settled(page);
  const s = await page.evaluate(async () => {
    const box = document.querySelector("[data-page-enter]")!;
    const body = [...box.children].find((el) => el.tagName === "DIV" && el.checkVisibility())!;
    const read = (el: Element) =>
      el.getAnimations().filter((a) => (a as CSSAnimation).animationName === "page-enter").map((a) => {
        const k = (a.effect as KeyframeEffect).getKeyframes();
        return { delay: Number(a.effect!.getTiming().delay), transform: k.some((f) => "transform" in f), easing: String(k[0]?.easing) };
      });
    const block = body.children[0].cloneNode(true) as Element;
    body.appendChild(block);
    const before = read(block);
    await new Promise<void>((r) => queueMicrotask(r));
    return { before, after: read(block) };
  });
  // Precondition: the CSS alone gives the new last block a stagger and a movement.
  expect(s.before.length, "the new block got a page-enter animation").toBeGreaterThan(0);
  expect(s.before[0].delay > 0 && s.before[0].transform, "the CSS alone staggers and moves it").toBe(true);
  expect(s.after.length, "it still fades in").toBeGreaterThan(0);
  expect(s.after.map((e) => ({ delay: e.delay, transform: e.transform, easing: e.easing }))).toEqual(s.after.map(() => ({ delay: 0, transform: false, easing: EASE })));
});

/** A sidebar link in a group. The group is opened first when it is closed, read from its settled open state. */
const sidebarTo = async (page: Page, group: RegExp, name: string) => {
  const button = nav(page).getByRole("button", { name: group });
  await expect(button).toHaveAttribute("aria-expanded", /^(true|false)$/);
  if ((await button.getAttribute("aria-expanded")) === "false") await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  const link = nav(page).getByRole("link", { name, exact: true });
  await expect(link).toBeVisible();
  await link.click();
};

// Proves what the user sees when a kept page is shown again by Back and its content swaps in later: the header stays
// shown and the blocks fade once. It does not isolate the script's style-attribute branch: in every flow tried (Home to
// ATL then Back; Home to ATL then Home by the sidebar; Back then Forward to ATL; Home, ATL, Billing then Back; the same
// with ATL by the sidebar; two Backs to Home; /atl to Billing then Back; Home to Calendar then Back; Home, ATL, Billing,
// Calendar then Back) React shows the kept page by its style and also moves the page it leaves (removed and added
// again, hidden), and that insert resets the address as well. The branch itself is covered by the unit tests in
// src/components/shell/page-enter-script.test.ts.
test("9d. a kept page shown again by Back, then its content swap: the header stays shown, the blocks fade once", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await sidebarTo(page, /Campaign Performance$/, "ATL Media Performance");
  await expect(page).toHaveURL(/\/atl$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/ATL Media Performance/);
  await settled(page);
  await sidebarTo(page, /Billing & Statement$/, "Billing Overview");
  await expect(page).toHaveURL(/\/billing\/overview$/);
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(/ATL Media Performance/);
  await settled(page);
  // Keeps the hidden ATL header, and watches the container's own children during Back for a shown element added.
  // React does move the hidden pages kept before ATL (Billing's header and body, still hidden), so those are left out.
  const kept = await page.evaluate(() => {
    const w = window as unknown as Win;
    const box = document.querySelector("[data-page-enter]")!;
    w.__atl = [...box.children].find((el) => el.tagName === "HEADER" && !el.checkVisibility() && /ATL Media Performance/.test(el.textContent ?? ""));
    w.__shownAdded = 0;
    new MutationObserver((rs) => rs.forEach((r) => {
      w.__shownAdded = (w.__shownAdded as number) + [...r.addedNodes].filter((n) => n.nodeType === 1 && (n as Element).checkVisibility()).length;
    })).observe(box, { childList: true });
    return !!w.__atl;
  });
  expect(kept, "ATL's header is kept hidden while on Billing").toBe(true);
  await page.goBack();
  await expect(page).toHaveURL(/\/atl$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/ATL Media Performance/);
  await settled(page);
  // Precondition: Next showed the kept ATL page again by its style, with no shown element inserted.
  expect(await page.evaluate(() => {
    const w = window as unknown as Win;
    const shown = [...document.querySelectorAll("[data-page-enter] > header")].find((el) => el.checkVisibility());
    return { same: shown === w.__atl, shownAdded: w.__shownAdded };
  }), "ATL was shown again, not inserted").toEqual({ same: true, shownAdded: 0 });
  expectFadeOnce(await swapPage(page));
});

// --- Table: one gliding highlight over the rows -------------------------------------------------------------------

/**
 * Savlon Soap's row on the ATL overview, by its category slug (`aci-savlon-soap`, from his Savlon Soap file). Other
 * ATL categories may be listed too: phase2c's Lux Soap, and after atl.spec his other files, among them Savlon Hand
 * Wash, Savlon Antiseptic, Savlon Baby Wipes and rows whose cells name Savlon Soap as the leading brand.
 */
const savlonRow = (page: Page) => page.locator('[data-testid="atl-overview-row"][data-slug$="savlon-soap"]');

/** /atl with its body streamed in: the loading skeleton gone, so the overview's rows (if any) are rendered. */
const gotoAtl = async (page: Page) => {
  await page.goto("/atl");
  await ready(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/ATL Media Performance/);
  await expect(page.getByRole("status", { name: /^Loading/ })).toHaveCount(0);
};

/** The ATL detail for Savlon Soap, its competitive set table and that table's gliding highlight. */
const openSet = async (page: Page) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await gotoAtl(page);
  // The right table is guarded by check 2's "a long table" (more than 8 rows).
  const row = savlonRow(page).first();
  await expect(row, "Savlon Soap is on the ATL overview (the seed)").toBeVisible();
  const slug = (await row.getAttribute("data-slug"))!;
  await row.locator("td").nth(4).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("cat"), { message: "Savlon Soap's detail opened" }).toBe(slug);
  await ready(page);
  const detail = page.getByTestId("atl-detail").filter({ visible: true });
  const table = detail.getByTestId("atl-set");
  await expect(table).toBeVisible();
  await expect(detail.getByTestId("atl-set-row").first()).toBeVisible();
  // Hydrated (React's props are on the visible table), so the table's pointer handlers are attached.
  await page.waitForFunction(() => {
    const el = [...document.querySelectorAll('[data-testid="atl-set"]')].find((t) => t.checkVisibility());
    return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
  });
  const highlight = page.locator('[data-slot="table-container"]:has([data-testid="atl-set"]) > [data-slot="table-row-hover"]');
  await expect(highlight).toHaveCount(1);
  // The table near the top of the viewport, so every row can be swept.
  await table.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 120));
  await page.waitForTimeout(300);
  return { detail, table, rows: detail.getByTestId("atl-set-row"), total: detail.getByTestId("atl-set-total"), highlight };
};

/**
 * Moves the pointer to the middle of an on-screen row. Not `hover()`: the table's box overflows sideways, so hover()'s
 * scrollIntoView scrolls that box to bring the wide row into view, and the box's scroll event (rightly) hides the
 * highlight. A second hover, with nothing left to scroll, would keep it; a plain mouse move never scrolls.
 */
const pointAt = async (page: Page, row: Locator) => {
  const r = await rect(row);
  await page.mouse.move(r.x + Math.min(60, r.width / 2), r.y + r.height / 2);
};

/** The highlight's box sits on the row's box (within 1 px). */
const onRow = async (highlight: Locator, row: Locator) => {
  const [h, r, o] = [await rect(highlight), await rect(row), await opacity(highlight)];
  return near(h.y, r.y) && near(h.height, r.height) && near(h.x, r.x) && o >= 0.95 ? true : `highlight ${JSON.stringify(h)} o=${o}, row ${JSON.stringify(r)}`;
};

// Checks 2 and 5 need the seed: they run in order after it, and a failed seed skips them. The other checks stand alone.
test.describe("the table glide, on Savlon Soap's seeded ATL file", () => {
  test.describe.configure({ mode: "serial" });

  test("seed: Savlon Soap's ATL file (a long table with a total row)", async ({ page }) => {
    test.skip(!hasClientFiles, "client files not present");
    test.setTimeout(120_000);
    await gotoAtl(page);
    // Savlon already in the store (table-search.spec.ts seeds the same file): nothing to do. Any other category (such
    // as phase2c's Lux Soap, two rows) is no stand-in for its long table.
    if (await savlonRow(page).count()) return;
    const dialog = await uploadToCard(page, "atl", [fileOf(SAVLON)]);
    await addAtlCategory(page, dialog.getByTestId("preview-row").first(), "Others");
    await expect(publishBtn(page)).toBeEnabled();
    await publishBtn(page).click();
    await expect(page.getByText(/^Published 1 file/)).toBeVisible({ timeout: 60_000 });
    await gotoAtl(page);
    await expect(savlonRow(page).first(), "Savlon Soap is on the ATL overview").toBeVisible();
  });

  test("2. a sweep down a long table keeps the row highlight at opacity >= 0.95 on every frame; it ends on the last row", async ({ page }) => {
    test.skip(!hasClientFiles, "client files not present");
    const { rows, highlight } = await openSet(page);
    const n = await rows.count();
    expect(n, "a long table").toBeGreaterThan(8);
    await page.mouse.move(1200, 60);
    await page.waitForTimeout(300);
    const firstRow = await rect(rows.first());
    const lastRow = await rect(rows.nth(n - 1));
    expect(lastRow.y + lastRow.height, "every row is on screen").toBeLessThan(1400);

    await highlight.evaluate((el) => {
      const w = window as unknown as Win;
      const seen: number[] = [];
      w.__hl = seen;
      w.__hlStop = false;
      const tick = () => {
        seen.push(parseFloat(getComputedStyle(el).opacity));
        if (!w.__hlStop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    // About one row per frame, from the first row's middle to the last row's middle.
    const x = firstRow.x + 60;
    const step = Math.max(8, Math.round(firstRow.height * 0.9));
    let y = firstRow.y + firstRow.height / 2;
    const end = lastRow.y + lastRow.height / 2;
    for (; y < end; y += step) {
      await page.mouse.move(x, y);
      await frame(page);
    }
    await page.mouse.move(x, end);
    await frame(page);
    await frame(page);
    const seen = await page.evaluate(() => { (window as unknown as Win).__hlStop = true; return ((window as unknown as Win).__hl as number[]).slice(); });
    const shown = seen.findIndex((o) => o >= 0.95);
    expect(shown, "the highlight appeared").toBeGreaterThanOrEqual(0);
    expect(seen.slice(shown).filter((o) => o < 0.95), `no frame dims the highlight (${seen.length - shown} frames)`).toEqual([]);
    await expect.poll(() => onRow(highlight, rows.nth(n - 1)), { message: "the highlight ends on the last hovered row" }).toBe(true);
  });

  test("5. the highlight never takes a total row, a row hidden by search, or the No rows match row", async ({ page }) => {
    test.skip(!hasClientFiles, "client files not present");
    const { detail, rows, total, highlight } = await openSet(page);
    const n = await rows.count();

    await test.step("the total row", async () => {
      await pointAt(page, rows.nth(n - 1));
      await expect.poll(() => onRow(highlight, rows.nth(n - 1)), { message: "positive control: on the last row" }).toBe(true);
      await pointAt(page, total);
      await expect.poll(() => opacity(highlight), { message: "faded out over the total row" }).toBe(0);
    });

    await test.step("a row hidden by search", async () => {
      const search = detail.getByRole("searchbox", { name: "Search competitive set" });
      // A piece of a brand name that two or more rows, but not all, contain.
      const texts = (await rows.allTextContents()).map((t) => t.toLowerCase());
      const names = await rows.evaluateAll((rs) => rs.map((r) => (r.querySelector("td")?.textContent ?? "").trim().toLowerCase()));
      const pieces = names.flatMap((name) => [...name.matchAll(/[a-z]{3,}/g)].flatMap(([w]) => [w, w.slice(0, 3)]));
      const word = pieces.find((p) => { const hits = texts.filter((t) => t.includes(p)).length; return hits >= 2 && hits < texts.length; });
      expect(word, "a query that keeps some rows").toBeTruthy();
      await search.fill(word!);
      const hidden = rows.and(page.locator("tr[hidden]"));
      const visible = rows.and(page.locator("tr:not([hidden])"));
      expect(await hidden.count(), "some rows hidden").toBeGreaterThan(0);
      expect(await visible.count(), "some rows stay").toBeGreaterThan(1);
      await pointAt(page, visible.first());
      await expect.poll(() => onRow(highlight, visible.first()), { message: "positive control: on a visible row" }).toBe(true);
      // A hidden row has no box to put a pointer on: send it the pointerover the table listens to, as a pointer would.
      const over = (row: Locator) => row.evaluate((el) => el.querySelector("td")!.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" })));
      await over(visible.nth(1));
      await expect.poll(() => onRow(highlight, visible.nth(1)), { message: "positive control: a sent pointerover moves it" }).toBe(true);
      await over(hidden.first());
      await expect.poll(() => opacity(highlight), { message: "faded out on a hidden row" }).toBe(0);
      await page.mouse.move(1200, 60);
    });

    await test.step("the No rows match row", async () => {
      const search = detail.getByRole("searchbox", { name: "Search competitive set" });
      await detail.getByRole("button", { name: "Clear search" }).click();
      await pointAt(page, rows.first());
      await expect.poll(() => onRow(highlight, rows.first()), { message: "positive control: on the first row" }).toBe(true);
      await search.fill("zzqxj-no-such-text");
      const none = detail.getByText("No rows match", { exact: false });
      await expect(none).toBeVisible();
      await expect.poll(() => opacity(highlight)).toBe(0);
      const box = await rect(none);
      const seen: number[] = [];
      for (let i = 0; i < 6; i++) {
        await page.mouse.move(box.x + 10 + i * 20, box.y + box.height / 2);
        await frame(page);
        seen.push(await opacity(highlight));
      }
      await page.waitForTimeout(300);
      seen.push(await opacity(highlight));
      expect(seen.filter((o) => o > 0), "no highlight over the No rows match row").toEqual([]);
    });
  });

  test("10. after a sideways scroll the row highlight hides, and comes back on the next pointer move in the same row", async ({ page }) => {
    test.skip(!hasClientFiles, "client files not present");
    const { rows, highlight } = await openSet(page);
    // The set starts with its important columns only (owner, 13 Dec); every column makes it wide enough to scroll.
    await page.getByTestId("atl-detail").filter({ visible: true }).locator('[data-slot="table-columns"]').click();
    await page.getByRole("menuitem", { name: "Show all columns" }).click();
    await page.keyboard.press("Escape");
    const box = page.locator('[data-slot="table-container"]:has([data-testid="atl-set"])');
    await expect.poll(() => box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(120);
    const size = await box.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(size.scroll, "the table box scrolls sideways").toBeGreaterThan(size.client + 120);
    const row = rows.nth(2);
    // The pointer rests on the row's brand cell, which is sticky: a sideways scroll keeps the same cell under it, so
    // no pointerover comes and only a pointer move can bring the highlight back.
    const r = await rect(row);
    const at = { x: r.x + Math.min(60, r.width / 2), y: r.y + r.height / 2 };
    await page.mouse.move(at.x, at.y);
    await expect.poll(() => onRow(highlight, row), { message: "positive control: on the row" }).toBe(true);
    expect(await highlight.evaluate((el) => getComputedStyle(el).top), "placed by transform, not top").toBe("0px");
    expect(await highlight.evaluate((el) => getComputedStyle(el).transform), "moved by transform").not.toBe("none");

    await box.evaluate((el) => { el.scrollLeft += 120; });
    await frame(page);
    await frame(page);
    expect(await box.evaluate((el) => el.scrollLeft), "the box scrolled").toBeGreaterThan(0);
    await expect.poll(() => opacity(highlight), { message: "the scroll hid the highlight", timeout: 1_000 }).toBe(0);
    expect(await row.evaluate((el) => el.matches(":hover")), "the pointer is still on the row").toBe(true);

    await page.mouse.move(at.x + 2, at.y);
    await expect.poll(() => onRow(highlight, row), { message: "back on the row after a 2 px move", timeout: 500 }).toBe(true);
    await expect.poll(() => opacity(highlight), { timeout: 500 }).toBe(1);
  });
});

// --- Menus: one gliding highlight, from the keyboard ---------------------------------------------------------------

/** The popup's glider sits on its highlighted item: left and top within 1 px, width within 2 px. */
const gliderOnItem = async (popup: Locator) => {
  const item = popup.locator("[data-highlighted]");
  if ((await item.count()) !== 1) return "no single highlighted item";
  const [g, i] = [await rect(popup.locator('[data-slot="list-glider"]')), await rect(item)];
  const o = await opacity(popup.locator('[data-slot="list-glider"]'));
  return near(g.x, i.x) && near(g.y, i.y) && near(g.width, i.width, 2) && o > 0.9 ? "on the item" : `glider ${JSON.stringify(g)} o=${o}, item ${JSON.stringify(i)}`;
};

/** Opens a popup from its focused trigger with `key`, retrying until hydrated, and checks the glider follows ArrowDown. */
const keyboardGlide = async (page: Page, trigger: Locator, key: string, popup: Locator) => {
  await expect(async () => {
    await trigger.focus();
    await page.keyboard.press(key);
    await expect(popup).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect.poll(() => gliderOnItem(popup), { message: "opened from the keyboard: the glider is on the highlighted item" }).toBe("on the item");
  const before = await rect(popup.locator("[data-highlighted]"));
  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await rect(popup.locator("[data-highlighted]"))).y, { message: "ArrowDown moves the highlight" }).not.toBe(before.y);
  await expect.poll(() => gliderOnItem(popup), { message: "the glider follows to the next item" }).toBe("on the item");
  await page.keyboard.press("Escape");
  await expect(popup).toBeHidden();
};

test("6. a FormSelect and a DropdownMenu opened from the keyboard: the glider sits on the item and follows ArrowDown", async ({ page }) => {
  await page.goto("/billing");
  await ready(page);
  await test.step("FormSelect (Status)", async () => {
    await keyboardGlide(page, page.getByRole("combobox", { name: "Status" }), "ArrowDown", page.locator('[data-slot="select-content"]'));
  });
  await test.step("DropdownMenu (Quick actions)", async () => {
    await keyboardGlide(page, page.locator('[data-slot="sidebar"]').getByRole("button", { name: "Quick actions" }), "Enter", page.locator('[data-slot="dropdown-menu-content"]'));
  });
});

// --- Segmented controls: one sliding marker per group --------------------------------------------------------------

/** Records, on every frame, each named group's marker box (null when the group has none on screen). */
const startMarkers = (page: Page, groups: string[]) =>
  page.evaluate((names) => {
    const w = window as unknown as Win;
    const seen: Record<string, ({ x: number; y: number; width: number } | null)[]> = Object.fromEntries(names.map((n) => [n, []]));
    w.__mk = seen;
    w.__mkStop = false;
    const groupOf = (name: string) => [...document.querySelectorAll(`[aria-label="${name}"]`)].find((g) => g.checkVisibility());
    const tick = () => {
      for (const name of names) {
        const m = groupOf(name)?.querySelector('[data-slot="segment-marker"]');
        const r = m?.getBoundingClientRect();
        seen[name].push(r ? { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, width: Math.round(r.width * 10) / 10 } : null);
      }
      if (!w.__mkStop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, groups);
const readMarkers = (page: Page) =>
  page.evaluate(() => { const w = window as unknown as Win; w.__mkStop = true; return w.__mk as Record<string, ({ x: number; y: number; width: number } | null)[]>; });

/** Clicks `option` in `group`: its marker slides (frames in between) onto the option; the `still` groups' markers never move. */
const slideOne = async (page: Page, group: string, option: string, still: string[]) => {
  const target = page.getByRole("group", { name: group, exact: true }).getByRole("button", { name: option, exact: true });
  const marker = () => page.getByRole("group", { name: group, exact: true }).locator('[data-slot="segment-marker"]');
  const from = await rect(marker());
  await startMarkers(page, [group, ...still]);
  await target.click();
  await expect(target).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => { const [m, t] = [await rect(marker()), await rect(target)]; return near(m.x, t.x) && near(m.width, t.width) && near(m.y, t.y); },
    { message: `the ${group} marker ends on ${option}` }).toBe(true);
  await page.waitForTimeout(300);
  const seen = await readMarkers(page);
  const to = await rect(target);
  const between = seen[group].filter((b) => b && Math.abs(b.x - from.x) > 1 && Math.abs(b.x - to.x) > 1);
  expect(between.length, `the ${group} marker slid (frames between ${Math.round(from.x)} and ${Math.round(to.x)})`).toBeGreaterThan(0);
  for (const name of still) {
    const boxes = seen[name];
    expect(boxes.length, `${name} sampled`).toBeGreaterThan(5);
    expect(boxes[0], `${name} has a marker`).not.toBeNull();
    const moved = boxes.filter((b) => !b || Math.abs(b.x - boxes[0]!.x) > 0.5 || Math.abs(b.y - boxes[0]!.y) > 0.5 || Math.abs(b.width - boxes[0]!.width) > 0.5);
    expect(moved, `${name}'s marker never moves while ${group} slides (${boxes.length} frames)`).toEqual([]);
  }
};

test("3 and 7. a segmented marker slides to the clicked option; the other groups on the page never move", async ({ page }) => {
  // Data Entry > Manual Entry has four groups on one page: the Data Entry sections links, the Manual Entry sections
  // buttons, and the Channel cost editor's sheet and quarter buttons.
  await page.goto("/data-entry?tab=manual");
  await ready(page);
  await expect(page.getByRole("group", { name: "Channel cost sheets", exact: true })).toBeVisible();
  const sheets = page.getByRole("group", { name: "Channel cost sheets", exact: true }).getByRole("button");
  const quarters = page.getByRole("group", { name: "Quarter", exact: true }).getByRole("button");
  const otherOf = async (buttons: Locator) => {
    const all = await buttons.all();
    for (const b of all.reverse()) if ((await b.getAttribute("aria-pressed")) !== "true") return (await b.textContent())!.trim();
    throw new Error("no other option");
  };
  await test.step("Channel cost sheets slides; Quarter, Manual Entry sections and Data Entry sections stay", async () => {
    await slideOne(page, "Channel cost sheets", await otherOf(sheets), ["Quarter", "Manual Entry sections", "Data Entry sections"]);
  });
  await test.step("Quarter slides; Channel cost sheets and Manual Entry sections stay", async () => {
    await slideOne(page, "Quarter", await otherOf(quarters), ["Channel cost sheets", "Manual Entry sections"]);
  });
  await test.step("Manual Entry sections slides; Data Entry sections stays", async () => {
    await slideOne(page, "Manual Entry sections", "FY media spend", ["Data Entry sections"]);
  });
});

// --- Linked card lift ----------------------------------------------------------------------------------------------

const translateOf = (l: Locator) => l.evaluate((el) => getComputedStyle(el).translate);

test("8. a linked StatCard lifts 2 px on hover; with reduced motion it never moves", async ({ page }) => {
  const card = page.getByTestId("counter-fresh");
  await test.step("normal motion: it reaches 0px -2px", async () => {
    await page.goto("/billing");
    await ready(page);
    await page.mouse.move(5, 5);
    expect(await translateOf(card)).toBe("none");
    await card.hover();
    await expect.poll(() => translateOf(card)).toBe("0px -2px");
  });
  await test.step("reduced motion: translate stays none on every sampled frame", async () => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/billing");
    await ready(page);
    await page.mouse.move(5, 5);
    await card.hover();
    // Precondition: the pointer is on the card, so a lift would show if reduced motion did not stop it.
    await expect.poll(() => card.evaluate((el) => el.matches(":hover")), { message: "the pointer is on the card" }).toBe(true);
    const seen: string[] = [];
    for (let i = 0; i < 20; i++) {
      await frame(page);
      seen.push(await translateOf(card));
    }
    expect(seen.filter((t) => t !== "none" && t !== "0px 0px" && t !== "0px"), "no lift under reduced motion").toEqual([]);
  });
});

// --- Buttons: colour fades --------------------------------------------------------------------------------------------

test("11. a button's colour fades are off under reduced motion", async ({ page }) => {
  // The bills filter's Apply button (a Button); Home has none for the admin.
  await page.goto("/billing");
  await ready(page);
  const button = page.locator('[data-slot="button"]').filter({ hasText: "Apply", visible: true });
  await expect(button, "the Apply button is on the page").toHaveCount(1);
  const fades = () => button.evaluate((el) => getComputedStyle(el).transitionProperty);
  // Positive control: without reduced motion its colours fade.
  expect(await fades()).toContain("background-color");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(fades, { message: "no transition under reduced motion" }).toBe("none");
});
