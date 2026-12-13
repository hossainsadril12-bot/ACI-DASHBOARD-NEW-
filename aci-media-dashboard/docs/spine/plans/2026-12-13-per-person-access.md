# Per-person access, part 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The admin makes staff accounts with sections, businesses and a role. People sign in with a staff ID, set their own password, and see only what they were given. The server enforces it all.

**Architecture:**
- One access seam, `src/auth/access.ts`, decides who is asking and what they may open, write and see.
- `src/proxy.ts` enforces pages. Each action and API route enforces itself.
- Every page and download builder takes a `BusinessScope`, which can be one business, a set of businesses, or all.

**Tech Stack:** Next.js 16 (proxy = Node runtime), React 19, Drizzle SQLite (`@libsql/client`), bcryptjs, zod, Vitest, Playwright, base-ui, lucide, Tailwind v4.

Spec: `docs/spine/specs/2026-12-13-per-person-access-design.md`. Read it first.

## Global Constraints

- Never touch `D:/media-mind-data`. Store tests use `createTestStore()` only.
- Never commit `.env.local`, `.claude/`, `.spine/` or `src/.spine/`. Commit with explicit paths, never `git add -A`.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Read `node_modules/next/dist/docs/` before using a Next API you have not used in this repo (proxy: `01-app/01-getting-started/16-proxy.md`).
- UI follows the project's own components (`src/components/ui/*`: Card, Button, Input, Label, Badge, Dialog, FormSelect, Table parts), lucide icons, `dark:` variants on every colour, and labels above inputs. No em dashes in visible text. Plain short copy.
- Copy rules: "staff ID", "Editor", "Viewer", "Require sign-in", "Give a new password", "Set your own password", "No access".

**Security constraints (security-standard section 1, verbatim intent):**
- Every write is refused on the server unless the person may do it. Admin-only writes keep `requireAdmin()`. Data-entry writes use `requireDataEntry()`. Hiding in the UI is never the check.
- Every id in a URL or body is checked: staff IDs against the `staff` table, business slugs against the catalog, dataset/file ids as today.
- Parameterised SQL only (drizzle). No string-built SQL with user input.
- Passwords are bcrypt (`hashPassword`/`verifyPassword` in `src/auth/password.ts`), 12 to 72 bytes. Never logged and never returned.
- The session cookie holds only a random token; the store keeps its SHA-256.
- Sign-in has the same message for an unknown ID, a wrong password and a switched-off person.
- Tests never use the real data dir.
- Every isolation guard gets a mutation-proof test: delete or flip the guard and a test must fail. Run it once and say so in the task report.

---

## File structure (seams)

- `src/store/schema.ts` + `drizzle-store/0004_*.sql`: the `staff` table and `admin_session.staff_id`.
- `src/store/staff.ts`: staff CRUD. Seam: `createStaff`, `updateStaff`, `setStaffActive`, `setStaffPassword`, `changeOwnPassword`, `getStaff`, `listStaff`, `getRequireSignIn`, `setRequireSignIn`.
- `src/auth/lockout.ts`: lockout functions take a `key` argument (default `"admin"`).
- `src/auth/session.ts`: `createSession(store, now, staffId?)`, `getSession(store, token, now)` returns `{ staffId: string | null } | null`, `deleteSessionsFor(store, staffId)`.
- `src/auth/sign-in.ts`: `attemptSignIn(store, admin, input, now)` signs in the admin or a person.
- `src/auth/access.ts`: the access seam (see Task 3).
- `src/lib/business-scope.ts`: the `BusinessScope` type and `inScope`.
- `src/proxy.ts`: page gate plus the existing month/brand rewrite.
- `src/app/(modules)/settings/users/*`: 7.1 User Settings.
- `src/app/change-password/*`, `src/app/no-access/page.tsx`.

---

### Task 1: Store, staff table, sessions per person, Require sign-in setting

**Files:**
- Modify: `src/store/schema.ts` (add `staff`; add `staffId` to `adminSession`)
- Create: `drizzle-store/0004_*.sql` via `npm run db:store:generate`, then check that the SQL only adds.
- Create: `src/store/staff.ts`, `src/store/staff.test.ts`
- Modify: `src/auth/session.ts`, `src/auth/session.test.ts`

