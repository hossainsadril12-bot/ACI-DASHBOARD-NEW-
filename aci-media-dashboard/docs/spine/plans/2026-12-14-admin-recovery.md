# Admin Password Recovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-dev to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The admin can reset a forgotten password alone with a recovery code; a server command is the last resort.

**Architecture:** The live admin password hash moves into the `setting` table (env `ADMIN_PASSWORD_HASH` is the fallback while the setting is absent). A recovery code (bcrypt-hashed in `setting`) lets the public `/sign-in/reset` form set a new password under its own lock key `recovery`. My Access gains admin cards for changing the password and making a new code. `npm run admin:reset` does the same from the server.

**Tech Stack:** Next.js 16 server actions, React 19, Drizzle + libsql (SQLite), bcryptjs, zod-free plain validation, vitest, Playwright, Tailwind v4, base-ui, lucide.

Spec: `docs/spine/specs/2026-12-14-admin-recovery-design.md` (read it; it is the source of truth for copy and behaviour).

## Global Constraints

- Setting keys, exactly: `admin.passwordHash`, `admin.recoveryHash`, `admin.recoveryMadeAt` (ms number).
- Store value wins over env `ADMIN_PASSWORD_HASH`. Env var stays required at boot; `assertStoreEnv` is unchanged. `ADMIN_USER` is never stored.
- Code alphabet exactly `23456789ABCDEFGHJKMNPQRSTUVWXYZ`, 16 characters, `crypto.randomInt`, displayed `XXXX-XXXX-XXXX-XXXX`. Input normalised: remove spaces and dashes, upper-case.
- Codes and passwords stored only as `hashPassword` output ("bcrypt:" + base64url). Plain code never logged, never in a URL, never in a redirect.
- Reset lock key `recovery`: `MAX_TRIES` 5, `LOCK_MS` 10 min, counted with `beginAttempt` BEFORE the code is checked.
- Vague error, exact text: `The user name or recovery code is wrong. Check both and try again.` Same for wrong user, wrong code, no code saved, malformed code. A bcrypt compare always runs (use `DUMMY_HASH` from `src/auth/sign-in.ts` when there is no stored code).
- Reset lock message, exact: `Too many wrong tries. Password reset is locked until HH:MM (Dhaka time).` (HH:MM via `dhakaClock`).
- Password rules: those of `hashPassword` (12 to 72 bytes) and `MISMATCH_MESSAGE` from `src/app/change-password/messages.ts`.
- A reset or server reset ends every admin session (staffId null) and never a staff session; it lifts the `admin` and `recovery` locks.
- Copy for screens: the spec's "Screens" section, verbatim.
- UI: app tokens only (DM Sans, `primary`, `destructive`, `muted-foreground` classes), lucide icons, existing `components/ui/*` (Card, Button, Input, Label, Dialog). Light and dark both readable. Labels above inputs, errors below with `role="alert"` or `aria-live`.

**Security constraints (security-standard §1/§2):**
- Every My Access server action starts with `requireAdmin()`; a staff or visitor session is refused with the existing NotAdminError message.
- The public reset action uses `beginAddressTry` (add the name `"reset"` to its union) in addition to the per-key lock.
- No secrets in code or tests other than test-only values. Tests use `createTestStore()` only; never `D:/media-mind-data`.
- Each lock, session-revocation and one-time-code guard gets a test that fails if the guard is removed (mutation-proof).

---

### Task 1: Code helpers, credential store, admin-session revocation, lock lift

**Files:**
- Create: `src/auth/recovery-code.ts`, `src/auth/recovery-code.test.ts`
- Create: `src/auth/admin-credentials.ts`, `src/auth/admin-credentials.test.ts`
- Modify: `src/auth/session.ts` (+ `session.test.ts`), `src/auth/lockout.ts` (+ `lockout.test.ts`)

