# Animated sidebar (Delta Navy) — design

Date: 8 Dec 2026. Branch: `animated-sidebar` (from main 74166cc).

## Why

Sadril supplied an animated sidebar component (beui.dev "animated-sidebar", kept as
`docs/spine/reference/animated-sidebar.source.tsx.txt`) and asked to update the app's sidebar with it
"without breaking the brand guideline". The brand is Delta Navy (spec 2026-12-08-delta-navy-restyle-design.md).

## Decisions (asked and answered)

1. A folded sidebar is remembered on that computer and browser (answer: "Remember it").

## Decisions taken without asking (≥90% confident, stated as assumptions)

- The component goes into `src/components/ui/animated-sidebar.tsx` (the shadcn `ui` alias), adapted to the brand.
  Its two missing helpers are written by us in `src/components/ui/animated-sidebar-utils/` (`ease.ts`,
  `shared-layout-bg.tsx`).
- New dependency: `motion` (the Framer Motion successor, imported from `motion/react`). Icons stay lucide.
- The app shell (`src/app/layout.tsx`, `src/components/shell/sidebar.tsx`, `mobile-menu.tsx`, `top-bar.tsx`) is
  rebuilt on the component. The menu content is unchanged: the same 7 PRD sections, pages, codes, icons, quick
  actions and "Data updated" footer.

## What the person sees

Desktop and tablet (768 px and up):
- Full sidebar, 256 px wide, as today: ACI mark and name, Quick actions (admin only), the 7 sections with their
  codes, sub-pages under groups, the Data updated line at the bottom.
- A toggle button at the far left of the top bar (lucide `PanelLeft`, 40 px, 8 px corners, label
  "Collapse sidebar" / "Expand sidebar", `aria-expanded`). Ctrl+B (⌘B on Mac) also toggles. The sidebar's right
  edge is a thin click strip that toggles too (mouse only, as in the component).
- Folded, the sidebar is a 68 px icon rail: the ACI mark only, Quick actions as a 40 px "+" icon button, one icon
  per section, no codes, no sub-pages, no footer. Each icon shows its name on hover (title) and has it as its
  accessible name. The active section's icon sits on the active highlight.
- Clicking a group's icon in the rail unfolds the sidebar and opens that group.
- Width change uses the component's critically-damped spring; labels fade; sub-page lists unfold with the
  component's clip animation; the active highlight slides between rows (shared layout); a soft hover highlight
  follows the pointer. With "reduce motion" on, all of this is instant or a short fade.
- The choice is remembered in `localStorage` key `aci-sidebar` (`"collapsed"` or `"expanded"`). A first visit is
  expanded. Reloading a folded sidebar shows it folded from the first paint, with no visible jump: an inline
  script in `<head>` sets `data-sidebar="collapsed"` on `<html>` before paint, CSS uses that for the first-paint
  width, and the provider reads the stored value on mount without animating.

Phones (below 768 px):
- No rail. The top bar keeps its "Menu" button (same name, so tests keep working). It opens the component's
  slide-in drawer from the left: role dialog named "Menu", 288 px (max 88 % of the screen), focus trapped,
  Escape and the scrim close it, page scroll locked, focus returns to the Menu button.
- The drawer holds the full sidebar content plus the light/dark switch at the bottom, as the current drawer does.
- Choosing any link closes the drawer; so does any route change.

## Brand rules the adaptation must follow (Delta Navy)

- Panel: `bg-sidebar` (#0E2A47) with `text-sidebar-foreground`, in light and dark mode. Never `bg-background`.
  Border on the panel edge: `border-sidebar-border`.
- Corners: 8 px (`rounded-lg`) on rows, buttons, highlights and the toggle. No `rounded-xl` / `rounded-2xl`
  anywhere in the component or shell.
- Active row: `bg-sidebar-accent`, white semibold text, and the 3 px green left edge (`bg-sidebar-primary`,
  #3DD68C) as today. The code number of the active page stays green.
- Hover: `bg-white/5` and white text (the shared hover highlight uses `bg-white/5`).
- Focus: `focus-visible:ring-2 ring-sidebar-ring` inside the sidebar; the top-bar toggle uses the app ring
  (`ring-ring ring-offset-2 ring-offset-background`).
- Rows stay at least 40 px tall (today's Fitts rule); sub-page rows too.
- Group labels: no uppercase tracked micro-labels are added (none exist today).
- Phone scrim: navy `bg-[#0E2A47]/45` (same as the dialog overlay), not black.
- Links navigate with Next.js `Link` (client navigation, prefetch), never a bare `<a href>`.
- Accessible names stay: `navigation` "Main", the home link "ACI Media home", the "Menu" button and "Menu" dialog.
  Page links keep `aria-current="page"` and hide the code number from their name, as today.

## Out of scope

- Changing the menu content, page names, codes, icons or order.
- The top bar's other contents, the page area, any page.
- A light-coloured sidebar, floating or inset variants (the component's other variants stay unused).
- Per-user (server-side) storage of the folded state.

## Risks

- Hydration: the server always renders the expanded sidebar; the client may fold it on mount. The first-paint CSS
  rule hides the difference; the provider must not animate that first sync.
- `motion` adds weight to the client bundle (shell only).
- Existing e2e tests reference the Main nav, the Menu button and Menu dialog; names are kept so they pass.

## Tests

- Unit (Vitest): the stored-state helper (read/write `aci-sidebar`, bad values fall back to expanded); the
  component's brand classes (no `rounded-xl`, `bg-sidebar`, active edge) via renderToStaticMarkup; the rail shows
  icons with accessible names when folded.
- dark-scan and contrast tests keep passing.
- e2e (Playwright, temp store): fold with the top-bar button → rail 68 px, labels hidden, main content wider;
  reload → still folded at first paint; Ctrl+B unfolds; clicking a group icon in the rail unfolds and opens it;
  phone 375 px: Menu opens the drawer, a link closes it, theme switch present, no sideways scroll. Existing
  shell, dark-mode and walk specs pass unchanged.

## Security

Client-only UI state in `localStorage`; no cookie, route, auth or data change. One new dependency (`motion`):
`npm audit --omit=dev` must show no High/Critical advisory for it.