**Interfaces — Produces:**
```ts
// schema.ts
export const staff = sqliteTable("staff", {
  id: text("id").primaryKey(),                       // upper-case staff ID
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),     // "bcrypt:" + base64url
  mustChange: integer("must_change", { mode: "boolean" }).notNull().default(true),
  role: text("role", { enum: ["editor", "viewer"] }).notNull(),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  sections: text("sections", { mode: "json" }).$type<SectionKey[]>().notNull(),
  businesses: text("businesses", { mode: "json" }).$type<string[] | null>(), // null = all
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
}, (t) => [
  check("staff_id_format", sql`length(${t.id}) BETWEEN 2 AND 40 AND ${t.id} NOT GLOB '*[^A-Z0-9._-]*'`),
  check("staff_name_length", sql`length(${t.name}) BETWEEN 1 AND 80`),
  check("staff_role_valid", sql`${t.role} IN ('editor', 'viewer')`),
]);
// adminSession gets: staffId: text("staff_id").references(() => staff.id)   (null = admin)

// src/auth/sections.ts (new, tiny, no imports from store)
export const SECTION_KEYS = ["home", "campaign", "plan", "spend", "channel", "billing"] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

// staff.ts
export type StaffRole = "editor" | "viewer";
export type Staff = { id: string; name: string; role: StaffRole; active: boolean; mustChange: boolean;
  sections: SectionKey[]; businesses: string[] | null; createdAt: Date; updatedAt: Date };   // never the hash
export type StaffInput = { name: string; role: StaffRole; sections: SectionKey[]; businesses: string[] | null };
export function normStaffId(raw: string): string | null;            // trim, upper-case, /^[A-Z0-9._-]{2,40}$/ else null
export async function createStaff(store, input: StaffInput & { id: string; password: string }, adminUser: string): Promise<Staff>;
  // ValidationError: bad id, id already used, id equal to adminUser (case-insensitive), bad name, unknown section,
  // a business slug not in the catalog, empty businesses list (use null for all), password not 12 to 72 bytes.
export async function updateStaff(store, id: string, input: StaffInput): Promise<Staff>;   // same checks; unknown id = ValidationError
export async function setStaffActive(store, id: string, active: boolean): Promise<void>;   // off also deletes their sessions
export async function setStaffPassword(store, id: string, password: string): Promise<void>; // admin reset: mustChange = true, sessions deleted
export async function changeOwnPassword(store, id: string, current: string, next: string): Promise<void>;
  // verifies current; next must differ from current and be 12 to 72 bytes; mustChange = false; deletes their OTHER sessions is not needed: delete all, caller makes a new one
export async function getStaff(store, id: string): Promise<Staff | null>;
export async function getStaffHash(store, id: string): Promise<{ hash: string; active: boolean } | null>;
export async function listStaff(store): Promise<Staff[]>;                 // ordered by name
export async function getRequireSignIn(store): Promise<boolean>;          // setting "require_sign_in", default false
export async function setRequireSignIn(store, on: boolean): Promise<void>;

// session.ts
export async function createSession(store, now = new Date(), staffId: string | null = null): Promise<{ token: string; expiresAt: Date }>;
export async function getSession(store, token: string | undefined, now = new Date()): Promise<{ staffId: string | null } | null>;
export async function isValidSession(store, token, now): Promise<boolean>; // ADMIN sessions only (staffId null). Keeps isAdmin() true only for the admin.
export async function deleteSessionsFor(store, staffId: string): Promise<void>;
```

- [ ] Write the failing tests:
  - `staff.test.ts`: create, then get returns no hash and upper-cases the id. Every refusal listed above. `updateStaff` keeps the id. `setStaffActive(false)` deletes only that person's sessions. `setStaffPassword` sets `mustChange` and deletes sessions. `changeOwnPassword` refuses a wrong current and the same password, then clears `mustChange`. `listStaff` is ordered by name. Require sign-in defaults to false and round-trips.
  - `session.test.ts`: a staff session is not valid for `isValidSession`. `getSession` returns the staffId. `deleteSessionsFor` leaves the admin's session.
- [ ] Run them and see them fail.
- [ ] Implement, then `npm run db:store:generate`. Check that the migration only adds the table and the column.
- [ ] Run `npx vitest run src/store src/auth` and see it pass.
- [ ] Commit: `feat(access): staff table, per-person sessions and the Require sign-in setting`.

