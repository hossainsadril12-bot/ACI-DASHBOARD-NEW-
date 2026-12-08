# Animated Sidebar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the app sidebar on the supplied animated-sidebar component (fold to a 68 px icon rail, Ctrl+B, animated highlight and sub-menus, new phone drawer) in Delta Navy, remembering the folded state per browser.

**Architecture:** A brand-adapted copy of the component lives in `src/components/ui/animated-sidebar.tsx` with two small helpers. A client shell (`src/components/shell/app-sidebar.tsx`) owns the open state, its `localStorage` persistence and the PRD menu; the root layout wraps the page in it. The top bar gets the toggle; the old Dialog-based `MobileMenu` is removed.

**Tech Stack:** Next.js 16 (App Router, PPR), React 19, Tailwind 4 tokens, `motion` (new, `motion/react`), lucide-react, Vitest (renderToStaticMarkup), Playwright (port 3100, temp store).

## Global Constraints

- Spec: `docs/spine/specs/2026-12-08-animated-sidebar-design.md`. Reference source: `docs/spine/reference/animated-sidebar.source.tsx.txt`.
- Panel `bg-sidebar text-sidebar-foreground`, edge `border-sidebar-border`, in light and dark. Never `bg-background`/`bg-muted` inside the sidebar.
- 8 px corners: `rounded-lg`. No `rounded-xl` or `rounded-2xl` in `animated-sidebar.tsx`, its utils or the shell.
- Active row: `bg-sidebar-accent`, `text-white font-semibold`, 3 px green left edge `before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-r-sm before:bg-sidebar-primary`. Active page code `text-sidebar-primary`.
- Hover: `bg-white/5` (the shared hover highlight) and `hover:text-white`. Focus inside the sidebar: `focus-visible:ring-2 focus-visible:ring-sidebar-ring`.
- Rows `min-h-10` (40 px), sub-page rows too. Expanded width 16rem (256 px), rail 4.25rem (68 px), phone drawer 18rem max 88vw.
- Phone scrim `bg-[#0E2A47]/45`.
- Links use Next.js `Link` (`motion.create(Link)`), never a bare `<a href>`.
- Keep accessible names: `navigation` "Main", link "ACI Media home", phone button "Menu", phone dialog "Menu". Page links keep `aria-current="page"` and keep the code number `aria-hidden`.
- Storage key `aci-sidebar`, values `"collapsed"` / `"expanded"`; anything else means expanded. Boot attribute `data-sidebar-boot="collapsed"` on `<html>`.
- Respect reduced motion (component's `useReducedMotion`).
- `src/app/dark-scan.test.ts` and `src/app/contrast.test.ts` must keep passing; every fixed light colour class needs a `dark:` pair (tokens exempt).
- Work from the repo root `D:/ACI Dashboard Research/aci-media-dashboard` (a hook blocks writes when cwd is `src`). Never touch `D:/media-mind-data`, `.env.local`, `.claude/launch.json`, `src/.spine/`. Add files by path, never `git add -A`.
- Commit trailer: blank line then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Security: client-only UI state; no route, cookie, auth or data change. New dependency `motion` must have no High/Critical advisory (`npm audit --omit=dev`).

---

### Task 1: Brand-adapted animated sidebar component

**Files:**
- Modify: `package.json`, `package-lock.json` (`npm install motion`)
- Create: `src/components/ui/animated-sidebar-utils/ease.ts`
- Create: `src/components/ui/animated-sidebar-utils/shared-layout-bg.tsx`
- Create: `src/components/ui/animated-sidebar.tsx`
- Test: `src/components/ui/animated-sidebar.test.tsx`

**Interfaces:**
- Produces (exports of `animated-sidebar.tsx`): everything the reference exports (`AnimatedSidebarProvider`, `AnimatedSidebar`, `AnimatedSidebarTrigger`, `AnimatedSidebarClose`, `AnimatedSidebarRail`, `AnimatedSidebarInset`, `AnimatedSidebarHeader`, `AnimatedSidebarContent`, `AnimatedSidebarFooter`, `AnimatedSidebarGroup`, `AnimatedSidebarGroupLabel`, `AnimatedSidebarGroupContent`, `AnimatedSidebarMenu`, `AnimatedSidebarMenuItem`, `AnimatedSidebarMenuSub`, `AnimatedSidebarMenuSubItem`, `AnimatedSidebarMenuSubButton`, `AnimatedSidebarMenuButton`, `useAnimatedSidebar`) plus:
  - `useAnimatedSidebarPanel(): { collapsed: boolean; collapsible: "offcanvas" | "icon" | "none"; side: "left" | "right" }` (now exported).
  - `AnimatedSidebarProvider` new prop `instant?: boolean` (default false), exposed as `context.instant`. When true, the desktop width change, label fades and the active highlight use `{ duration: 0 }`.
  - `AnimatedSidebarTrigger` new prop `focusReturn?: boolean` (default true). Only triggers with `focusReturn` true register in `context.triggerRef` (the phone drawer returns focus there).
  - `AnimatedSidebarMenuButton` and `AnimatedSidebarMenuSubButton` new prop `label?: string` — the accessible name / title used when collapsed when `children` is not a plain string (falls back to string children as before).
  - `AnimatedSidebarMenuButton` new prop `ariaControls?: string` → `aria-controls`; `AnimatedSidebarMenuSub` passes through `id`.

- [ ] **Step 1: Install motion**

Run: `npm install motion` → adds `"motion"` to dependencies. Then `npm audit --omit=dev` → no High/Critical advisory for motion.

- [ ] **Step 2: Write `ease.ts`**

```ts
// Easing and springs for the animated sidebar (the supplied component imported these; they were not supplied).
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const EASE_DRAWER = [0.32, 0.72, 0, 1] as const;
export const SPRING_LAYOUT = { type: "spring", stiffness: 500, damping: 40, mass: 0.8 } as const;
export const SPRING_PRESS = { type: "spring", stiffness: 600, damping: 32 } as const;
```
(If motion's types reject the readonly tuples, type them as `[number, number, number, number]`.)

- [ ] **Step 3: Write `shared-layout-bg.tsx`**

A list whose soft hover highlight glides to the hovered row. Rows inside a nested `[data-slot=sidebar-menu-sub]` are ignored (sub rows have their own hover). For `as="ul"` the highlight is an `<li role="presentation">` so the list stays valid HTML.

```tsx
"use client";

import { motion, useReducedMotion } from "motion/react";
import { forwardRef, useState, type ElementType, type HTMLAttributes, type MouseEvent } from "react";
import { cn } from "@/lib/utils";

export interface SharedLayoutBgProps extends HTMLAttributes<HTMLElement> {
  as?: "ul" | "div";
  /** Pixels trimmed from the top and bottom of the highlight. */
  inset?: number;
  pillClassName?: string;
}

export const SharedLayoutBg = forwardRef<HTMLElement, SharedLayoutBgProps>(function SharedLayoutBg(
  { as = "div", inset = 0, pillClassName, className, children, onMouseMove, onMouseLeave, ...rest },
  ref,
) {
  const reduce = useReducedMotion() ?? false;
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  const Tag = as as ElementType;
  const Pill = as === "ul" ? motion.li : motion.span;

  const track = (event: MouseEvent<HTMLElement>) => {
    onMouseMove?.(event);
    const root = event.currentTarget;
    const row = (event.target as HTMLElement).closest<HTMLElement>("a,button");
    const sub = row?.closest("[data-slot=sidebar-menu-sub]");
    if (!row || !root.contains(row) || (sub && root.contains(sub))) {
      setBox(null);
      return;
    }
    const r = row.getBoundingClientRect();
    const p = root.getBoundingClientRect();
    setBox({ top: r.top - p.top + inset, height: r.height - inset * 2 });
  };

  return (
    <Tag
      {...rest}
      ref={ref}
      className={cn("relative", className)}
      onMouseMove={track}
      onMouseLeave={(event: MouseEvent<HTMLElement>) => {
        onMouseLeave?.(event);
        setBox(null);
      }}
    >
      <Pill
        aria-hidden
        role={as === "ul" ? "presentation" : undefined}
        initial={false}
        animate={box ? { opacity: 1, top: box.top, height: box.height } : { opacity: 0 }}
        transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 40 }}
        className={cn("pointer-events-none absolute inset-x-0 top-0 list-none", pillClassName)}
      />
      {children}
    </Tag>
  );
});
```

- [ ] **Step 4: Write the failing test `animated-sidebar.test.tsx`**

renderToStaticMarkup a provider (`defaultOpen`) with `AnimatedSidebar` > `AnimatedSidebarContent` > `AnimatedSidebarMenu` > two `AnimatedSidebarMenuItem`s: one `AnimatedSidebarMenuButton href="/" isActive icon={<svg/>} label="Home"` and one group button `ariaExpanded={false}`. Assert:
- the source file `src/components/ui/animated-sidebar.tsx` and both utils contain no `rounded-xl` and no `rounded-2xl` (read with `fs`), and no `bg-background`, `bg-muted`, `bg-black`;
- markup contains `bg-sidebar`, `text-sidebar-foreground`, `border-sidebar-border`;
- the active link has `aria-current="page"`, `href="/"`, and the active highlight carries `bg-sidebar-accent` and `before:bg-sidebar-primary`;
- rows carry `min-h-10` and `rounded-lg`;
- the group button has `aria-expanded="false"`;
- a provider with `open={false}` renders the aside with `data-state="collapsed"` and the link gets `aria-label="Home"` and `title="Home"`.

Run: `npx vitest run src/components/ui/animated-sidebar.test.tsx` → FAIL (module not found).

- [ ] **Step 5: Create `animated-sidebar.tsx` from the reference, with these changes (and nothing else)**

Copy `docs/spine/reference/animated-sidebar.source.tsx.txt` (drop its first two reference-comment lines), then:
1. Imports: add `import Link from "next/link";` and `const MotionLink = motion.create(Link);` after the imports. Every `motion.a` with `href` becomes `MotionLink` (keep `target`/`rel` props).
2. `AnimatedSidebarContextValue` gains `instant: boolean`; provider prop `instant = false` passed into the value. In `AnimatedSidebar` the width transition is `context.reduce || context.instant ? { duration: 0 } : SIDEBAR_MORPH_TRANSITION`; in `AnimatedSidebarMenuButton` the label transition and the active highlight `layoutId` span transition use `{ duration: 0 }` when `context.instant`.
3. Export `useAnimatedSidebarPanel`.
4. `MobileSidebar`: scrim class `fixed inset-0 bg-[#0E2A47]/45`; panel classes replace `border-border bg-background` with `border-sidebar-border bg-sidebar text-sidebar-foreground`.
5. Desktop panel (`AnimatedSidebar` inner `motion.div`): replace `bg-background` with `bg-sidebar text-sidebar-foreground`; `border-border` → `border-sidebar-border`; `rounded-2xl` (floating, inset) → `rounded-lg`.
6. `AnimatedSidebarTrigger`: add `focusReturn = true` prop (not spread to the DOM); the ref callback sets `context.triggerRef.current = node` only when `focusReturn`. `rounded-xl` → `rounded-lg`.
7. `AnimatedSidebarClose`: `rounded-xl` → `rounded-lg`; ring `focus-visible:ring-sidebar-ring`.
8. `AnimatedSidebarRail`: `hover:after:bg-border` → `hover:after:bg-sidebar-ring`.
9. `AnimatedSidebarInset`: `rounded-2xl` → `rounded-lg`.
10. `AnimatedSidebarFooter`: `border-border` → `border-sidebar-border`.
11. `AnimatedSidebarGroupLabel`: class becomes `mb-1 h-7 overflow-hidden px-2 text-xs font-medium text-sidebar-foreground/60 transition-opacity` (no uppercase, no tracking).
12. `AnimatedSidebarMenu`: `pillClassName="rounded-lg bg-white/5"`, remove `pillContainerClassName`.
13. `AnimatedSidebarMenuSub`: classes `relative mt-0.5 ml-5 flex min-w-0 flex-col gap-0.5 border-l border-sidebar-border pl-2`.
14. `AnimatedSidebarMenuSubButton`: add `label?: string`. Interactive class:
    `relative flex min-h-10 w-full min-w-0 items-center gap-2 rounded-lg px-2.5 text-left text-sm leading-5 outline-none text-sidebar-foreground transition-colors hover:bg-white/5 hover:text-white focus-visible:ring-2 focus-visible:ring-sidebar-ring`,
    active adds `bg-sidebar-accent hover:bg-sidebar-accent font-semibold text-white before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-r-sm before:bg-sidebar-primary`. Drop the default dot icon (render the icon span only when `icon` is given). Use `MotionLink` for `href`.
15. `AnimatedSidebarMenuButton`: add `label?: string` and `ariaControls?: string`; `textLabel = label ?? (typeof children === "string" ? children : undefined)`; pass `aria-controls={ariaControls}`. Active highlight span class: `absolute inset-0 rounded-lg bg-sidebar-accent before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-r-sm before:bg-sidebar-primary`. Interactive class:
    `relative flex min-h-10 w-full min-w-0 items-center gap-2.5 overflow-hidden rounded-lg px-3 text-left text-sm leading-5 outline-none text-sidebar-foreground transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-sidebar-ring`, active adds `font-semibold text-white`. Icon span `size-[18px]`, colour `text-sidebar-foreground/60`, active `text-white`. Chevron `text-sidebar-foreground/50`. Badge `text-sidebar-foreground/70`. Use `MotionLink` for `href`.
16. Every remaining `text-muted-foreground`, `text-foreground`, `bg-muted*`, `ring-ring` inside the sidebar parts becomes the sidebar token equivalent (`text-sidebar-foreground/60`, `text-white`, `bg-white/5`, `ring-sidebar-ring`). The trigger keeps the app ring (`ring-ring ring-offset-2 ring-offset-background`) because it lives in the top bar.

- [ ] **Step 6: Run the test** → `npx vitest run src/components/ui/animated-sidebar.test.tsx` PASS. Then `npx tsc --noEmit` clean and `npx vitest run src/app/dark-scan.test.ts src/app/contrast.test.ts` PASS.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json src/components/ui/animated-sidebar.tsx src/components/ui/animated-sidebar-utils/ease.ts src/components/ui/animated-sidebar-utils/shared-layout-bg.tsx src/components/ui/animated-sidebar.test.tsx
git commit -m "feat(ui): animated sidebar component in Delta Navy"
```

---

### Task 2: Remembered folded state

**Files:**
- Create: `src/components/shell/sidebar-state.ts`
- Test: `src/components/shell/sidebar-state.test.ts`
- Modify: `src/app/globals.css` (one first-paint rule at the end of the base layer)

**Interfaces:**
- Produces:
  - `export const SIDEBAR_KEY = "aci-sidebar";`
  - `export type SidebarStored = "collapsed" | "expanded";`
  - `export function readSidebarState(storage?: Pick<Storage, "getItem"> | null): SidebarStored` — `"collapsed"` only when the stored value is exactly `"collapsed"`; any error, null storage or other value → `"expanded"`.
  - `export function writeSidebarState(state: SidebarStored, storage?: Pick<Storage, "setItem"> | null): void` — swallows errors (private mode).
  - `export const SIDEBAR_BOOT_SCRIPT: string` — inline script text: `try{if(localStorage.getItem("aci-sidebar")==="collapsed")document.documentElement.setAttribute("data-sidebar-boot","collapsed")}catch(e){}`.
  Default `storage` argument is `globalThis.localStorage` when defined, else null.

- [ ] **Step 1: Failing tests** for: missing value → expanded; "collapsed" → collapsed; "expanded" → expanded; "COLLAPSED"/"1"/garbage → expanded; a storage whose getItem throws → expanded; write then read round-trips with a Map-backed fake; write with a throwing setItem does not throw; `SIDEBAR_BOOT_SCRIPT` contains `"aci-sidebar"` and `data-sidebar-boot` and evaluates without throwing with a fake `localStorage`/`document` (use `new Function` with stubs) setting the attribute only for "collapsed".

Run: `npx vitest run src/components/shell/sidebar-state.test.ts` → FAIL.

- [ ] **Step 2: Implement `sidebar-state.ts`** exactly to the interface above.

- [ ] **Step 3: CSS first-paint rule** appended to `src/app/globals.css`:

```css
/* Before React hydrates, a folded sidebar (remembered in localStorage) paints as the icon rail. */
@media (min-width: 768px) {
  html[data-sidebar-boot="collapsed"] [data-slot="sidebar"] {
    width: var(--sidebar-width-icon) !important;
  }
}
```

- [ ] **Step 4: Run tests** → PASS, plus `npx vitest run src/app/dark-scan.test.ts`.

- [ ] **Step 5: Commit** `feat(shell): remember the folded sidebar per browser`.

---

### Task 3: App shell on the animated sidebar

**Files:**
- Create: `src/components/shell/app-sidebar.tsx`
- Modify: `src/components/shell/sidebar.tsx` (becomes the menu content built from the component parts)
- Modify: `src/components/shell/top-bar.tsx` (toggle buttons)
- Modify: `src/components/shell/quick-actions.tsx` (folded icon form)
- Modify: `src/app/layout.tsx`
- Delete: `src/components/shell/mobile-menu.tsx`
- Test: `src/components/shell/app-sidebar.test.tsx`, `e2e/animated-sidebar.spec.ts`; update any unit test that imported `MobileMenu` or the old `Sidebar` markup.

**Interfaces:**
- Consumes: Task 1 exports (`AnimatedSidebarProvider` with `open`, `onOpenChange`, `instant`; `AnimatedSidebar`; parts; `useAnimatedSidebar`; `useAnimatedSidebarPanel`; `AnimatedSidebarTrigger` with `focusReturn`; menu buttons with `label`, `ariaControls`). Task 2 exports (`readSidebarState`, `writeSidebarState`, `SIDEBAR_BOOT_SCRIPT`).
- Produces:
  - `export function AppSidebarShell({ sidebar, children }: { sidebar: ReactNode; children: ReactNode })` (client) — the provider: `open` state starts `true`; in `useLayoutEffect` on mount, if `readSidebarState() === "collapsed"` set `instant` true and `open` false; then on the next animation frame remove `data-sidebar-boot` from `<html>` and set `instant` false. `onOpenChange` sets state and `writeSidebarState`. Provider className `flex min-h-screen w-full min-w-0 flex-col md:flex-row` (override `min-h-svh`). Also closes the phone drawer on any route change (`usePathname` + `tab` search param, inside `Suspense`).
  - `export function Sidebar({ quickActionsSlot, footerSlot }: { quickActionsSlot?: ReactNode; footerSlot?: ReactNode })` — renders `<AnimatedSidebar ariaLabel="Menu" collapsible="icon">` with header, quick actions, `<nav aria-label="Main">` menu, footer, rail; on phones also the light/dark switch.
  - `export function SidebarToggles()` (client) — the two top-bar triggers.
  - `QuickActions({ compact }: { compact?: boolean })`.

- [ ] **Step 1: Failing unit test `app-sidebar.test.tsx`** (renderToStaticMarkup inside `AnimatedSidebarProvider`; mock `next/navigation` `usePathname` → `/calendar`, `useSearchParams` → empty): the nav named Main exists; Home link `href="/"` with name not including the code; group "3 Media Spend" button has `aria-expanded="true"` (it holds the active page) and `aria-controls` pointing at its sub list id; `/calendar` link has `aria-current="page"` and its code `3.1` is inside an `aria-hidden` span with `text-sidebar-primary`; the home link "ACI Media home" exists; rendered folded (`open={false}`), the brand text and footer are hidden (`group-data-[state=collapsed]/sidebar:hidden` or not rendered) and section buttons get `aria-label`/`title` equal to the section label.

- [ ] **Step 2: Rewrite `sidebar.tsx`** using the parts:
  - Header: `Link href="/" aria-label="ACI Media home"` with `AciMark className="size-9 shrink-0"` and the name/sub-name block with `group-data-[state=collapsed]/sidebar:hidden`. Header padding keeps the mark centred in the 68 px rail (`px-4 pt-5 pb-4`; mark at x≈16 px).
  - Quick actions slot: rendered as given (layout passes it).
  - `AnimatedSidebarContent` > `<nav aria-label="Main">` > `AnimatedSidebarMenu`: for a one-page section a `AnimatedSidebarMenuButton href isActive icon label={page.label}` whose children are the code (`aria-hidden`, `w-2.5`, `text-xs tabular-nums`, active `text-sidebar-primary` else `opacity-60`) plus the label; for a group, a `AnimatedSidebarMenuButton ariaExpanded ariaControls icon label={section.label}` (children: visible code + label, as today) and `AnimatedSidebarMenuSub id open` with `AnimatedSidebarMenuSubButton href isActive label={page.label}` rows (children: `aria-hidden` code `w-6` + label). Keep today's open-group logic (`NavList`): a group starts open when it holds the active page; opening/closing is free; the group the active page moves into opens. When folded, clicking a group always opens it (never closes) — the component unfolds the panel.
  - Keep `CurrentNavList` reading path and tab inside `Suspense` with a `NavList active={null}` fallback, and the same `ICONS` map.
  - `AnimatedSidebarFooter` (no border, `p-0`) holds `footerSlot`, hidden when folded; below it, only when `useAnimatedSidebar().isMobile`, `<div className="border-t border-sidebar-border px-1.5 py-2"><ThemeToggle variant="menu" /></div>`.
  - `AnimatedSidebarRail` last.
- [ ] **Step 3: `quick-actions.tsx`**: `compact` renders the trigger as a 40 px square `rounded-lg` icon button (Plus icon, `aria-label="Quick actions"`, `title="Quick actions"`), same menu. The layout's slot wrapper reads the panel: create a tiny client `SidebarQuickActions` inside `sidebar.tsx` (or app-sidebar) that renders `<QuickActions compact={collapsed} />` with padding `px-4 pb-4` (expanded) / `px-3.5 pb-4` (folded). The admin gate (`AdminOnly`) stays in the layout around it.
- [ ] **Step 4: `top-bar.tsx`**: replace `menuSlot` with `<SidebarToggles />`:
  - desktop: `AnimatedSidebarTrigger focusReturn={false} className="hidden md:inline-flex -ml-2 text-muted-foreground hover:bg-accent hover:text-foreground"` with `PanelLeft` icon and `aria-label` "Collapse sidebar" when open, "Expand sidebar" when folded (from `useAnimatedSidebar().open`); `title` shows the shortcut ("Ctrl+B").
  - phone: `AnimatedSidebarTrigger aria-label="Menu" className="md:hidden -ml-2 h-10 w-auto gap-2 px-2 text-sm font-medium text-foreground hover:bg-accent"` with `Menu` icon and the visible word "Menu".
  - A thin divider after the toggle on desktop (`hidden md:block h-5 w-px bg-border`). Remove the `menuSlot` prop.
- [ ] **Step 5: `layout.tsx`**: add `<head><script dangerouslySetInnerHTML={{ __html: SIDEBAR_BOOT_SCRIPT }} /></head>` (the CSP has no `script-src`, so inline is allowed; `<html>` already has `suppressHydrationWarning`). Body: `<ThemeProvider><AppSidebarShell sidebar={<Sidebar quickActionsSlot={…} footerSlot={…} />}><main className="min-w-0 flex-1"><TopBar adminSlot={…} /><div …>{children}</div></main></AppSidebarShell>…`. The sidebar renders once (desktop aside or phone drawer, chosen on the client), so `DataUpdatedLine` renders once. Remove the old `<aside>` and `MobileMenu`. Delete `mobile-menu.tsx`.
- [ ] **Step 6: e2e `e2e/animated-sidebar.spec.ts`** (follow `e2e/phase3-shell.spec.ts` for setup and helpers):
  1. 1440×900: the sidebar `[data-slot=sidebar]` is 256 px wide; click "Collapse sidebar" → after the spring settles it is 68 px, the Main nav's section buttons are visible with names, "Consumer Brands" text is hidden, the page content's left edge moved left; the button is now "Expand sidebar" with `aria-expanded="false"`.
  2. Reload → the sidebar is 68 px at `domcontentloaded` (before waiting for idle) and stays 68 px; `localStorage["aci-sidebar"] === "collapsed"`.
  3. Press `Control+B` → 256 px; storage `"expanded"`.
  4. Fold, click the "Media Spend" group icon → sidebar unfolds and the group is expanded showing "Monthly Activity Calendar".
  5. Click a sub-page link → URL changes client-side (no full reload: a `window.__marker` set before the click survives), and the link has `aria-current="page"`.
  6. 375×812: no `[data-slot=sidebar]` aside visible; button "Menu" opens dialog "Menu"; it contains the nav "Main" and the light/dark switch; Escape closes it and focus returns to "Menu"; open again, click "Billing & Statement" then a page link → the dialog closes and the URL changes; `document.documentElement.scrollWidth <= 375`.
  7. With `reducedMotion: "reduce"` the fold completes within one frame (width 68 px right after the click).
- [ ] **Step 7: Run** `npx vitest run`, `npx tsc --noEmit`, `npx eslint src`, then Playwright: `npx playwright test e2e/animated-sidebar.spec.ts e2e/phase3-shell.spec.ts e2e/dark-mode.spec.ts e2e/phase3-walk.spec.ts e2e/settings.spec.ts e2e/phase2c-names.spec.ts e2e/layout-alignment.spec.ts`. All pass. If an existing spec relied on markup that changed (not on the kept names), update the spec minimally and say why in the report.
- [ ] **Step 8: Commit** `feat(shell): sidebar folds to an icon rail with Ctrl+B, animated, remembered`.