**Interfaces — Produces:**
```ts
// recovery-code.ts
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 16;
export function generateCode(): string;            // 16 chars, no dashes
export function normaliseCode(input: string): string; // strip spaces/dashes, upper-case
export function isWellFormedCode(code: string): boolean; // normalised, 16 chars, all in alphabet
export function formatCode(code: string): string;  // "ABCD-EFGH-JKMN-PQRS"

// admin-credentials.ts  (store: Store | StoreTx everywhere)
export const ADMIN_PASSWORD_KEY = "admin.passwordHash";
export const RECOVERY_HASH_KEY = "admin.recoveryHash";
export const RECOVERY_MADE_AT_KEY = "admin.recoveryMadeAt";
export async function getAdminPasswordHash(store, envHash: string): Promise<string>; // stored if isBcryptHash, else envHash
export async function setAdminPassword(store, hash: string, now: Date): Promise<void>;
export async function getRecoveryStatus(store): Promise<{ madeAt: Date } | null>;
export async function makeRecoveryCode(store, now: Date): Promise<string>; // writes hash+madeAt, returns plain normalised code
export async function checkRecoveryCode(store, input: string): Promise<{ ok: boolean; hash: string | null }>; // always one bcrypt compare; hash = stored hash that matched (for one-use check)

// session.ts
export async function deleteAdminSessions(store, exceptToken?: string): Promise<void>; // staffId IS NULL only

// lockout.ts
export async function liftLock(store, key: string): Promise<void>; // deletes the row, lifts even an active lock
export const RECOVERY_LOCK_KEY = "recovery";
```

- [ ] Write failing tests:
  - generateCode: 200 codes all length 16, every char in alphabet, no two equal; formatCode gives 4 groups of 4 joined by "-"; normaliseCode(" p3vw-8ktn 2hqd-mx6r ") === "P3VW8KTN2HQDMX6R"; isWellFormedCode false for 15 chars, for "O"/"0"/"1"/"I"/"L".
  - getAdminPasswordHash returns env hash on a fresh store; returns stored after setAdminPassword; ignores a stored value that is not a bcrypt hash.
  - makeRecoveryCode: returns a well-formed code; the stored value is not the code; getRecoveryStatus.madeAt equals now; a second call makes the first code fail checkRecoveryCode.
  - checkRecoveryCode: true for the code typed with dashes/lowercase; false for wrong code; false (and still calls verify) when no code exists — spy/mock `verifyPassword` via `vi.mock("./password", ...)` passthrough to assert it was called once.
  - deleteAdminSessions: removes all admin sessions, keeps staff sessions, keeps the `exceptToken` one.
  - liftLock: after 5 failures + lock, liftLock makes getLockState unlocked with full tries.
- [ ] Run `npx vitest run src/auth/recovery-code.test.ts src/auth/admin-credentials.test.ts src/auth/session.test.ts src/auth/lockout.test.ts` → FAIL.
- [ ] Implement (settings upsert like `setRequireSignIn` in `src/store/staff.ts`).
- [ ] Re-run → PASS. Commit `feat(auth): recovery code helpers, admin credentials in the store, admin-session revocation`.

### Task 2: Sign-in reads the stored hash; reset, admin change, server reset logic

**Files:**
- Modify: `src/auth/sign-in.ts` (+ `sign-in.test.ts`)
- Create: `src/auth/reset-admin.ts`, `src/auth/reset-admin.test.ts`

**Interfaces — Consumes:** Task 1. **Produces:**
```ts
export const RESET_WRONG_MESSAGE = "The user name or recovery code is wrong. Check both and try again.";
export function resetLockedMessage(retryAt: Date): string;
export type ResetInput = { user: string; code: string; next: string; repeat: string };
export type ResetResult =
  | { ok: true; token: string; expiresAt: Date; code: string }        // code = new plain normalised code
  | { ok: false; error: string; invalid?: "code" | "new" };
export async function attemptAdminReset(store, admin: { user: string }, input: ResetInput, now?: Date): Promise<ResetResult>;

export type AdminChangeInput = { current: string; next: string; repeat: string };
export type AdminChangeResult = { ok: true } | { ok: false; error: string; invalid?: "current" | "new" };
export async function changeAdminPassword(store, envHash: string, input: AdminChangeInput, keepToken: string, now?: Date): Promise<AdminChangeResult>;

export async function serverResetAdmin(store, plain: string, now?: Date): Promise<string>; // returns new plain code; throws hashPassword's Error for a bad password
```
Behaviour:
- `adminSignIn` uses `await getAdminPasswordHash(store, admin.passwordHash)`.
- attemptAdminReset order: (1) mismatch → `{error: MISMATCH_MESSAGE, invalid:"new"}`; hashPassword length errors → `{error, invalid:"new"}`, both WITHOUT counting a try; (2) `beginAttempt(recovery)`, not allowed → resetLockedMessage; (3) `sameText(user, admin.user)` AND `checkRecoveryCode` (compare always runs); wrong → failAttempt, then lock message or RESET_WRONG_MESSAGE with `invalid:"code"`; (4) right but lock now active → lock message; (5) one-use write: inside one transaction, re-read `admin.recoveryHash`; if it differs from the hash that matched → treat as wrong; else setAdminPassword + makeRecoveryCode + deleteAdminSessions(all) + liftLock(admin) + liftLock(recovery); (6) createSession(admin) after the transaction; return token + new code.
- changeAdminPassword: lock key `admin` (counted first with beginAttempt; message `changeLockedMessage`); mismatch/length → invalid "new" without counting; wrong current → failAttempt, `WRONG_CURRENT_PASSWORD` from `@/store/staff`, invalid "current"; right → setAdminPassword, deleteAdminSessions(store, keepToken), clearFailures(admin). Recovery code untouched.
- serverResetAdmin: hashPassword(plain) (throws on rules), then in one transaction setAdminPassword + makeRecoveryCode + deleteAdminSessions + liftLock(admin) + liftLock(recovery).