### Task 2: Sign-in for the admin and for people, per-account lock

**Files:** Modify `src/auth/lockout.ts`, `src/auth/lockout.test.ts`, `src/auth/sign-in.ts`, `src/auth/sign-in.test.ts`.

**Interfaces:**
- Consumes: Task 1 (`getStaffHash`, `normStaffId`, `createSession(store, now, staffId)`).
- Produces:
```ts
// lockout.ts: every exported function gains a trailing `key = "admin"` parameter (getLockState, beginAttempt, failAttempt, recordFailure, clearFailures).
export const UNKNOWN_STAFF_KEY = "staff:?";
export const staffLockKey = (id: string) => `staff:${id}`;
// sign-in.ts
export type SignInResult = { ok: true; token: string; expiresAt: Date; staffId: string | null; mustChange: boolean } | { ok: false; error: string };
export async function attemptSignIn(store, admin: { user: string; passwordHash: string }, input: { user: string; password: string }, now?: Date): Promise<SignInResult>;
```
- Rules:
  - The typed user matches the admin user (the same timing-safe compare as today): the admin path, exactly as today (key `"admin"`).
  - Otherwise `normStaffId`, then the lock key is `staff:<ID>` if the staff row exists, else `staff:?`.
  - `verifyPassword` always runs, against a fixed dummy bcrypt hash when there is no row, so the timing is the same.
  - A switched-off person fails like a wrong password.
  - The wrong-password message is "Wrong staff ID or password. N tries left."
  - The admin wrong message stays as today, but the wording becomes "Wrong user name or password".
- [ ] Failing tests:
  - Staff sign-in OK returns `staffId` and `mustChange`.
  - A wrong password counts against `staff:<ID>` only: the admin can still sign in while a person is locked.
  - An unknown ID counts against `staff:?`.
  - A switched-off person is refused with the same message as a wrong password.
  - The lock happens after 5 tries.
  - The admin path is unchanged: the existing tests still pass.
- [ ] Implement, run `npx vitest run src/auth`, commit `feat(access): sign-in for people with a lock per account`.

### Task 3: The access seam

**Files:** Create `src/auth/access.ts`, `src/auth/access.test.ts`, `src/lib/business-scope.ts`, `src/lib/business-scope.test.ts`. Modify `src/auth/admin.ts` (add `requireDataEntry`, `NOT_ALLOWED_MESSAGE`), `src/auth/policy.ts` (remove `PER_PERSON_ACCESS`; keep `can` for callers, or delete it and update its callers).

**Produces:**
```ts
// business-scope.ts
export type BusinessScope = { slug: string; name: string } | { slugs: readonly string[]; name: string } | null;
export function inScope(scope: BusinessScope, slug: string | null | undefined): boolean {
  if (scope === null) return true;
  if ("slug" in scope) return slug === scope.slug;
  return !!slug && scope.slugs.includes(slug);
}
export const YOUR_BUSINESSES = "Your businesses";

// access.ts
export type Person =
  | { kind: "admin" }
  | { kind: "visitor" }
  | { kind: "staff"; id: string; name: string; role: StaffRole; sections: SectionKey[]; businesses: string[] | null; mustChange: boolean };
export async function getPerson(): Promise<Person>;             // cache()-wrapped per request; reads the cookie; inactive or unknown staff = visitor
export async function personFromToken(store, token: string | undefined, now?: Date): Promise<Person>; // pure-ish, tested
export type PageRule = { kind: "section"; section: SectionKey } | { kind: "data-entry" } | { kind: "signed-in" } | { kind: "admin" } | { kind: "public" };
export function ruleFor(pathname: string): PageRule | null;    // null = not on the map (default deny for staff)
export type Gate = { do: "next" } | { do: "sign-in" } | { do: "change-password" } | { do: "no-access" };
export function gate(person: Person, requireSignIn: boolean, pathname: string): Gate;
export function canEnterData(p: Person): boolean;               // admin, or staff editor without mustChange
export function canGetSourceFiles(p: Person): boolean;          // admin, visitor (when allowed), staff with businesses === null and no mustChange
export function businessScopeFor(p: Person, choice: { slug: string; name: string } | null): BusinessScope;
  // admin/visitor: choice. staff with businesses null: choice. staff limited: choice if its slug is theirs, else { slugs: theirs, name: YOUR_BUSINESSES }.
export function firstPage(p: Person): string;                   // "/" if home allowed; else the first href of the first allowed section; editor with no section: "/data-entry"; else "/settings/access"
export function visibleHrefs(p: Person): Set<string> | "all";   // for the sidebar
```
The access map, exactly:
- **public:** `/sign-in`, `/no-access`.
- **signed-in** (any staff): `/change-password`, `/settings`, `/settings/access`.
- **admin:** `/settings/users`, `/businesses`, `/businesses/*`.
- **data-entry:** `/data-entry`.
- **sections:**
  - `home`: `/`
  - `campaign`: `/atl`, `/digital-performance`, `/ooh`, `/influencer`
  - `plan`: `/plan`
  - `spend`: `/calendar`, `/fy-spend`
  - `channel`: `/channel/electronic`, `/channel/digital`, `/channel/press-radio`
  - `billing`: `/billing/overview`, `/billing/vendors`, `/billing/sheet`, `/billing/ooh`
