# Delta Navy restyle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the app from the violet Mixpanel accent to the Delta Navy palette (navy ink and sidebar, green actions) and restyle the shared components to the approved component sheet.

**Architecture:** Tokens first (`src/app/globals.css`), then each shared component in its own file. Pages already use the tokens and shared parts, so they pick up the change without page edits, apart from a handful of hard-coded violet pills.

**Tech Stack:** Next.js 16, React 19, Tailwind 4 (tokens via `@theme inline`), base-ui, class-variance-authority, Vitest (`renderToStaticMarkup` class tests), Playwright.

Spec: `docs/spine/specs/2026-12-08-delta-navy-restyle-design.md`. Visual target: the "Delta Navy components" board on https://claude.ai/artifact/PhF3c6rYi7Fa6vDWHvC41d.

## Global Constraints

- Corners: 8 px (`rounded-lg`, `--radius: 0.5rem` stays) on buttons, triggers, menus, inputs, segmented tracks, dialogs, cards. Badges and segments inside a track and menu items: 6 px (`rounded-md`). No `rounded-full` on any button, trigger, segmented control or badge in the files this plan touches (the sparkline dot, avatars and status dots are not buttons and may stay round).
- Main action is green: light `#007F48` (hover `#00733F`, pressed `#00663A`, text `#FFFFFF`); dark `#3DD68C` (hover `#5BE0A0`, pressed `#2FBF7A`, text `#0B1B2E`). Always through tokens (`bg-primary`, `hover:bg-primary-hover`, `active:bg-primary-pressed`), never raw hex in components.
- Ink `#0E2A47`, muted text `#4E6178`, border `#D4DCE5`, field edge `#C5D0DC`, canvas `#F5F7FA`, hover tint `#EEF2F6`.
- Media and channel colours (`src/lib/channel-colors.ts` MEDIUM_*, CHANNEL_COLORS, chart-2..chart-5, OOH SERIES_BG, export NAMED colours) do not change.
- Layout, spacing, sizes (h-10 / h-9 / h-8), copy, routes and `data-testid`s do not change. The spacing branch's 40 px header controls and the e2e layout guard must keep passing.
- Every fixed light colour class in a dark-scan folder needs its `dark:` pair (`src/app/dark-scan.test.ts`). Prefer tokens, which need no pair.
- Text pairs meet WCAG AA 4.5:1 in both themes (the contrast test in Task 1 enforces the key pairs).
- `old-*` pages are out of scope.

**Security constraints.** This branch changes styling only. No route, upload, cookie, auth, dependency or data change. No secrets. Tests never touch `D:/media-mind-data`; unit tests read only source files; e2e uses its own temp store on port 3100.

---

### Task 1: Delta Navy palette tokens, contrast test, export billed colour

**Files:**
- Modify: `src/app/globals.css` (`@theme inline`, `:root`, `.dark`)
- Create: `src/app/contrast.test.ts`
- Modify: `src/lib/export/chart-colors.ts:8` (CHART_PALETTE[0] only)
- Modify (only if its pinned value changes): `src/app/theme-tokens.test.ts`

**Interfaces:**
- Produces Tailwind colours later tasks use: `primary-hover`, `primary-pressed`, `success`, `success-foreground`, `warning`, `warning-foreground`, `danger`, `danger-foreground` (plus all existing tokens with new values).

- [ ] **Step 1: Write the failing contrast test** `src/app/contrast.test.ts`. It reads `globals.css`, takes a token value from the `:root` or `.dark` block (same `block`/`value` helpers as `theme-tokens.test.ts`), converts hex (`#RRGGBB`) or `oklch(L C H)` to sRGB, and asserts WCAG contrast. Conversion code to use:

```ts
const hexRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const oklchRgb = (v: string) => {
  const [L, C, H] = v.match(/^oklch\(([\d.]+)%?\s+([\d.]+)\s+([\d.]+)/)!.slice(1).map(Number);
  const l0 = L > 1 ? L / 100 : L, a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
  const l = (l0 + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (l0 - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (l0 - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return lin.map((c) => Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)));
};
const lum = (rgb: number[]) => { const [r, g, b] = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (x: string, y: string) => { const [p, q] = [x, y].map((v) => lum(v.startsWith("#") ? hexRgb(v) : oklchRgb(v))); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };
```

  Pairs, each checked in `:root` and `.dark`, each `>= 4.5`: foreground/background, foreground/card, muted-foreground/card, muted-foreground/background, primary-foreground/primary, primary/card (links), accent-foreground/accent, sidebar-foreground/sidebar, sidebar-primary-foreground/sidebar-primary, success-foreground/success, warning-foreground/warning, danger-foreground/danger. Plus one exact check: `value(":root","primary")` is `#007F48` and `value(".dark","primary")` is `#3DD68C`.

- [ ] **Step 2: Run it, expect FAIL** (`npx vitest run src/app/contrast.test.ts`): primary is still violet and the success/warning/danger tokens do not exist.

- [ ] **Step 3: Change the tokens.** In `@theme inline` add:
  `--color-primary-hover: var(--primary-hover); --color-primary-pressed: var(--primary-pressed); --color-success: var(--success); --color-success-foreground: var(--success-foreground); --color-warning: var(--warning); --color-warning-foreground: var(--warning-foreground); --color-danger: var(--danger); --color-danger-foreground: var(--danger-foreground);`
  Replace the `:root` comment with "Delta Navy: Mist canvas, navy ink and sidebar, green actions (spec 2026-12-08)." and set:
  `--background:#F5F7FA; --foreground:#0E2A47; --card:#FFFFFF; --card-foreground:#0E2A47; --popover:#FFFFFF; --popover-foreground:#0E2A47; --primary:#007F48; --primary-foreground:#FFFFFF; --primary-hover:#00733F; --primary-pressed:#00663A; --secondary:#F5F7FA; --secondary-foreground:#0E2A47; --muted-foreground:#4E6178; --accent:#EEF2F6; --accent-foreground:#0E2A47; --destructive:#B91C1C; --border:#D4DCE5; --input:#C5D0DC; --ring:#007F48; --chart-1:#007F48; --success:#E3F4EA; --success-foreground:#00663A; --warning:#FDF0D5; --warning-foreground:#7A4A00; --danger:#FBDCDC; --danger-foreground:#8A1C1C; --sidebar:#0E2A47; --sidebar-foreground:#C8D3DE; --sidebar-primary:#3DD68C; --sidebar-primary-foreground:#0E2A47; --sidebar-accent:#173A5E; --sidebar-accent-foreground:#FFFFFF; --sidebar-border:#1E4167; --sidebar-ring:#3DD68C;`
  Leave `--muted`, `--muted-strong`, `--chart-2..5`, `--radius` as they are.
  In `.dark` (comment: "Delta Navy dark: deep navy canvas, bright green actions with navy text; the sidebar matches light.") set:
  `--background:#0B1B2E; --foreground:#E6ECF2; --card:#10243A; --card-foreground:#E6ECF2; --popover:#10243A; --popover-foreground:#E6ECF2; --primary:#3DD68C; --primary-foreground:#0B1B2E; --primary-hover:#5BE0A0; --primary-pressed:#2FBF7A; --secondary:#173A5E; --secondary-foreground:#E6ECF2; --muted-foreground:#9FB1C4; --accent:#173A5E; --accent-foreground:#E6ECF2; --border:oklch(1 0 0 / 10%); --input:oklch(1 0 0 / 16%); --ring:#3DD68C; --chart-1:#3DD68C; --success:#12382A; --success-foreground:#7FE0AE; --warning:#3A2E10; --warning-foreground:#F2C14E; --danger:#3F1A17; --danger-foreground:#F5A99F;` and the same eight sidebar values as light. Leave dark `--muted`, `--muted-strong`, `--destructive`, `--chart-2..5` as they are.

- [ ] **Step 4: Export billed colour.** `src/lib/export/chart-colors.ts:8`: change only the first entry `"#5b4bd8"` to `"#007F48"`; update the billing builder comment if it names violet. Run `npx vitest run src/lib/export src/server/download` and update any expectation that pinned `#5b4bd8` to `#007F48`.

