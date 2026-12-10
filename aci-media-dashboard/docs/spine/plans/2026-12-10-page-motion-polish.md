# Page Motion Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the six Minor items left by the page-motion merge (spec `docs/spine/specs/2026-12-10-page-motion-polish-design.md`).

**Architecture:** Small changes in existing UI primitives (`table-root.tsx` + `table-hover.ts`, `tabs.tsx`, `button.tsx`), one new inline script on the root layout's page container that tells a new page from streamed content by the address, and e2e checks in `e2e/page-motion.spec.ts` and `e2e/downloads.spec.ts`.

**Tech Stack:** Next.js 16 (App Router, cacheComponents), React 19, Tailwind 4, motion/react, @base-ui/react, Vitest, Playwright.

## Global Constraints

- The app lives in `aci-media-dashboard/` (paths below are relative to it). Repo root is its parent.
- The worktree has no `node_modules`. For vitest, tsc and eslint, use a directory junction `aci-media-dashboard/node_modules` -> `D:/ACI Dashboard Research/aci-media-dashboard/node_modules` (create it once if missing, never commit it; it is gitignored). `next dev`, `next build` and Playwright do not follow a linked `node_modules`: run them only in the scratchpad copy (below).
- Playwright and `next build` run from a scratchpad copy at `C:/Users/Sadri/AppData/Local/Temp/claude/s/252881535961/scratchpad/polish-run/`: `git archive HEAD` of the app folder, plus real copies (not links) of `node_modules`, `Asset` and `.env.local` from `D:/ACI Dashboard Research/aci-media-dashboard/`. Port 3100, the temp store from `playwright.config.ts`, include the `e2e/auth.setup.ts` project. Never ports 3005 or 3007. Never touch `D:/media-mind-data`. Refresh the source in the copy with `git archive HEAD` over it after each commit; keep `node_modules`, `Asset` and `.env.local`.
- Never commit `.env.local`, anything under `.spine/` or `src/.spine/`, `.claude/launch.json` or `node_modules`.
- Commit only your own task's files (`git add <paths>`), never `git add -A`. If git reports `index.lock`, wait a few seconds and retry. Never push, never merge.
- Reduced motion means instant: every new motion has a reduced-motion path with no movement and no fade.
- Animate transform and opacity only (height on the table highlight is the one allowed exception, see Task 1).
- Comment and test-name style: short plain sentences, no em-dashes.
- Security (security-standard section 1, the rules this code can touch): rule 1 "No secrets in code" (no secrets in source, tests, docs, fixtures, client bundles or commit history); rule 2 "Server env never reaches the client"; rule 13 "No claim without proof". The inline script in Task 3 is a static constant: it must never interpolate request data, user data or env values. No task adds a route, upload, cookie, service or dependency.

---

### Task 1: Table highlight on transform, back after a scroll

**Files:**
- Modify: `src/components/ui/table-hover.ts` (add two functions)
- Modify: `src/components/ui/table-root.tsx` (the `motion.div` highlight, `onScroll`, pointer handlers)
- Test: `src/components/ui/table-hover.test.ts`

**Interfaces:**
- Consumes: `HoverBox` from `./animated-sidebar-utils/hover-box`; `SPRING_LAYOUT` from `./animated-sidebar-utils/ease` (`{ type: "spring", stiffness: 500, damping: 40, mass: 0.8 }`).
- Produces:
  - `rowGlideTransition(reduce: boolean, appear: boolean): { x: T; y: T; height: T; opacity: T }`
  - `rowGlideAnimate(box: HoverBox | null): { opacity: 0 } | { opacity: 1; x: number; y: number; height: number }`

- [ ] **Step 1: Write the failing tests** in `src/components/ui/table-hover.test.ts` (append):