- **Not on the map** (old pages included): admin and visitors get `next`, staff get `no-access`.

`gate()` rules, in order:
1. public paths return next.
2. visitor: requireSignIn returns sign-in, else next.
3. admin returns next.
4. staff with mustChange: `/change-password` returns next, anything else returns change-password.
5. staff: if the rule allows, next; else no-access.

Add to `admin.ts`:
```ts
export const NOT_ALLOWED_MESSAGE = "You do not have access to do this.";
export async function requireDataEntry(): Promise<void>;   // canEnterData(await getPerson()) else throw new NotAdminError() for visitors, ValidationError(NOT_ALLOWED_MESSAGE) for staff
```
`isAdmin()` stays true only for an admin session.

- [ ] Failing tests:
  - `gate` for every `PRD_PAGES` href and every role.
  - A test that every `PRD_PAGES` href and `/plan` has a rule, so a new page fails the test until it is mapped.
  - The old pages are no-access for staff.
  - mustChange redirects.
  - The requireSignIn on/off matrix.
  - `businessScopeFor`: a foreign slug falls back to their set.
  - `inScope`, including null and unknown slugs.
  - `firstPage`.
  - `personFromToken`: a switched-off person is a visitor.
- [ ] Implement, run, commit `feat(access): one access seam for pages, writes and businesses`.

### Task 4: Proxy, sign-in page, Set your own password, No access

**Files:**
- Modify: `src/proxy.ts`, `src/app/sign-in/actions.ts`, `src/app/sign-in/page.tsx`, `src/app/sign-in/sign-in-form.tsx`
- Create:
  - `src/proxy.test.ts` (test the decision through an exported `pageGate(request)` or by calling `gate`)
  - `src/app/change-password/page.tsx`, `src/app/change-password/actions.ts`, `src/app/change-password/change-password-form.tsx`, `src/app/change-password/actions.test.ts`
  - `src/app/no-access/page.tsx`

**Proxy:**
- Keep the month/brand rewrite for its old paths.
- New matcher: every path except `/_next`, `/api`, files with an extension, and requests carrying a `next-action` header. Use the matcher `missing` condition so server-action POSTs and uploads are never buffered:
```ts
export const config = { matcher: [{ source: "/((?!_next/|api/|.*\\..*).*)", missing: [{ type: "header", key: "next-action" }] }] };
```
- In `proxy()`:
  1. Read the cookie.
  2. Build the person with `personFromToken(await getStore(), token)` and read `getRequireSignIn`.
  3. Call `gate()`.
  4. Act on the result:
     - `sign-in`: redirect to `/sign-in`.
     - `change-password`: redirect to `/change-password`.
     - `no-access`: rewrite to `/no-access`, and pass the asked path in `?from=` for the message.
     - `next`: apply the month/brand rewrite only when the path is one of the old six.
- Staff at `/` without home: redirect to `firstPage`.

**Sign-in action:**
- `attemptSignIn` as in Task 2. On success, set the cookie.
- If `mustChange`, redirect to `/change-password`. Else redirect to `firstPage(person)`. The admin goes to `/`.
- The sign-in page reads "Sign in". Label "Staff ID or user name". The description depends on Require sign-in:
  - Off: "Sign in to upload or to see the pages the admin gave you. Everyone else can read every page."
  - On: "Sign in with the staff ID and password the admin gave you."