- [ ] Failing tests (each guard mutation-proof): sign-in uses stored hash (old env password refused after setAdminPassword); reset success returns new code, old password refused, new password signs in, old code refused, admin sessions gone, staff session kept, admin lock lifted; wrong user → vague error; no code saved → vague error and verify still called; 5 wrong → 6th says locked even with right code; reset lock does not lock sign-in (admin key untouched) and vice versa; mismatch/short password do not count a try; two parallel `attemptAdminReset` with the same right code → exactly one ok; changeAdminPassword keeps `keepToken` session, ends other admin sessions, keeps recovery code valid, 5 wrong current → locked; serverResetAdmin returns working code and new password works, throws for 11 chars.
- [ ] Run `npx vitest run src/auth/sign-in.test.ts src/auth/reset-admin.test.ts` → FAIL; implement; → PASS. Commit `feat(auth): admin reset with a recovery code, admin password change, server reset`.

### Task 3: Public reset screen, sign-in link, route rule

**Files:**
- Modify: `src/auth/access.ts` (EXACT: `["/sign-in/reset", { kind: "public" }]`) + `access.test.ts`
- Modify: `src/auth/address-limit.ts` (name union adds `"reset"`)
- Modify: `src/app/sign-in/sign-in-form.tsx` or `page.tsx`: under the form, link "Forgot admin password?" → `/sign-in/reset`, and the hint "Staff: ask your admin to reset your password." (muted, small)
- Create: `src/app/sign-in/reset/page.tsx`, `actions.ts`, `reset-form.tsx`, `reset-form.test.tsx`, `actions.test.ts`
- Create: `src/components/auth/recovery-code-box.tsx` (+ test): shows `formatCode(code)` in a mono, large, selectable box with a Copy button (navigator.clipboard, "Copied" feedback), the warning "This code is shown once. Your old code no longer works." Used by Tasks 3 and 4.

**Interfaces — Consumes:** `attemptAdminReset`, `resetLockedMessage` (Task 2). **Produces:** `RecoveryCodeBox({ code }: { code: string })`; `resetAction(prev: ResetState, fd: FormData): Promise<ResetState>` with `ResetState = { error: string | null; invalid?: "code" | "new"; code?: string }`.

Behaviour: action reads `assertStoreEnv(process.env).adminUser` (set-up error → same message as sign-in), `beginAddressTry("reset")`, fields sliced to 200; on ok sets the session cookie exactly as `signInAction` does and returns `{ error: null, code }` (no redirect). The form then renders the "Password changed" view: title "Password changed", line "You're signed in here. Every other device was signed out.", `RecoveryCodeBox`, a checkbox "I've saved my new code" that enables a Continue link/button to `/`. Fields per spec: Admin user name, Recovery code (help "16 letters and numbers. Dashes are optional."), New password ("At least 12 characters."), Repeat new password, button "Reset password" ("Resetting…" while pending). Invalid fields get `aria-invalid`. A "Back to sign in" link.

- [ ] Failing tests: access rule public for `/sign-in/reset` (and `/sign-in/reset/x` is not); action ok sets cookie and returns code; action wrong returns vague error; form shows success view only after ok and Continue disabled until checkbox ticked; sign-in page shows the link and hint.
- [ ] Run the new tests → FAIL; implement (load design-taste-frontend first; follow the canvas); → PASS. Commit `feat(sign-in): reset admin password with a recovery code`.

### Task 4: My Access admin cards, Make a new code, admin change password

