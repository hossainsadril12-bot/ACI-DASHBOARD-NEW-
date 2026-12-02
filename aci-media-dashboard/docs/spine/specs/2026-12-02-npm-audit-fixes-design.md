# npm audit fixes — design (2 Dec 2026)

Approved by Sadril, 2 Dec 2026. Branch: `deps-audit-fixes`.

## Problem

`npm audit --omit=dev` in `aci-media-dashboard/` reports 6 advisories:

- `cross-spawn` 7.0.6, critical (GHSA-ghv9-86vm-4v8m, command injection on Windows when spawning batch files; fixed in >=7.1.0).
- `ws` 8.22.1, high (GHSA-37g9-w4hg-h9qr, memory exhaustion via automatic pong responses; fixed in >=8.23.0). `ws` is a direct dependency and also used by `@libsql/isomorphic-ws`.
- 4 moderate: `minimatch` 10.2.6 under `@ts-morph/common` 0.27.0 under `ts-morph` 26 under `shadcn` 4.23.0.

Every runtime path to `cross-spawn`, `minimatch`, `ts-morph` and `@ts-morph/common` goes through `shadcn` (via `execa`, `@dotenvx/dotenvx`, `ts-morph`). In the dev tree, `eslint` also uses `cross-spawn`.

## Finding: shadcn is not a runtime dependency

The app's only use of `shadcn` is `@import "shadcn/tailwind.css"` in `src/app/globals.css`, which is compiled at `next build` time. The rest is the CLI used by developers to add components. `next build` already needs dev packages (`tailwindcss`, `@tailwindcss/turbopack`, `typescript`), so moving `shadcn` to devDependencies changes nothing about how the app is built. No Dockerfile exists yet; when one is written, its build stage must install dev packages (it has to for tailwind anyway).

## Design (approach A: move shadcn and bump the versions)

Changes are limited to `aci-media-dashboard/package.json` and `package-lock.json`:

1. `ws`: `^8.22.1` → `^8.23.0`, locked at 8.23.0 (the smallest fixed version; 8.23.1 adds only a speed-up and a redirect bug fix).
2. `shadcn`: move from `dependencies` to `devDependencies`, `^4.23.0` → `^4.23.1` (brings `ts-morph` 28 and `@ts-morph/common` 0.29.1 with a fixed `minimatch`). `shadcn/tailwind.css` is identical between 4.23.0 and 4.23.1.
3. `cross-spawn`: lock-file update to 7.1.2 everywhere (all users accept `^7.0.x`). No new `package.json` entry. 7.1.2 is chosen over the smallest fix 7.1.0 (approved by Sadril): 7.1.1/7.1.2 close two bypasses of the same fix (double quotes and tabs in command names) and fix a regression where batch files run by name lost `%~dp0`.

Rejected: B (bump only, keep `shadcn` in dependencies: ships an unneeded CLI and its tree to production); C (`npm audit fix`: may lift more packages than needed).

## Out of scope

- Any source code change; `src/app/(modules)/ooh`, `src/lib/ooh` (Phase 4 branches).
- Neon (no database work).
- The 10 dev-only moderate advisories a full `npm audit` reports (old `esbuild` under `drizzle-kit`'s `@esbuild-kit`, needing a forced major; `minimatch` under `typescript-eslint`). Follow-up.

## Done means

- `npm audit --omit=dev` shows no High or Critical (expected: zero advisories).
- `npx vitest run` passes.
- `npx next build` passes.
- The e2e specs that use `ws` or the old Neon pages still pass.
- Merged `--no-ff` into main and pushed to `personal`; no PR.