**Change password:**
- Signed-in staff only; the action refuses others.
- Fields: Current password, New password, Repeat new password.
- On success: delete all their sessions, create a fresh one, set the cookie, redirect to `firstPage`.

**No access page:**
- One `Card`: title "No access".
- Text: "This page is not open to you. Ask the admin if you need it."
- A Button link to `firstPage`.

- [ ] Failing tests:
  - proxy: a visitor with require on is redirected to /sign-in; with it off, they pass.
  - proxy: staff on a blocked page is rewritten to /no-access; staff with mustChange is redirected to /change-password.
  - proxy: the month rewrite still works on `/plan`.
  - change-password action: the cases above. sign-in action: redirects by role.
- [ ] Implement, run, commit `feat(access): page gate in proxy, staff sign-in, set your own password, No access page`.

### Task 5: Business scope through every page and download builder

**Files:**
- Modify the builders listed by `grep -rn "business" src/lib/pages src/server/download --include=*.ts`: atl, billing (overview, vendors, sheet), calendar, digital, influencer, fy-spend, home, home-ooh, ooh, ooh-bills, plus `src/server/download/pages.ts` (`BuildCtx.business: BusinessScope`) and the builder files.
- Modify `src/components/shell/business-filter.tsx`.
- Tests: the builders' existing tests get set-scope cases.

**Changes:**
- Every `business: { slug; name } | null` becomes `business: BusinessScope`.
- Every filter becomes `inScope(business, x)`, e.g. atl: `listed.filter((c) => inScope(business, c.businessSlug))`; billing: `if (!inScope(input.business, biz?.slug)) continue;`.
- Where the code branches on "one business chosen" (home bars, titles), use `business && "slug" in business`.
- Names shown use `business?.name`. The set scope's name is "Your businesses".
- `business-filter.tsx`:
  - `getBusinessScope(): Promise<BusinessScope>` = `businessScopeFor(await getPerson(), choice)`.
  - The control's options are limited to the person's businesses. With one option the filter is hidden and the scope is that one business.
  - Pages switch from `getBusinessChoice()` to `getBusinessScope()`; the download route too.
  - Keep `getBusinessChoice` only if something still needs the raw choice.

- [ ] Failing tests, one per builder:
  - With `{ slugs: ["salt"], name: "Your businesses" }` only salt rows show.
  - Rows with an unknown business are hidden.
  - With `null` the output is unchanged (the existing tests).
  - Mutation proof: replace `inScope` with `() => true` and the new tests must fail.
- [ ] Implement, `npx tsc --noEmit` (the type change finds every site), run vitest for `src/lib/pages src/server/download`, commit `feat(access): pages and downloads show only the person's businesses`.

### Task 6: Actions and API routes follow access

**Files:**
- Modify `src/app/(modules)/data-entry/actions.ts`: `saveChannelAction`, `saveFyAction` and `changeBillboardAction` use `requireDataEntry()`. `restoreVersionAction` stays `requireAdmin()`.
- Modify `src/server/upload-request.ts`: `readCappedForm` admits `canEnterData`. The OOH master and photo routes must still be admin only, so give `readCappedForm` an `allow: "admin" | "data-entry"` argument and pass `"admin"` from the `/api/ooh/*` routes.
- Modify the API routes:
  - `download/[page]/[format]`: the page id maps to its section (`ruleFor` of the page href), with `gate()` plus the scope.
  - `download/source/[dataset]`: `gate` on the dataset's page, plus `canGetSourceFiles`.
  - `uploads/[fileId]`: admin, or an editor with `canGetSourceFiles`.
  - `backup`: admin only, unchanged.
  - `export/bills` and `export/spend`: refuse staff (old pages), and refuse visitors when Require sign-in is on.
  - `samples` and `templates`: same rule as `/data-entry` (anyone who can enter data), else as today for visitors.
  - Each route also refuses visitors when Require sign-in is on: 401 "Please sign in."
- Modify `src/auth/guard-every-action.test.ts`:
  - Add the editor and mustChange runs.
  - The editor is refused every action except the three data-entry ones.
  - A staff Viewer and a mustChange Editor are refused all of them.
  - Mock `getPerson` through the cookie and session, not by stubbing access.
