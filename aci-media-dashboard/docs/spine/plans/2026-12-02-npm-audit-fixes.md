# Plan: npm audit fixes (2 Dec 2026)

Spec: `docs/spine/specs/2026-12-02-npm-audit-fixes-design.md`. Branch `deps-audit-fixes`. All commands run in `aci-media-dashboard/`.

There is no new behaviour, so there is no new unit test. The "failing test" is the audit itself: before the change, `npm audit --omit=dev` reports 1 critical and 1 high; after it, none.

## Task 1: record the failing baseline
- Run `npm audit --omit=dev`; confirm 6 advisories (1 critical, 1 high, 4 moderate).

## Task 2: upgrade the packages (package.json + package-lock.json only)
- `npm install ws@8.23.0` (saves `^8.23.0`, locks 8.23.0).
- `npm uninstall shadcn` then `npm install -D shadcn@4.23.1` (moves it to devDependencies, `^4.23.1`).
- `npm update cross-spawn` (lock-file only; resolves 7.1.2 under every `^7.0.x` range).
- Check: `npm ls ws cross-spawn ts-morph @ts-morph/common` shows ws 8.23.0, cross-spawn 7.1.2 only, ts-morph 28, @ts-morph/common 0.29.1. `git diff --stat` touches only package.json and package-lock.json; the lock diff contains no unrelated version changes.
- Commit: `chore(deps): clear npm audit advisories (ws 8.23.0, shadcn to dev 4.23.1, cross-spawn 7.1.2)`.

## Task 3: verify
- `npm audit --omit=dev`: no High or Critical (expected 0).
- `npx vitest run`: pass.
- `npx next build`: pass (proves `shadcn/tailwind.css` still compiles from devDependencies).
- E2E on the old Neon pages (they load `ws` through `src/db/client.ts`): `npx playwright test billing billing-pages competitors digital digital-performance home performance plan spend settings sample-data remember-month dark-mode phase1-access`. Project dependencies also run auth setup, phase3-shell and phase2c. Needs the client's xlsx files: link the main checkout's `Asset/` into this worktree (never committed).

## Task 4: review and finish
- Whole-branch review (`requesting-code-review`).
- Merge `--no-ff` into main, push main to `personal`. No PR.