**Files:**
- Modify: `src/app/(modules)/settings/access/page.tsx`, `my-access.tsx`, `my-access.test.tsx`
- Create: `src/app/(modules)/settings/access/actions.ts` (+ test), `new-code-dialog.tsx` (+ test)
- Modify: `src/app/change-password/page.tsx`, `actions.ts`, `actions.test.ts`, `change-password-form.tsx` (admin variant), `messages.ts`

**Interfaces — Consumes:** `getRecoveryStatus`, `makeRecoveryCode`, `changeAdminPassword`, `RecoveryCodeBox`. **Produces:** `makeRecoveryCodeAction(): Promise<{ code: string } | { error: string }>` (first line `requireAdmin()`).

Behaviour:
- Admin view of My Access (person.kind === "admin") adds two cards after "Your role": **Password** (text "Change the password you sign in with." + outline button "Change password" → `/change-password`) and **Recovery code**: when a code exists, a "Ready" badge and "Made on <d MMM yyyy> at <HH:MM> (Dhaka time)"; when none, a destructive-tinted warning "No recovery code yet. Make one now so you can reset a forgotten password."; button "Make a new code" (or "Make a code" when none) opening the dialog. Staff and visitors never see these cards (test it).
- Dialog: step 1 confirm — "Make a new recovery code?" / "Your current code will stop working." / Cancel + "Make new code"; step 2 — `RecoveryCodeBox` + "Your old code stopped working just now. Save this one somewhere safe." + Done (closes and refreshes the page with `router.refresh()`).
- `/change-password`: admin no longer redirected to `/`; sees the same three fields, description "Use at least 12 characters." and the note "Your recovery code stays the same.". `changePasswordAction` for an admin: `beginAddressTry("change-password")`, reads the current cookie token, calls `changeAdminPassword(store, envHash, …, token)`; ok → redirect `/settings/access`. Staff path unchanged. Update NOT_STAFF_MESSAGE usage accordingly (keep the export if tests use it).
- [ ] Failing tests: admin sees both cards with Ready/date or warning; staff/visitor do not; makeRecoveryCodeAction refuses a staff session and a visitor (NotAdminError message) and returns a working code for admin; admin change-password action happy path keeps this session, wrong current marks current; page renders admin form.
- [ ] Implement (design-taste-frontend; canvas); → PASS. Commit `feat(access): admin password and recovery code cards on My Access`.

### Task 5: Server command

**Files:** Create `scripts/admin-reset.ts`; modify `package.json` (`"admin:reset": "tsx scripts/admin-reset.ts"`); modify `README` section on admin password if one exists (grep `admin:hash`).

Behaviour: `loadEnvConfig(process.cwd())`, `assertStoreEnv(process.env)` → dataDir; open the store with `openStore(toFileUrl(path.join(dataDir, STORE_FILE)))`; ask "New admin password (12 to 72 characters): " and "Repeat it: " with hidden input (raw-mode stdin, echo nothing, Enter ends, Ctrl+C exits 1); mismatch → error exit 1; call `serverResetAdmin`; print to stdout: the formatted code and "Save this recovery code now. It is shown once. Every admin session was ended."; errors → stderr, exit 1. Logic is in `serverResetAdmin` (tested in Task 2); the script only does IO.
- [ ] Smoke test: run it against a scratch copy (`MEDIA_MIND_DATA_DIR` pointed at a temp folder, piped input is fine if raw mode falls back when `!process.stdin.isTTY`), then confirm the new password signs in via a small vitest or node check. Commit `feat(scripts): npm run admin:reset, the last-resort admin reset`.

### Task 6: End-to-end

**Files:** Create `e2e/admin-recovery.spec.ts`; modify `playwright.config.ts`.

The spec revokes every admin session, so it runs in its own project `admin-recovery` with `dependencies` on every other project (`chromium`, `phase1-flow`, `mobile`, `empty-store`, `fresh-store`, `ooh-walk`) and is added to `chromium`'s `testIgnore`. Flow: sign in as E2E_ADMIN → My Access → Make a code → read the code from the box → sign out → Sign in → "Forgot admin password?" → wrong code shows vague error → right code + new password → Password changed view, Continue disabled until ticked → Continue lands on `/` signed in → sign out → old password refused, new password works → finally reset back to `E2E_ADMIN.password` through the form with the second code so later runs are unaffected.
- [ ] Run `npx playwright test --project=admin-recovery` (it pulls dependencies; acceptable) → PASS. Commit `test(e2e): admin forgets the password and resets it with a recovery code`.