- [ ] **Step 5: Run** `npx vitest run src/app` (contrast, theme-tokens, dark-scan). Expect PASS. If a pair fails, adjust only that token toward more contrast and note it in the report.

- [ ] **Step 6: Commit** `feat(theme): Delta Navy palette tokens with a WCAG contrast test`.

---

### Task 2: Buttons and badges

**Files:**
- Modify: `src/components/ui/button.tsx`, `src/components/ui/badge.tsx`
- Modify: `src/app/(modules)/atl/controls.tsx` (SHOW only)
- Modify (violet pills to the neutral badge look): `src/app/(modules)/billing/bills-table.tsx:86`, `competitors/media-entries.tsx:70`, `digital/digital-entries.tsx:90`, `performance/performance-results.tsx:73`, `spend/spend-entries.tsx:87`
- Test: `src/components/ui/button.test.ts`, create `src/components/ui/badge.test.ts`

**Interfaces:**
- Consumes: Task 1 tokens `primary-hover`, `primary-pressed`, `success*`, `warning*`, `danger*`.
- Produces: `badgeVariants` variants `success | warning | danger | neutral | navy` (existing variants stay).

- [ ] **Step 1: Failing tests.** In `button.test.ts` add: every variant and size of `buttonVariants` contains `rounded-lg` and not `rounded-full`; default contains `bg-primary`, `hover:bg-primary-hover`, `active:bg-primary-pressed`; the base has `focus-visible:ring-2`, `focus-visible:ring-ring`, `focus-visible:ring-offset-2` and `focus-visible:ring-offset-background`; outline and secondary contain `border-input`, `bg-card`, `hover:bg-secondary`. Keep the existing test. In `badge.test.ts`: the base has `rounded-md`, `h-6`, `font-semibold`, not `rounded-4xl`; `success` gives `bg-success text-success-foreground`, `warning` and `danger` likewise, `neutral` gives `bg-accent text-accent-foreground`, `navy` gives `bg-foreground text-background`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Button.** In the base string replace `rounded-full` with `rounded-lg`, `font-medium` with `font-semibold`, and the focus part `focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50` with `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background`. Variants:
  - default: `bg-primary text-primary-foreground shadow-xs hover:bg-primary-hover active:bg-primary-pressed`
  - outline: `border-input bg-card text-secondary-foreground shadow-[0_1px_1px_rgb(14_42_71/0.05)] hover:bg-secondary hover:text-foreground aria-expanded:border-ring aria-expanded:ring-3 aria-expanded:ring-ring/20 dark:bg-input/30 dark:hover:bg-input/50`
  - secondary: `border-input bg-card text-secondary-foreground shadow-xs hover:bg-secondary aria-expanded:bg-secondary`
  - ghost: `hover:bg-accent hover:text-accent-foreground aria-expanded:bg-accent aria-expanded:text-accent-foreground`
  - destructive: keep, link: `text-primary underline underline-offset-4 hover:text-primary-hover`
  - sizes: replace every `in-data-[slot=button-group]:rounded-full` with `in-data-[slot=button-group]:rounded-md`.
  Disabled stays `disabled:opacity-50`.
- [ ] **Step 4: Badge.** Base: replace `h-5` with `h-6`, `rounded-4xl` with `rounded-md`, `px-2 py-0.5` with `px-2`, `font-medium` with `font-semibold`. Add variants `success: "bg-success text-success-foreground"`, `warning: "bg-warning text-warning-foreground"`, `danger: "bg-danger text-danger-foreground"`, `neutral: "bg-accent text-accent-foreground"`, `navy: "bg-foreground text-background"`.
- [ ] **Step 5: SHOW** in `atl/controls.tsx`: `rounded-lg`, `font-semibold`, `hover:bg-primary-hover active:bg-primary-pressed`, focus `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background`.
- [ ] **Step 6: Violet pills.** In each of the five files replace the violet classes (`bg-violet-100 text-violet-…` and any `dark:` violet pair) with `bg-accent text-accent-foreground` and change that pill's `rounded-full` to `rounded-md` (keep its size and text).
- [ ] **Step 7: Run** `npx vitest run src/components/ui src/app` and the tests next to the five files. Expect PASS.
- [ ] **Step 8: Commit** `feat(ui): 8 px green buttons and toned badges`.