```ts
import { SPRING_LAYOUT } from "./animated-sidebar-utils/ease"
import { rowGlideAnimate, rowGlideTransition } from "./table-hover"

describe("row highlight motion", () => {
  it("moves by transform: x and y, never top or left", () => {
    expect(rowGlideAnimate({ top: 40, left: 0, height: 36 })).toEqual({ opacity: 1, x: 0, y: 40, height: 36 })
  })
  it("fades out when no row is highlighted", () => {
    expect(rowGlideAnimate(null)).toEqual({ opacity: 0 })
  })
  it("glides between rows on the layout spring (mass 0.8), height with it", () => {
    const t = rowGlideTransition(false, false)
    expect(t.x).toEqual(SPRING_LAYOUT)
    expect(t.y).toEqual(SPRING_LAYOUT)
    expect(t.height).toEqual(SPRING_LAYOUT)
    expect(t.opacity).toEqual({ duration: 0.15, ease: "easeOut" })
  })
  it("is placed at once when it appears, and fades in", () => {
    const t = rowGlideTransition(false, true)
    expect(t.x).toEqual({ duration: 0 })
    expect(t.y).toEqual({ duration: 0 })
    expect(t.height).toEqual({ duration: 0 })
    expect(t.opacity).toEqual({ duration: 0.15, ease: "easeOut" })
  })
  it("is instant with reduced motion", () => {
    for (const appear of [true, false]) {
      expect(rowGlideTransition(true, appear)).toEqual({ x: { duration: 0 }, y: { duration: 0 }, height: { duration: 0 }, opacity: { duration: 0 } })
    }
  })
})
```

Also add a source guard to `src/components/ui/table-root.test.ts`:

```ts
it("the row highlight moves by transform, not top or left, and no longer reuses the sidebar's pillTransition", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "src/components/ui/table-root.tsx"), "utf8")
  expect(src).toContain("rowGlideAnimate(hover.box)")
  expect(src).toContain("rowGlideTransition(reduce, hover.appear)")
  expect(src).not.toContain("pillTransition")
})
```
(import `fs` and `path` from `node:fs` / `node:path` if the file does not already.)

- [ ] **Step 2: Run** `npx vitest run src/components/ui/table-hover.test.ts src/components/ui/table-root.test.ts` from `aci-media-dashboard/`. Expected: FAIL (`rowGlideAnimate` is not exported).

- [ ] **Step 3: Implement** in `src/components/ui/table-hover.ts`:

```ts
import { SPRING_LAYOUT } from "./animated-sidebar-utils/ease"

const NOW = { duration: 0 } as const
const FADE = { duration: 0.15, ease: "easeOut" } as const

/** The highlight moves by transform: x and y spring between rows on the layout spring, height springs with them (rows
 *  can differ in height). It is placed at once when it appears, fades in and out, and is instant with reduced motion. */
export function rowGlideTransition(reduce: boolean, appear: boolean) {
  if (reduce) return { x: NOW, y: NOW, height: NOW, opacity: NOW }
  const place = appear ? NOW : SPRING_LAYOUT
  return { x: place, y: place, height: place, opacity: FADE }
}

/** Where the highlight goes: on the row (x, y from the box's top left corner), or transparent. */
export function rowGlideAnimate(box: HoverBox | null) {
  return box ? { opacity: 1, x: box.left, y: box.top, height: box.height } : { opacity: 0 }
}
```
(change the existing `import type { HoverBox }` line only if needed.)

In `src/components/ui/table-root.tsx`:
- Import: `import { HIDDEN, nextHover } from "./animated-sidebar-utils/hover-box"` and add `rowGlideAnimate, rowGlideTransition` to the `./table-hover` import.
- The highlight: `animate={rowGlideAnimate(hover.box)}` and `transition={rowGlideTransition(reduce, hover.appear)}`. Keep `className` (`absolute top-0 left-0 ...`) and `style={{ width }}`.
- After a scroll the highlight comes back on the next pointer move:

```tsx
  // The box scrolled under a resting pointer: the highlight hid. The next pointer move over a row brings it back,
  // without the pointer having to enter another element. Moves do no work otherwise.
  const scrolled = React.useRef(false)

  // The row under the pointer: highlight it, or hide the highlight (a row it never takes). A gap keeps it.
  const follow = (event: React.PointerEvent<HTMLTableElement>) => {
    const box = boxRef.current
    if (!box || ignoresPointer(event.pointerType)) return
    const row = hoverRow(event.currentTarget, event.target)
    if (row === undefined) return
    scrolled.current = false
    if (row === null) return hideHover()
    const next = rowBoxIn(
      row.getBoundingClientRect(),
      box.getBoundingClientRect(),
      { top: box.scrollTop, left: box.scrollLeft },
      { top: box.clientTop, left: box.clientLeft }
    )
    setWidth(next.width)
    setHover((prev) => nextHover(prev, next))
  }
```
  - `onScroll`: keep `container?.onScroll?.(event)` and `hideHover()`, and set `scrolled.current = true`.
  - `onPointerOver={(event) => { onPointerOver?.(event); follow(event) }}`
  - `onPointerMove={(event) => { onPointerMove?.(event); if (scrolled.current) follow(event) }}` (destructure `onPointerMove` from the props next to `onPointerOver`, so a caller's handler still runs).

- [ ] **Step 4: Run** the two test files again, then the full `npx vitest run src/components/ui`, `npx tsc --noEmit` and `npx eslint src/components/ui/table-root.tsx src/components/ui/table-hover.ts src/components/ui/table-hover.test.ts src/components/ui/table-root.test.ts`. Expected: all pass.

- [ ] **Step 5: Mutation proof.** Temporarily change `x: box.left` to `left: box.left` in `rowGlideAnimate`; the tests must fail. Temporarily use `{ type: "spring", stiffness: 500, damping: 40 }` instead of `SPRING_LAYOUT`; the tests must fail. Restore both.

- [ ] **Step 6: Commit** `git add src/components/ui/table-hover.ts src/components/ui/table-root.tsx src/components/ui/table-hover.test.ts src/components/ui/table-root.test.ts` then `git commit -m "fix(motion): table highlight glides by transform on the layout spring, returns after a scroll"` (end the message with the Co-Authored-By line given in the dispatch).

---

### Task 2: Tabs compose a caller's render; button fades off under reduced motion

**Files:**
- Modify: `src/components/ui/tabs.tsx` (`TabsTrigger`)
- Modify: `src/components/ui/button.tsx` (base class string)
- Test: `src/components/ui/tabs.test.tsx`, `src/components/ui/button.test.ts`

**Interfaces:**
- Consumes: `mergeProps` from `@base-ui/react/merge-props` (read `node_modules/@base-ui/react/merge-props` and base-ui's `useRender` docs first; follow how base-ui itself merges a `render` element's props with the component's props).
- Produces: `TabsTrigger` keeps its props type `TabsPrimitive.Tab.Props` (so `render` stays accepted). No new exports.

- [ ] **Step 1: Write the failing tests.** In `src/components/ui/tabs.test.tsx`, using the file's existing render helper and `markerClasses`/`triggers` helpers (read the top of the file), add:

```tsx
it("keeps the sliding marker when a caller renders the tab as its own element", () => {
  const html = renderToStaticMarkup(
    <Tabs defaultValue="a">
      <TabsList>
        <TabsTrigger value="a" render={<a href="#a" />}>A</TabsTrigger>
        <TabsTrigger value="b" render={<a href="#b" />}>B</TabsTrigger>
      </TabsList>
    </Tabs>
  )
  // The caller's element renders the tab, and the active one still holds the marker.
  expect(html).toMatch(/<a[^>]*href="#a"[^>]*>A<span[^>]*data-slot="tabs-marker"/)
  expect(html).not.toMatch(/<a[^>]*href="#b"[^>]*>B<span/)
  expect(html.match(/data-slot="tabs-marker"/g)).toHaveLength(1)
})

it("keeps the sliding marker when a caller renders the tab with a function", () => {
  const html = renderToStaticMarkup(
    <Tabs defaultValue="a">
      <TabsList>
        <TabsTrigger value="a" render={(props) => <a {...props} href="#a" data-own="" />}>A</TabsTrigger>
      </TabsList>
    </Tabs>
  )
  expect(html).toMatch(/<a[^>]*data-own=""[^>]*>A<span[^>]*data-slot="tabs-marker"|<a[^>]*href="#a"[^>]*data-own[^>]*>A<span[^>]*data-slot="tabs-marker"/)
})
```
(Use the same imports the file already uses; if it renders differently than `renderToStaticMarkup`, adapt the two tests to its helper. Keep the regexes' intent: the caller's element is the tab and the marker is inside it.)

In `src/components/ui/button.test.ts` add:

```ts
it("with reduced motion has no transitions: colours change at once, like every other motion in the app", () => {
  const cls = buttonVariants().split(/\s+/)
  expect(cls).toContain("motion-reduce:transition-none")
  // The press scale stays motion-safe only.
  expect(cls.some((c) => c.startsWith("motion-safe:active:") && c.includes("scale-[0.97]"))).toBe(true)
})
```

- [ ] **Step 2: Run** `npx vitest run src/components/ui/tabs.test.tsx src/components/ui/button.test.ts`. Expected: the new tests FAIL (the caller's `render` replaces ours today because `{...props}` comes after `render`; the class is missing).

- [ ] **Step 3: Implement.** `TabsTrigger`:

```tsx
function TabsTrigger({ className, render, ...props }: TabsPrimitive.Tab.Props) {
  const list = useContext(TabsListContext)
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(/* unchanged class list */ className)}
      {...props}
      // Our render wraps the caller's: the caller's element or function still renders the tab, and the active tab gets
      // the sliding marker after its children either way.
      render={(tabProps, state) => {
        const marker = state.active && list ? <SlidingMarker layoutId={list.layoutId} slot="tabs-marker" className={MARKER[list.variant]} /> : null
        const children = <>{tabProps.children}{marker}</>
        if (typeof render === "function") return render({ ...tabProps, children }, state)
        if (isValidElement(render)) return cloneElement(render, mergeProps(tabProps, render.props as object), children)
        return <button {...tabProps}>{children}</button>
      }}
    />
  )
}
```
Keep the existing class list exactly; `render` must be the last prop so nothing in `props` can replace it. Import `cloneElement, isValidElement` from `react` and `mergeProps` from `@base-ui/react/merge-props`. If base-ui's types for the `render` function's first argument differ, type the call with base-ui's own exported types, not `any`.

`button.tsx`: add `motion-reduce:transition-none` to the base class string, right after the `[transition:...]` token.

- [ ] **Step 4: Run** `npx vitest run src/components/ui`, `npx tsc --noEmit`, `npx eslint src/components/ui/tabs.tsx src/components/ui/button.tsx src/components/ui/tabs.test.tsx src/components/ui/button.test.ts`. Expected: all pass.

- [ ] **Step 5: Mutation proof.** Move `render={...}` back before `{...props}`: the element test must fail. Remove `motion-reduce:transition-none`: the button test must fail. Restore.

- [ ] **Step 6: Commit** `git add src/components/ui/tabs.tsx src/components/ui/button.tsx src/components/ui/tabs.test.tsx src/components/ui/button.test.ts` then `git commit -m "fix(motion): tabs keep the marker with a caller's render; buttons skip fades under reduced motion"`.

---

### Task 3: Loading fade runs once

**Files:**
- Create: `src/components/shell/page-enter-script.ts`
- Create: `src/components/shell/page-enter-script.test.ts`
- Modify: `src/app/layout.tsx:45-47` (the script right after the page container, as its next sibling, not inside it)
- Modify: `src/app/page-enter.test.ts` (one new guard)
- Modify: `src/app/globals.css` (the page appear comment only: mention the watcher)

**Interfaces:**
- Consumes: the page container `[data-page-enter]` and the CSS animation named `page-enter` (`src/app/globals.css`).
- Produces: `export const PAGE_ENTER_SCRIPT: string` (plain ES2017 JavaScript, self-contained, no interpolated values).

Behaviour (from the spec, item 4):
- The script finds `document.querySelector("[data-page-enter]")`; if there is none, or no `MutationObserver`, it does nothing.
- It stores the address `location.pathname + location.search` when it starts.
- A `MutationObserver` on the container with `{ childList: true, subtree: true }` sorts each callback's records:
  - records whose target is the container: added elements are "top" nodes; note whether a removed element is a `HEADER`.
  - records whose target is a `DIV` that is a direct child of the container: added elements are "inner" nodes.
  - all other records are ignored.
- If there are top nodes and the address differs from the stored one: store the new address and leave the top nodes alone (a new page: the full appear runs).
- Otherwise each top node: a `DIV` -> fade each of its element children; a `HEADER` when a header was removed in the same callback -> show; anything else -> fade.
- Each inner node -> fade.
- "fade": for each of the element's animations with `animationName === "page-enter"`: `effect.setKeyframes([{ opacity: 0 }, { opacity: 1 }])` and `effect.updateTiming({ delay: 0 })` (keeps 240ms and the ease).
- "show": for each such animation: `finish()`.
- `getAnimations` missing on an element (old browsers, jsdom): do nothing for it.
- Wrapped in try/catch so a failure never breaks the page.

- [ ] **Step 1: Probe (before any code).** In the scratchpad copy (Global Constraints; create it), start the Playwright dev server setup and write a throwaway probe spec in the copy only (not committed) that: adds an init script installing a `MutationObserver` on `[data-page-enter]` (`childList`, `subtree`) once it exists, logging per callback `{ href: location.pathname + location.search, top: [tag names added to the container], removed: [tag names removed from the container], inner: count of elements added to direct div children }`; then loads `/` , clicks the sidebar link to ATL (`/atl`), waits for the ATL heading, and prints the log. Delay the ATL dynamic data so the loading fallback shows: use `page.route` on the requests made by the navigation (inspect them first) with a ~800 ms delay. Also do a hard load of `/atl` with the same logging (init script runs before the page's scripts). Record in your report: does the callback that inserts the new page see the new address already, and does the fallback-to-content swap happen at the same address with a header removed and a header added? If the new page is inserted while the address is still the old one, STOP and report BLOCKED with the log.

- [ ] **Step 2: Write the failing tests** `src/components/shell/page-enter-script.test.ts`:

```ts
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { PAGE_ENTER_SCRIPT } from "./page-enter-script"

type Fake = { animationName: string; finish: ReturnType<typeof vi.fn>; effect: { setKeyframes: ReturnType<typeof vi.fn>; updateTiming: ReturnType<typeof vi.fn> } }
const anims = new Map<Element, Fake[]>()
const fake = (): Fake => ({ animationName: "page-enter", finish: vi.fn(), effect: { setKeyframes: vi.fn(), updateTiming: vi.fn() } })
const animOf = (el: Element) => { const a = anims.get(el) ?? [fake()]; anims.set(el, a); return a[0] }
const flush = () => new Promise((r) => setTimeout(r, 0))
const el = (html: string) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild! }

let box: HTMLElement
beforeEach(() => {
  anims.clear()
  history.replaceState(null, "", "/atl")
  document.body.innerHTML = `<div data-page-enter=""><header><h1>ATL</h1></header><div><section id="s1"></section></div></div>`
  box = document.querySelector("[data-page-enter]")!
  ;(Element.prototype as unknown as { getAnimations: () => unknown[] }).getAnimations = function (this: Element) { animOf(this); return anims.get(this)! }
  new Function(PAGE_ENTER_SCRIPT)()
})
afterEach(() => { delete (Element.prototype as unknown as { getAnimations?: unknown }).getAnimations })

const faded = (a: Fake) => a.effect.setKeyframes.mock.calls.length === 1 && JSON.stringify(a.effect.setKeyframes.mock.calls[0][0]) === JSON.stringify([{ opacity: 0 }, { opacity: 1 }]) && a.effect.updateTiming.mock.calls[0]?.[0]?.delay === 0
const untouched = (a: Fake) => a.finish.mock.calls.length === 0 && a.effect.setKeyframes.mock.calls.length === 0 && a.effect.updateTiming.mock.calls.length === 0

describe("page enter script", () => {
  it("content replacing its fallback at the same address: the header shows at once, the body blocks fade with no delay or rise", async () => {
    const header = el(`<header><h1>ATL</h1><p>3 categories</p></header>`)
    const body = el(`<div><section></section><section></section></div>`)
    box.replaceChildren(header, body)
    await flush()
    expect(animOf(header).finish).toHaveBeenCalledTimes(1)
    for (const block of body.children) expect(faded(animOf(block))).toBe(true)
  })

  it("a new page (the address changed) keeps the full appear", async () => {
    history.pushState(null, "", "/billing")
    const header = el(`<header><h1>Billing</h1></header>`)
    const body = el(`<div><section></section></div>`)
    box.replaceChildren(header, body)
    await flush()
    expect(untouched(animOf(header))).toBe(true)
    expect(untouched(animOf(body.children[0]))).toBe(true)
  })

  it("after a new page, its own fallback swap at the new address is a stream again", async () => {
    history.pushState(null, "", "/billing")
    box.replaceChildren(el(`<header><h1>Billing</h1></header>`), el(`<div><div role="status"></div></div>`))
    await flush()
    const header = el(`<header><h1>Billing</h1></header>`)
    box.replaceChildren(header, el(`<div><section></section></div>`))
    await flush()
    expect(animOf(header).finish).toHaveBeenCalledTimes(1)
  })

  it("a block that streams into the page body later fades in with no delay", async () => {
    const late = el(`<section id="late"></section>`)
    box.querySelector(":scope > div")!.append(late)
    await flush()
    expect(faded(animOf(late))).toBe(true)
  })

  it("a header added with no header removed fades like a block, it is not skipped", async () => {
    box.querySelector("header")!.remove()
    await flush()
    const header = el(`<header><h1>ATL</h1></header>`)
    box.prepend(header)
    await flush()
    expect(faded(animOf(header))).toBe(true)
  })

  it("changes deeper inside a block are left alone", async () => {
    const deep = el(`<p></p>`)
    box.querySelector("#s1")!.append(deep)
    await flush()
    expect(untouched(animOf(deep))).toBe(true)
  })

  it("only touches page-enter animations, not a block's own (the skeleton pulse)", async () => {
    const body = el(`<div><section></section></div>`)
    const pulse = { ...fake(), animationName: "pulse" }
    anims.set(body.children[0], [pulse])
    box.replaceChildren(body)
    await flush()
    expect(untouched(pulse)).toBe(true)
  })

  it("does nothing on a page with no container", () => {
    document.body.innerHTML = ""
    expect(() => new Function(PAGE_ENTER_SCRIPT)()).not.toThrow()
  })

  it("is a static constant: no template interpolation of values", () => {
    expect(PAGE_ENTER_SCRIPT).not.toMatch(/process\.env|\$\{/)
  })
})
```
In `src/app/page-enter.test.ts` add:

```ts
it("the page-enter script runs right after the page container, as its sibling, so it sees content streamed in on the first load", () => {
  expect(layoutSource).toMatch(/data-page-enter="">\{children\}<\/div>\s*<script dangerouslySetInnerHTML=\{\{ __html: PAGE_ENTER_SCRIPT \}\} \/>/)
})
```

- [ ] **Step 3: Run** `npx vitest run src/components/shell/page-enter-script.test.ts src/app/page-enter.test.ts`. Expected: FAIL (module missing).

- [ ] **Step 4: Implement** `src/components/shell/page-enter-script.ts`:

```ts
// The page appear (globals.css, `page-enter`) runs once per page. A page that shows a loading fallback first gets its
// real content a moment later at the same address; without this the header would fade in a second time and the body
// blocks would wait for the stagger again. This watcher tells the two apart by the address and adjusts only the CSS
// animations of the new nodes:
// - new nodes on the container at a new address: a new page, the full appear runs;
// - at the same address: content replacing its fallback. A header replacing a header shows at once (it was on screen);
//   every other block fades in, opacity only, with no delay;
// - new blocks inside the page body (a part that streamed in later): fade in, opacity only, no delay.
// Reduced motion has no animations to adjust, and a hidden page shown again gets new CSS animations, so both are left
// as they are. An inline script right after the container, so it runs before content streamed in on the first load.
// Plain ES2017, self-contained, no interpolated values.
export const PAGE_ENTER_SCRIPT = `(function () {
  try {
    var box = document.querySelector("[data-page-enter]");
    if (!box || typeof MutationObserver === "undefined") return;
    var here = function () { return location.pathname + location.search; };
    var page = here();
    var each = function (el, fn) {
      if (!el.getAnimations) return;
      el.getAnimations().forEach(function (a) { if (a.animationName === "page-enter") fn(a); });
    };
    var fade = function (el) {
      each(el, function (a) { a.effect.setKeyframes([{ opacity: 0 }, { opacity: 1 }]); a.effect.updateTiming({ delay: 0 }); });
    };
    var show = function (el) { each(el, function (a) { a.finish(); }); };
    new MutationObserver(function (records) {
      try {
        var top = [], inner = [], headerGone = false;
        records.forEach(function (r) {
          if (r.type !== "childList") return;
          if (r.target === box) {
            r.addedNodes.forEach(function (n) { if (n.nodeType === 1) top.push(n); });
            r.removedNodes.forEach(function (n) { if (n.nodeType === 1 && n.tagName === "HEADER") headerGone = true; });
          } else if (r.target.parentNode === box && r.target.tagName === "DIV") {
            r.addedNodes.forEach(function (n) { if (n.nodeType === 1) inner.push(n); });
          }
        });
        if (top.length && here() !== page) { page = here(); top = []; }
        top.forEach(function (el) {
          if (el.tagName === "DIV") Array.prototype.forEach.call(el.children, fade);
          else if (el.tagName === "HEADER" && headerGone) show(el);
          else fade(el);
        });
        inner.forEach(fade);
      } catch (e) {}
    }).observe(box, { childList: true, subtree: true });
  } catch (e) {}
})();`
```

`src/app/layout.tsx`: import `PAGE_ENTER_SCRIPT` from `@/components/shell/page-enter-script` and put `<script dangerouslySetInnerHTML={{ __html: PAGE_ENTER_SCRIPT }} />` directly after the container's closing `</div>` (inside `<main>`, after the container). Update the `data-page-enter` comment above the container with one line about the script. In `globals.css`, add one sentence to the page appear comment: content streamed into a page at the same address is adjusted by `components/shell/page-enter-script.ts`.

- [ ] **Step 5: Run** `npx vitest run src/components/shell src/app`, `npx tsc --noEmit`, `npx eslint src/components/shell/page-enter-script.ts src/components/shell/page-enter-script.test.ts src/app/layout.tsx src/app/page-enter.test.ts`. Expected: all pass. Then in the scratchpad copy (refreshed): `npx next build` exits 0, and the probe from Step 1 re-run on the copy shows the ATL header's `page-enter` animation finished at once on the swap (log `getAnimations()` state of the new header in the callback after the script ran). Delete the probe file from the copy afterwards. Keep the copy for Task 4.

- [ ] **Step 6: Mutation proof.** Change `here() !== page` to `false`: the "new page" test must fail. Remove `show(el)` branch (treat headers as blocks): the first test must fail. Restore.

- [ ] **Step 7: Commit** `git add src/components/shell/page-enter-script.ts src/components/shell/page-enter-script.test.ts src/app/layout.tsx src/app/page-enter.test.ts src/app/globals.css` then `git commit -m "fix(motion): a page's loading fallback no longer makes the header fade twice; streamed blocks fade without delay"`.

---

### Task 4: E2E proof and the download menu check

**Files:**
- Modify: `e2e/page-motion.spec.ts` (new tests 9 to 11, numbered after the existing 1 to 8)
- Modify: `e2e/downloads.spec.ts:78`

**Interfaces:**
- Consumes: Task 1 (`data-slot="table-row-hover"` highlight moved by transform; returns on the next pointer move after a scroll), Task 2 (`motion-reduce:transition-none` on `data-slot="button"`), Task 3 (`PAGE_ENTER_SCRIPT` behaviour).
- Produces: nothing for later tasks.

Read the whole of `e2e/page-motion.spec.ts` first and reuse its helpers (`startBlocks`/`readBlocks`, `ready`, `frame`, `rect`, `opacity`, the serial Savlon group and its seed). Follow its style: one comment per test saying what it proves; each test asserts a precondition so it cannot pass vacuously.

- [ ] **Step 1: Write the tests.**
  - **9. A loading page fades in once.** From Home, delay the ATL navigation's data the way Task 3's probe did (read Task 3's report at `D:/ACI Dashboard Research/.spine/polish-task-3-report.md` for the requests and delay), start a frame sampler that records per frame the visible `[data-page-enter] > header` opacity, the h1 text, and whether a `[data-page-enter] [role=status]` skeleton is visible, then click the sidebar ATL link and wait for the real ATL content. Assert: a skeleton was visible on at least one frame (precondition); among frames whose h1 is the ATL title, once the header opacity reached 1 it never drops below 0.99 again; every `[data-page-enter] > div > *` block of the final page has, if it still has a `page-enter` animation, `effect.getTiming().delay === 0` and no `transform` in its keyframes. Then go Back to Home and forward to ATL by the sidebar again: the test from step 1 of the existing spec (blocks reach 1 within 600 ms) still holds (reuse `readBlocks`).
  - **10. The row highlight returns on the next pointer move after a sideways scroll.** In the serial Savlon group (after the seed), use a viewport narrow enough that the ATL table box scrolls sideways (assert `scrollWidth > clientWidth` as the precondition). Hover a body row, wait until the highlight is at opacity 1 and its top matches the row's top (within 1 px). Scroll the box sideways by 120 px (`el.scrollLeft += 120`), wait two frames: the highlight opacity is 0. Move the mouse 2 px within the same row: the highlight comes back at opacity 1 on that row within 500 ms. Also assert the highlight's computed `transform` is not `none` and its computed `top` is `0px` (it moves by transform).
  - **11. Buttons skip colour fades under reduced motion.** On any page with a `data-slot="button"` (Home has one; pick one and assert it exists), read computed `transition-property`: includes `background-color` normally; with `page.emulateMedia({ reducedMotion: "reduce" })` it is `none`.
  - `e2e/downloads.spec.ts:78`: replace the loop with
    ```ts
    // Every piece of text in the menu is readable, and there is text to check (the menu has finished fading in).
    await expect.poll(async () => (await readability(menu)).texts.length).toBeGreaterThan(0);
    for (const t of (await readability(menu)).texts) expect(t.ratio, t.text).toBeGreaterThanOrEqual(4.5);
    ```

- [ ] **Step 2: Run** in the scratchpad copy (refresh the source with `git archive HEAD` plus your uncommitted spec files copied in): `npx playwright test e2e/page-motion.spec.ts --project=admin-setup --project=chromium` (and the dependency projects the config requires), then `e2e/downloads.spec.ts`, then the whole `page-motion.spec.ts` three times in a row. Expected: all green, every run. Also run `e2e/table-search.spec.ts`, `e2e/animated-sidebar.spec.ts` and `e2e/phase4-walk.spec.ts` once: green (report any failure that is also red on main 8db4fab as pre-existing, with proof).

- [ ] **Step 3: Mutation proof (in the copy only).** Each new test must go red when its fix is reverted in the copy: remove the script tag from `layout.tsx` (test 9 red), remove the `onPointerMove` handler (test 10 red), remove `motion-reduce:transition-none` (test 11 red). Restore each from `git archive HEAD` and confirm green.

- [ ] **Step 4: Commit** `git add e2e/page-motion.spec.ts e2e/downloads.spec.ts` then `git commit -m "test(e2e): loading pages fade once, row highlight returns after a scroll, reduced-motion buttons"`. Delete the scratchpad copy when done.
