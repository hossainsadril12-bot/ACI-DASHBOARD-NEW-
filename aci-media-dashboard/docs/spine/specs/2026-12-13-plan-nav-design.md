# Plan in the sidebar: design and plan (13 Dec 2026)

## Request
Sadril: "Plan section has hide in Quick action please implement it after Campaing perfromance".

## Decision (owner chose "Own item below")
The Plan board (/plan) was reachable only from Quick actions ("New campaign"). The sidebar gets a single "Plan" item with a calendar icon, right after Campaign Performance, like Home. "New campaign" stays in Quick actions.

## Design
- `nav-items.ts`: `NAV_SECTIONS` is the PRD sections with a Plan row after section 2. `PRD_SECTIONS` and `PRD_PAGES` do not change, so My Access and the being-built pages stay PRD-only. `activeHref("/plan")` returns "/plan", so the row lights up on the page.
- `sidebar.tsx` renders `NAV_SECTIONS` and gives Plan the `CalendarRange` icon.

## Out of scope
The Plan page itself, Quick actions, and the breadcrumb (it already says "Plan").

## Plan (one task)
1. Write failing tests in nav-items.test.ts and app-sidebar.test.tsx.
2. Make the change, then run vitest, tsc and eslint.
3. Check in the browser that Plan is highlighted on /plan.
4. Commit, review, and ask the owner.