- [ ] Failing tests:
  - A route test per route family: the staff and visitor matrix, and source refused for a limited person.
  - The guard test as above.
- [ ] Implement, run `npx vitest run src/app src/server src/auth`, commit `feat(access): actions and API routes follow per-person access`.

### Task 7: Screens: sidebar, top bar, My Access, 7.1 User Settings

**Files:**
- Modify:
  - `src/components/shell/nav-items.ts`: add page `7.1 User Settings` `/settings/users`, admin only, and fix the comment.
  - `src/components/shell/sidebar.tsx`: a `visible` prop of `Set<string> | "all"`; hide pages and sections not visible.
  - `src/app/layout.tsx`: a Suspense'd server wrapper computes `visibleHrefs(await getPerson())`. The fallback is the sidebar with `visible={new Set()}`, so no flash of hidden items.
  - `src/components/shell/admin-status.tsx`: staff get Sign out and their name; the admin is as today; visitors get Login.
  - `src/app/(modules)/settings/access/*`: show the real role, sections and businesses, plus a "Change password" link for staff; remove the "switched off" note.
  - `src/lib/pages/settings.ts`: `roleView(person)`.
  - `src/app/(modules)/data-entry/page.tsx`: use `canEnterData` instead of `isAdmin` for the upload cards and manual entry; restore buttons stay admin only.
- Create `src/app/(modules)/settings/users/page.tsx`, `users-body.tsx`, `person-form.tsx`, `actions.ts`, `actions.test.ts`, `users-body.test.tsx`.

**7.1 page (admin only; the proxy already blocks others, and the page checks `isAdmin` again):**
- PageHeader "7.1 User Settings", subtitle "Who can sign in and what each person sees".
- Card "Require sign-in": a switch (a native checkbox styled as a switch, or base-ui Switch) inside a form posting `setRequireSignInAction`. Text: "Off: anyone can read every page without signing in. On: everyone must sign in."
- Card "People": an "Add person" Button that opens a Dialog with the person form.
  - Table: Staff ID, Name, Role, Sections, Businesses ("All" or names), Status (On/Off Badge), and an actions menu: Edit, Give a new password, Switch off or on.
  - Empty state: "No people yet. Add the first person."
- Person form fields, labels above:
  - Staff ID (only on add), Name, First password (only on add).
  - Role: two radio buttons, Viewer / Editor, with one line each.
  - Sections: tick boxes for the six sections, with a hint: "Channel Wise Spend and Plan are not split by business."
  - Businesses: radio All / Some, then tick boxes of the visible businesses.
- Actions (each `requireAdmin()` first): `addPersonAction`, `editPersonAction`, `setPersonActiveAction`, `givePasswordAction`, `setRequireSignInAction`. Each re-validates with zod: staff ID format, sections in `SECTION_KEYS`, business slugs in the catalog. Each returns `ActionState` like the rate form and calls `revalidatePath("/settings/users")`.

- [ ] Failing tests:
  - actions: admin only (the guard test covers it), validation messages, a happy path per action.
  - users-body: renders the table and the empty state.
  - sidebar: hides the hidden items.
  - roleView: each kind of person.
- [ ] Implement. Check desktop and 375px, light and dark, against the existing Settings cards.
- [ ] Commit `feat(access): 7.1 User Settings, menu per person, My Access shows real grants`.

### Task 8: End-to-end

**Files:** Create `e2e/per-person-access.spec.ts`.

The flow, using the e2e admin on 3100:
1. Add the person `E2E-ED1`, an Editor with sections Media Spend and Billing, limited to one business.
2. Sign out, then sign in as them.
3. They are forced to set a password, then land on their first page.
4. The sidebar shows only their sections and Data Entry.
5. `/atl` shows No access.
6. The Business filter has no other business.
7. The FY Media Spend download only has their business.
8. Sign out. The admin switches Require sign-in on. A visitor is sent to Sign in on `/`.
9. Switch it off again.

- [ ] Write the spec, run `npx playwright test e2e/per-person-access.spec.ts` (stop other `next dev` servers in this folder first), and run the old `phase1-access.spec.ts` and `settings.spec.ts` too.
- [ ] Commit `test(access): end-to-end per-person access`.