---

### Task 3: Menus, selects, fields, Business filter, Download

**Files:**
- Modify: `src/components/ui/dropdown-menu.tsx`, `src/components/ui/select.tsx`, `src/components/ui/input.tsx`, `src/components/ui/textarea.tsx`
- Modify: `src/app/(modules)/atl/controls.tsx` (SELECT, FIELD)
- Modify: `src/components/shell/business-filter-control.tsx`, `src/components/shell/download-menu.tsx`
- Test: create `src/components/ui/menu-fields.test.tsx`

**Interfaces:**
- Consumes: Task 2 `buttonVariants({ variant: "outline", size: "lg" })` (green edge and ring while open via `aria-expanded`).
- Produces: `MENU_POPUP` class string exported from `dropdown-menu.tsx`, reused by `select.tsx`.

- [ ] **Step 1: Failing tests** (`renderToStaticMarkup` or the exported strings): `MENU_POPUP` contains `rounded-lg`, `border`, `border-border`, `p-1.5`, `shadow-[0_12px_28px_-8px_rgb(14_42_71/0.22),0_2px_6px_rgb(14_42_71/0.06)]` and not `ring-1`; Input and Textarea render `rounded-lg`, `border-input`, `focus-visible:border-ring`, `focus-visible:ring-3`, `focus-visible:ring-ring/20`, `aria-invalid:border-destructive`, `placeholder:text-[#5F7084]` with `dark:placeholder:text-muted-foreground`; Input renders `h-10`; `SELECT` contains `border-input` and not `border-gray-300`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Menus.** In `dropdown-menu.tsx` define and export `MENU_POPUP = "rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-[0_12px_28px_-8px_rgb(14_42_71/0.22),0_2px_6px_rgb(14_42_71/0.06)] dark:shadow-[0_12px_28px_-8px_rgb(0_0_0/0.5)]"` and use it in the content and sub-content popups in place of `rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10` (and the `shadow-lg ring-1 ring-foreground/10` variant). Items, sub-trigger, checkbox and radio items: `min-h-9 rounded-md px-2.5` in place of `rounded-md px-1.5 py-1`; highlight stays `focus:bg-accent focus:text-accent-foreground`. Checked radio and checkbox items: add `data-checked:font-semibold`, and the indicator icon gets `text-primary`. Label: `px-2.5 pt-2 pb-1 text-xs font-semibold text-muted-foreground`. Separator: `-mx-1.5 my-1.5 h-px bg-border`.
- [ ] **Step 4: Select.** Popup uses `MENU_POPUP` (keep its own animation and positioning classes). Items as menu items, check icon `text-primary`, chosen item `data-selected:font-semibold`. Trigger: `h-10 rounded-lg border-input bg-card` with the field focus classes from Step 5 and `data-popup-open:border-ring data-popup-open:ring-3 data-popup-open:ring-ring/20`.
- [ ] **Step 5: Fields.** Input: `h-10 rounded-lg border border-input bg-card px-3 text-sm shadow-xs placeholder:text-[#5F7084] dark:placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/15 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100` (keep its file input and other existing behaviour classes). Textarea: the same without `h-10`. `atl/controls.tsx` SELECT: replace `border-gray-300` and `dark:border-input` with `border-input`, focus `focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20`. FIELD: `text-gray-600 … dark:text-muted-foreground` becomes `text-foreground font-semibold` (keep `text-xs`, layout and `max-sm:w-full`).
- [ ] **Step 6: Business filter and Download.** Business filter: item class `min-h-9`; drop its own `hover:bg-accent hover:text-accent-foreground` (the menu item has it); search field `h-9`. Download: ITEM `min-h-9`. Both triggers keep `buttonVariants({ variant: "outline", size: "lg" })`, which now shows the green edge while open.
- [ ] **Step 7: Run** `npx vitest run src/components src/app` plus `npx playwright test e2e/layout-alignment.spec.ts`. Expect PASS.
- [ ] **Step 8: Commit** `feat(ui): menus, selects and fields in Delta Navy`.

