# Delta Navy restyle: design

Date: 8 Dec 2026. Branch: `delta-navy-restyle`, cut from `fix-spacing-alignment` at c71c9be (that branch is reviewed but not merged yet, so this one stacks on it).

## What Sadril asked

"Update the UI with this one" (the Delta Navy colour guide on the design canvas), and "not only Color also Update UI components properly, dropdown, button, each of the components in detail".

The visual target is the approved component sheet "Delta Navy components" on the canvas (https://claude.ai/artifact/PhF3c6rYi7Fa6vDWHvC41d), approved 8 Dec 2026.

## Decisions (Sadril, 8 Dec 2026)

1. Media colours stay. TV teal, Digital rose, Print amber, OOH sky, and the channel colours (Radio violet, Meta blue, YouTube red, TikTok grey) are unchanged in every chart, lane, legend, PDF and PowerPoint.
2. One corner: 8 px on buttons, dropdown triggers, menus, inputs, segmented controls, dialogs and cards. Pill shapes go away. Badges use 6 px, segments inside a track 6 px.
3. Main action buttons are green #007F48 with white text (5.1:1). Navy is for structure: ink, sidebar, table total band, the "New" badge, toasts.
4. This overrides two earlier locked decisions: the Mixpanel violet accent and "our UI design stays". The layout stays (dark sidebar, white top bar, grey canvas, white cards, same pages and spacing); only the colours and the components change.

## Assumptions (not asked; Sadril can overrule at spec review)

- Dark mode stays, in a navy family. Its buttons and links use bright green #3DD68C with navy text, as the guide says for green on navy.
- The real ACI mark (the circle logo, vectorseek watermark removed) replaces the "A" tile in the sidebar.
- PDF and PowerPoint exports: only the first palette colour changes (violet #5b4bd8 to green #007F48), so the billed series matches the page. Nothing else in the exports changes.

## Palette

Light:
- Canvas (background) #F5F7FA "Mist". Cards and popovers #FFFFFF.
- Ink (foreground) #0E2A47 "Delta navy". Muted text #4E6178 "Slate" (6.4:1 on white, 6.0:1 on Mist).
- Lines: border #D4DCE5, field edge (input) #C5D0DC, row lines #EDF1F5.
- Primary #007F48, hover #00733F, pressed #00663A, text on it #FFFFFF. Focus ring green.
- Hover and selected tint (accent) #EEF2F6 with navy text.
- Success tint #E3F4EA / #00663A. Warning #FDF0D5 / #7A4A00. Danger #FBDCDC / #8A1C1C, destructive red #B91C1C.
- chart-1 becomes #007F48 (it is the billed series and stat-card accent). chart-2 to chart-5 stay.
- Sidebar #0E2A47, its text #C8D3DE, active row #173A5E with a 3 px #3DD68C left edge and white text, hover #132F4F, border #1E4167, its accent #3DD68C.

Dark (navy family, every text pair at least 4.5:1):
- Canvas #0B1B2E, cards #10243A, raised (muted) #173A5E. Ink #E6ECF2, muted text #9FB1C4.
- Primary #3DD68C with text #0B1B2E. Ring #3DD68C. Accent #173A5E with ink text.
- Lines white at 10 %, field edges white at 16 %. Sidebar is the same as light.

## Components

Each one is changed once in its shared file, so every page picks it up.

1. **Button** (`components/ui/button.tsx`)
   - 8 px corners on every size. Sizes stay: lg 40, default 36, sm 32, xs 28, icons the same.
   - Default (main): green, hover #00733F, pressed #00663A plus the 1 px push, disabled grey fill with grey text.
   - Keyboard focus: a 2 px white gap and a 2 px green ring, in every variant.
   - Outline and secondary: white, field-edge border, navy text, a hairline navy shadow; hover Mist with a darker edge; open (aria-expanded) Mist.
   - Ghost: no fill; hover the accent tint. Destructive: red tint with dark red text. Link: green, underlined.
2. **Dropdown menu and Select popups** (`dropdown-menu.tsx`, `select.tsx`)
   - 8 px corners, a 1 px border instead of the ring, a soft navy shadow, 6 px inner padding.
   - Items 36 px tall with 6 px corners. Hover and keyboard highlight use the accent tint.
   - The chosen item is semibold with a green tick at the right. Group labels are 12 px Slate semibold. Separators are a 1 px line.
   - The Select trigger looks like a field (see Fields), with a Slate chevron.
3. **Business filter and Download** (`shell/business-filter-control.tsx`, `shell/download-menu.tsx`)
   - Triggers are secondary buttons. While open: green edge and soft green ring.
   - The search box in the Business list is a 36 px field. Menus follow item 2.
4. **Fields** (`input.tsx`, `textarea.tsx`, the shared FIELD/SELECT in `atl/controls.tsx`)
   - 40 px tall, 8 px corners, white, field edge #C5D0DC. Placeholder #5F7084 (5.1:1).
   - Focus: green edge plus a 3 px green ring at 18 %. Error (aria-invalid): red edge plus a red ring at 12 %. Disabled: Mist fill, grey text.
   - Labels stay above, 13 px semibold navy. Help text 12 px Slate.
5. **Segmented control** (`data/segmented.tsx`)
   - Still 40 px overall. A Mist track (#EEF2F6) with a 1 px border and 3 px padding.
   - Segments are 32 px with 6 px corners and Slate text. The chosen one lifts: white, navy text, hairline shadow and edge.
6. **Tabs** (`ui/tabs.tsx`)
   - Line tabs: Slate text, the active one navy with a 2 px green underline.
   - Default tabs look like the segmented control.
7. **Badge** (`ui/badge.tsx`)
   - 24 px tall, 6 px corners, 12 px semibold.
   - Tones: success, warning, danger, neutral (accent tint, navy text) and navy (filled, white text, for "New").
   - The violet "manual" pills in the entries tables and the violet reminder pill in the bills table become the neutral badge.
8. **Card and stat card** (`ui/card.tsx`, `data/stat-card.tsx`)
   - White, 8 px, border plus a hairline navy shadow.
   - The accent stat card keeps its green dot and gets a 3 px logo-green (#00A55D) top line. Other tones are unchanged.
9. **Table** (`ui/table.tsx`)
   - Head row Mist with 12 px Slate semibold labels. Row lines #EDF1F5. Row hover Mist. Total rows keep the muted-strong band. Numbers stay tabular.
10. **Sidebar** (`shell/sidebar.tsx`)
    - Navy, the ACI mark at 36 px. Active and hover rows as in the palette. Section chevrons in muted sidebar text.
    - The Quick actions pill becomes an 8 px white button.
11. **Top bar** (`shell/top-bar.tsx`)
    - White with a bottom border. The "BDT · with VAT" pill uses the success tint. Login is a main button.
12. **Dialog** (`ui/dialog.tsx`)
    - Overlay navy at 45 %. Panel 8 px, white, soft navy shadow. Footer: secondary Cancel, then the main action.
13. **Toast** (`ui/sonner.tsx`)
    - Navy background, white text, bright green icon for success, an amber or red icon for warnings and errors.
14. **Empty state** (`data/no-data-yet.tsx`)
    - Dashed #AEBCCB border on white, 8 px. Its upload link is a main button.

## Out of scope

- Media and channel colours, chart series 2 to 5, map colours.
- Layout, spacing, page structure, copy, routes, data.
- The `old-*` pages.
- PDF and PowerPoint design, apart from the first palette colour.

## Approaches considered

1. **Tokens first, then each shared component (recommended).** Change the palette in `globals.css`, then restyle the 14 shared components above. Pages pick it up because they already use the tokens and shared parts. Small diff per task, easy to review.
2. Page by page. Every page would repeat the same edits. More code touched, more risk of drift.
3. A new component library. Far bigger change, and it would break the tests and the Wix and Mixpanel structure for little gain.

## Tests

- A unit contrast test computes WCAG ratios from `globals.css` for the key pairs in both themes. It fails under 4.5:1. The pairs are ink on canvas and on cards, muted text on cards and on Mist, primary text on primary, sidebar text on sidebar, and link green on cards.
- Unit class tests for the button (8 px, no `rounded-full`, focus ring), badge tones, segmented chosen state, the menu item tick, and the stat-card accent line.
- `theme-tokens.test.ts` and `dark-scan.test.ts` keep passing. They are updated only where a value they pin is meant to change.
- The existing e2e suite keeps passing, including the layout guard from the spacing branch.
- A live browser test with subtitles walks Home, a dropdown, a dialog, a table and dark mode. Desktop and phone screenshots are saved in `.spine`.
