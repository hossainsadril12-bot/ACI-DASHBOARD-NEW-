# Admin password recovery: design

Date: 14 Dec 2026. Branch: `admin-recovery` (starts from `brands-per-person` b442300, the same content as main after part 2 merges).
Screens: design canvas artifact 05b2b06b-1e93-44cb-9daf-6fdc850e38b8 (row 1: forgot password; row 2: keep a code ready, last resort). The owner approved them on 14 Dec ("Ok got implement it").

## Goal

If the admin forgets the password, the admin can get back in alone, without a developer, using a recovery code they saved earlier. If the code is lost too, someone with access to the server runs one command.

## Decisions (owner answers)

- Who can reset: the admin alone, with a recovery code.
- Last resort: a server command, `npm run admin:reset`.
- Signing in or out never changes the code. The code changes only after (a) a reset with it, (b) "Make a new code" on My Access, or (c) the server command.
- Staff are unchanged: a staff member who forgets their password asks the admin, as today.

## Decisions made in this spec (high confidence, stated as assumptions)

1. **The admin password moves into the store.** A reset must work with no restart, so a hash in `.env.local` cannot be the live value. New setting keys:
   - `admin.passwordHash`: the bcrypt hash, same format as `ADMIN_PASSWORD_HASH`.
   - `admin.recoveryHash`: the bcrypt hash of the normalised recovery code, plus `admin.recoveryMadeAt` (ms).
   The store value wins. While `admin.passwordHash` is absent, the env `ADMIN_PASSWORD_HASH` is used, so existing installs keep working with no step. The env var stays required at start-up (the boot check is unchanged). `ADMIN_USER` stays in env and is never stored.
2. **The code.** 16 characters from a 32-letter alphabet without look-alikes (`23456789ABCDEFGHJKMNPQRSTUVWXYZ`, no 0/O/1/I/L), from `crypto.randomInt`, shown as 4 groups of 4 (`P3VW-8KTN-2HQD-MX6R`). Input is normalised: spaces and dashes removed, upper-cased. About 80 bits, so guessing is not practical; the lock makes it more so.
3. **Stored only as a hash.** bcrypt, like passwords. The plain code exists only in the one response that shows it and is never logged.
4. **The reset form has its own lock key `recovery`**, with the same rules as sign-in (5 wrong tries, 10 minutes, counted before checking). A separate key means a stranger hammering the reset form cannot also lock the admin out of normal sign-in, and the other way round.
5. **One vague error.** A wrong user name, a wrong code or no code saved gives the same message: "The user name or recovery code is wrong. Check both and try again." The check runs a bcrypt compare even when there is no stored code (dummy hash), so timing does not leak which part was wrong.
6. **On a successful reset:** the new password hash and a new code are written in one transaction, every admin session is ended (staff sessions are not touched), the `recovery` and `admin` locks are cleared, a new admin session starts on this device, and the screen shows the new code once.
7. **"Make a new code" on My Access** needs the admin to be signed in and to type the current password in the confirm step (owner decision, 14 Dec, after the final review: a borrowed signed-in session must not be enough to take the account). A wrong password counts against the `admin` lock, like Change password. Then it replaces the code and shows the new one once. The old code stops working at once.
8. **Admin "Change password" on My Access** asks for the current password, then the new one twice. It keeps the recovery code and this device's session. It ends the admin's other sessions.
9. **No code yet.** My Access shows a warning, "No recovery code yet. Make one now so you can reset a forgotten password." The reset form still shows the vague error, never "no code".
10. **The server command** `npm run admin:reset` (tsx script) uses the same data folder as the app (`MEDIA_MIND_DATA_DIR`), asks for the new password twice (hidden input, 12 to 72 characters), writes the password and a new code, ends every admin session, clears the locks, and prints the new code once. No restart: the app reads the store on every sign-in.

## Screens

- **Sign in** (`/sign-in`): a "Forgot admin password?" link under the form; a small hint "Staff: ask your admin to reset your password."
- **Reset admin password** (`/sign-in/reset`, public): Admin user name; Recovery code (help "16 letters and numbers. Dashes are optional."); New password ("At least 12 characters."); Repeat; "Reset password". Errors: the vague message above, the lock message, the same password rules and mismatch messages as `/change-password`.
- **Password changed**: "You're signed in here. Every other device was signed out." The new code with Copy, the warning that it is shown once and the old code no longer works, a checkbox "I've saved my new code" that enables Continue (goes to `/`).
- **My Access, admin view** (`/settings/access`): a Password card ("Change password") and a Recovery code card ("Ready" and "Made on <date> at <time>", or the no-code warning; "Make a new code").
- **Make a new code** dialog: confirm step, then the code with Copy, "Your old code stopped working just now...", Done.
- **Change your password** (admin): Current, New, Repeat, "Save password", note "Your recovery code stays the same."

Visual language follows the app tokens (DM Sans, primary #007F48, cards white on #F5F7FA, dark mode tokens) and the canvas.

## Seams

- `src/auth/admin-credentials.ts`: `getAdminPasswordHash(store, envHash)`, `setAdminPassword(store, hash, now)`, `getRecoveryStatus(store) → { madeAt: Date } | null`, `makeRecoveryCode(store, now) → plain code` (writes hash), `checkRecoveryCode(store, input) → boolean` (constant work).
- `src/auth/recovery-code.ts`: `generateCode()`, `normaliseCode(input)`, `formatCode(code)`.
- `src/auth/reset-admin.ts`: `attemptAdminReset(store, admin, input, now)` with lock key `recovery`, returning ok + session + new code, or the vague error / lock message / field errors.
- `src/auth/sign-in.ts`: `adminSignIn` reads the hash through `getAdminPasswordHash`.
- `src/auth/session.ts`: `deleteAdminSessions(store, exceptTokenHash?)`.
- `scripts/admin-reset.ts` + `package.json` script `admin:reset`.
- UI: `src/app/sign-in/reset/*`, My Access admin cards and dialog, admin change-password action.

## Security notes (for the threat model)

Public endpoint added (`/sign-in/reset`): locked by its own key, same vague error, constant-time-ish compare, codes and passwords only as bcrypt hashes, no code in logs or URLs, sessions revoked on reset, `ADMIN_USER` compared with `sameText`. Server actions on My Access require `requireAdmin()`; a staff session can never reach them. The proxy must allow `/sign-in/reset` without a session.

## Out of scope

- Email or SMS recovery; more than one admin; staff self-service reset.
- Changing the admin user name.
- Showing a code again after it was shown once.

## Done means

Unit tests for each seam (including wrong-code, lock, no-code, session revocation, env fallback), an end-to-end test for the forgot flow, `npx next build` passes, final review with a threat model is clean, and a live test with subtitles on a scratch data copy.