---

### Task 4: Segmented control, tabs, cards, stat card, table

**Files:**
- Modify: `src/components/data/segmented.tsx`, `src/components/ui/tabs.tsx`, `src/components/ui/card.tsx`, `src/components/data/stat-card.tsx`, `src/components/ui/table.tsx`
- Test: `src/components/data/segmented.test.tsx`, `src/components/data/stat-card.test.tsx`, create `src/components/ui/tabs-table.test.tsx`

**Interfaces:**
- Consumes: Task 1 tokens.
- Produces: nothing new; same exports.

- [ ] **Step 1: Failing tests.** Segmented: group has `rounded-lg`, `bg-accent`, `border-border`, `p-[3px]`, `gap-0.5`; an item has `h-8` and `rounded-md`; the chosen item has `bg-card`, `text-foreground`, `font-semibold` and `shadow-[0_1px_2px_rgb(14_42_71/0.14),0_0_0_1px_var(--color-border)]`; the others have `text-muted-foreground`. Tabs: a line-variant active trigger has the green underline class `data-active:shadow-[inset_0_-2px_0_var(--color-primary)]`. StatCard with `tone="accent"` renders `shadow-[inset_0_3px_0_#00A55D]`; neutral does not. Card has `rounded-lg`, `border`, `border-border`, `shadow-[0_1px_2px_rgb(14_42_71/0.05)]`. TableHead has `bg-muted`, `text-xs`, `font-semibold`, `text-muted-foreground`; TableRow has `hover:bg-muted/60`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Segmented.** group: `inline-flex h-10 shrink-0 items-center gap-0.5 overflow-hidden rounded-lg border border-border bg-accent p-[3px] text-sm`. item: `inline-flex h-8 items-center rounded-md px-3.5 whitespace-nowrap transition-colors` plus chosen `bg-card font-semibold text-foreground shadow-[0_1px_2px_rgb(14_42_71/0.14),0_0_0_1px_var(--color-border)]` or other `font-medium text-muted-foreground hover:text-foreground`. Remove the gray and dark-gray pairs the old item had. Keep the overall 40 px height from the spacing branch (`h-10` on the group; check `segmented.test.tsx` from that branch still passes or update its expectation to the group height).
- [ ] **Step 4: Tabs.** List default variant: `rounded-lg border border-border bg-accent p-[3px]`; default trigger active: `data-active:bg-card data-active:text-foreground data-active:shadow-xs`. Line variant: list `gap-6 border-b border-border`, trigger `rounded-none px-0 pb-3 font-semibold text-muted-foreground data-active:text-foreground data-active:shadow-[inset_0_-2px_0_var(--color-primary)]` (remove the old line-variant `after:` underline classes if any).
- [ ] **Step 5: Card and stat card.** Card root: keep its layout, ensure `rounded-lg border border-border bg-card shadow-[0_1px_2px_rgb(14_42_71/0.05)]` (replace `ring-1 ring-foreground/10` if present). StatCard: TONE gets an `edge` field, `""` for every tone except accent `shadow-[inset_0_3px_0_#00A55D]`; add it to `base`. Neutral dot stays.
- [ ] **Step 6: Table.** TableHead: `h-10 bg-muted px-3 text-xs font-semibold text-muted-foreground` (keep alignment classes). TableRow: `border-b border-border hover:bg-muted/60`. TableCell keeps its padding and `tabular-nums` where it has it. Check the pages that pass their own head classes (`home-body.tsx` brand table) still read well; do not edit pages unless a head becomes unreadable.
- [ ] **Step 7: Run** `npx vitest run src/components src/app`. Expect PASS.
- [ ] **Step 8: Commit** `feat(ui): segmented, tabs, cards and tables in Delta Navy`.

---

### Task 5: Sidebar with the ACI mark, top bar, Quick actions, dialog, toast, empty state

