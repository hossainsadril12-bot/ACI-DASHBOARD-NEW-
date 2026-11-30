# Light and dark mode toggle (tracker p3-20)

Approved by Sadril on 30 Nov 2026: "Now, in Phase 3". The toggle sits in the top bar. The shell and every PRD page get dark colours. Old pages, which Phase 6 deletes, are not converted and may look mixed in dark mode until Phase 6.

## Decisions

- **Toggle**
  - It is one icon button in the top bar, next to the date chip. It also appears in the phone menu.
  - It shows a moon in light mode and a sun in dark mode. Its accessible name is "Dark mode" or "Light mode", whichever it switches to. It is at least 40px.
  - The choice is remembered per browser by `next-themes`, already a dependency, with `attribute="class"` and storage key `aci-theme`.
  - The first visit follows the device setting (`defaultTheme="system"`, `enableSystem`).
  - There is no flash of the wrong theme. `next-themes` runs its script, and `<html suppressHydrationWarning>` is set.
- **Dark palette.** It is our own, in the same family as light: navy and slate, not the shadcn greys.
  - The canvas is a deep navy, about oklch(0.17 0.02 260).
  - Cards are one step lighter, about oklch(0.21 0.025 260).
  - Borders are about oklch(1 0 0 / 9%).
  - Text is about oklch(0.95 0.01 260), and muted text about oklch(0.72 0.02 260).
  - The violet accent stays violet. Primary is about oklch(0.65 0.2 280) with navy text, about oklch(0.17 0.02 260), which meets AA (5.5:1); white text would be 3.4:1.
  - Total and grand total rows share one band, `muted-strong`: exactly gray-200 in light, so light mode does not change, and about oklch(0.33 0.03 260) in dark, a step above `muted` (business totals, table heads), so the grand total stands out.
  - The sidebar stays the dark navy it already is, so it looks the same in both modes.
- **Colours keep their meaning.**
  - Medium colours stay: TV teal, Digital rose, Print amber, OOH sky. The same goes for the channel, platform and billing status colours, and his legend colours on 5.4.
  - A solid colour bar or dot is unchanged. The one exception is TikTok's near-black (gray-800), which is under 3:1 on the dark card and read as an empty box: in dark mode it is a light grey (gray-300).
  - Pale tints become dark tints. For example, `bg-amber-50` becomes `dark:bg-amber-950/40` (the unpaid row tint, the "check" tag, the not-on-air states). Tint text gets `dark:` shades that keep AA contrast.
- **Fixed light colours become theme tokens on PRD pages:**
  - `bg-white` becomes `bg-card`;
  - `text-gray-900/800/700` becomes `text-foreground`;
  - `text-gray-600/500/400` becomes `text-muted-foreground`;
  - `bg-gray-50/100` becomes `bg-muted`;
  - `border-gray-*` and `divide-gray-*` become `border-border` and `divide-border`;
  - chart tracks become `bg-muted`.
  Where a token does not fit, use a `dark:` pair.
- **Scope.**
  - The shell: sidebar, top bar, phone menu, page header, Business filter, quick actions, being-built page and NoDataYet.
  - Shared data components.
  - Pages 1, 2.1, 2.2, 2.4, 3.1, 3.2, 4.x, 5.1 to 5.4, 6.1 to 6.4, 7.2, 7.3 and sign-in.
  - The error page and the not-found page.
  - Out of scope, not converted: old-home, old-settings, competitors, plan, spend, performance, digital (old) and uploads (old). They are not in the sidebar. They may look mixed in dark mode (dark canvas, light cards) until Phase 6 deletes them.
- **Contrast.** Body text, card text, table text, tags and chart labels meet WCAG AA (4.5:1) in dark mode. Large numbers and graphics meet 3:1.

## Tests

- **Unit: a source scan.** It reads every string and template literal with the TypeScript parser, so comments and JSX text never count.
  - No in-scope folder or file uses `bg-white`, or a `text`, `bg`, `border` (side borders too), `divide`, `ring`, `fill` or `stroke` gray, without a `dark:` colour of the same kind and variants in the same class string. Important (`bg-white!`) and arbitrary opacity (`/[0.9]`) forms count; an important light class needs an important pair.
  - A plain `dark:` colour must not hide a state colour of the same kind (`hover:`, `focus-visible:`, `aria-expanded:`…): the state needs its own `dark:<state>:` colour.
  - Every Total and grand total row uses `bg-muted-strong`.
  - An allowlist covers any justified exception. Each entry names the file, the class and a piece of its source line, not the whole file.
- **Unit: the toggle.** It shows the right label and icon for each theme. It switches the theme.
- **Playwright:**
  - The toggle switches the `html` class.
  - The choice stays after a reload.
  - The first visit follows the emulated `prefers-color-scheme: dark`.
  - The phone menu has the toggle.
  - Every in-scope page in dark mode has no element whose computed background is pure white (`rgb(255, 255, 255)`), apart from the allowlist.
  - Every in-scope page has no page sideways scroll at 375px.
  - DK_SHOTS screenshots of every in-scope page in dark mode at 1280, and of three pages at 375.