**Files:**
- Create: `src/components/shell/aci-mark.tsx`
- Modify: `src/components/shell/sidebar.tsx`, `src/components/shell/top-bar.tsx`, `src/components/shell/quick-actions.tsx`, `src/components/ui/dialog.tsx`, `src/components/ui/sonner.tsx`, `src/components/data/no-data-yet.tsx`
- Modify: `src/app/dark-scan.test.ts` (only the Quick actions ALLOW entries, if the classes they name change)
- Test: create `src/components/shell/aci-mark.test.tsx`; extend existing shell tests where present

**Interfaces:**
- Produces: `export function AciMark({ className }: { className?: string })`, an inline SVG (`viewBox="25 25 450 450"`, `aria-hidden`), green circle `#00A55D` and white letters.

- [ ] **Step 1: Failing tests.** AciMark renders an `svg` with `viewBox="25 25 450 450"`, `aria-hidden="true"`, 8 `path` elements, 4 with `fill="#00A55D"` and 4 with `fill="#FFFFFF"`, and no `id` attributes. Sidebar renders AciMark inside the home link and no "A" tile (`bg-sidebar-primary` tile gone). Dialog overlay has `bg-[#0E2A47]/45`; dialog content has `rounded-lg`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: AciMark.** Source paths: `C:/Users/Sadri/AppData/Local/Temp/claude/66de2eb4ec382277/cfcea149-46d6-43ca-b8a9-643115ebebf1/scratchpad/navy/aci-logo-symbol.txt` (8 `<path>`; `fill="var(--lg)"` becomes `fill="#00A55D"`, `fill="var(--lw)"` becomes `fill="#FFFFFF"`, drop the `id` attributes). Write them as JSX `<path fill=… d=… />` in `aci-mark.tsx`, with a one-line comment that it is the ACI Group mark from `Asset/Aci-Group-Logo-Vector`, watermark removed.
- [ ] **Step 4: Sidebar.** Replace the "A" span with `<AciMark className="size-9 shrink-0" />`. ROW: `rounded-lg` in place of `rounded-md`, hover `hover:bg-white/5 hover:text-white`. ACTIVE: `bg-sidebar-accent font-semibold text-white` plus the left edge `before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-r-sm before:bg-sidebar-primary`. The page code number of the active row: `text-sidebar-primary opacity-100` (others keep `opacity-60`).
- [ ] **Step 5: Top bar.** Date chip: `rounded-lg` in place of `rounded-full`, `text-muted-foreground` (drop the gray/dark pair). "BDT · with VAT": `rounded-md bg-success font-semibold text-success-foreground` in place of `rounded-full bg-accent font-medium text-accent-foreground`. Breadcrumb chevron: `text-muted-foreground/60` (drop the gray/dark pair).
- [ ] **Step 6: Quick actions.** Trigger: `rounded-lg` in place of `rounded-full`, keep white on navy; update the matching `dark-scan.test.ts` ALLOW `line` text if it quoted `rounded-full bg-white text-sm`.
- [ ] **Step 7: Dialog.** Overlay: `bg-[#0E2A47]/45` (dark: `dark:bg-black/60`), keep blur if present. Content: `rounded-lg`, `shadow-[0_24px_48px_-12px_rgb(14_42_71/0.35)]` in place of its ring, keep sizes. Footer buttons unchanged (they already use Button).
- [ ] **Step 8: Toast.** In `sonner.tsx` set `--normal-bg: "#0E2A47"`, `--normal-text: "#FFFFFF"`, `--normal-border: "#1E4167"`; success icon `text-[#3DD68C]`, warning icon `text-[#F2C14E]`, error icon `text-[#F5A99F]`.
- [ ] **Step 9: Empty state.** `no-data-yet.tsx`: its card or box uses `rounded-lg border border-dashed border-[#AEBCCB] bg-card dark:border-input` (keep content and the `buttonVariants({ size: "lg" })` link).
- [ ] **Step 10: Run** `npx vitest run src` and `npx playwright test e2e/layout-alignment.spec.ts e2e/shell*.spec.ts` (whichever shell specs exist). Expect PASS.
- [ ] **Step 11: Commit** `feat(shell): ACI mark, navy sidebar, top bar, dialog, toast and empty state in Delta Navy`.
