# Per-person access, part 1 — design

Date: 13 Dec 2026. Branch: `per-person-access`. PRD v2.1 says per-person access is "built and can be switched back on later". Drawings: canvas frames 7 (Access IA), 8 (Staff sign-in), 9 (Admin adds a person).

## Decisions already made by the owner

1. The admin types each person's staff ID, name and a first password. The person must change it at first sign-in.
2. "Require sign-in" starts off. While it is off, people who are not signed in read every page, as today.
3. Editors upload whole files (all businesses), as today.
4. Plan and budget editing stay admin only.
5. People limited to some businesses never get the original Excel files (source download, Upload History file links).
6. The admin keeps today's sign-in (`ADMIN_USER` + `ADMIN_PASSWORD_HASH` from the environment).
7. Brands per person are part 2. Not in this branch.

## Words

- **Person (staff):** an account the admin makes: staff ID, name, role, sections, businesses, on/off.
- **Role:** Editor (can upload and make manual entries) or Viewer (reads only).
- **Section:** one menu group the admin can give: Home, Campaign Performance, Plan, Media Spend, Channel Wise Spend, Billing & Statement.
- **Business access:** all businesses, or a chosen list.
- **Visitor:** someone not signed in.

## Who sees what

- **Admin:** everything, as today. Only the admin sees 7.1 User Settings, 6.4 Businesses & Brands edits, backups, Plan edits, USD rate, restore of old versions, OOH site edits and photos.
- **Visitor:** with "Require sign-in" off, the same as today (every page, read only). With it on, every page and every API sends them to Sign in (API: 401).
- **Person:**
  - Sees only the sections the admin gave. The menu hides the rest. Opening a hidden page by link shows a "No access" page (server-enforced in `src/proxy.ts`).
  - Section 6 Data Entry (6.1 Upload, 6.2 Manual Entry, 6.3 Upload History) is open to Editors only. 6.4 Businesses & Brands is admin only.
  - 7.2 Data Sources and 7.3 My Access are open to every person. 7.3 lists their role, sections and businesses, and has "Change password".
  - The old pages (old-home, performance, digital, competitors, spend, billing (old), uploads, old-settings) are never open to a person.
  - Default deny: any page not on the access map is "No access" for a person. New pages must be added to the map on purpose.
- **Businesses:** a person limited to some businesses sees only their rows on every page and every download. The Business filter lists only their businesses; "All businesses" means all of theirs. Rows with no known business are hidden from them. Channel Wise Spend and Plan have no business split; giving the section gives the whole section (the User Settings screen says so).

## Sign-in

- One Sign in page for the admin and for people. Fields: "Staff ID or user name", "Password".
- The admin signs in exactly as today. A staff ID can never equal the admin user name.
- Wrong tries: 5 then a 10-minute lock, as today, counted per typed name (the admin, and each well-formed staff ID whether or not it exists, so the lock never tells which IDs exist; badly formed input shares one count). Old unlocked counts are pruned. Every wrong try shows the same message, "Wrong staff ID or password.", with no tries count. A per-address limit on sign-in tries stops one password being tried against many IDs.
- A person who is switched off cannot sign in ("Wrong staff ID or password", same message as a wrong password).
- First sign-in (or after the admin gives a new password): the person goes to "Set your own password" and can do nothing else until it is done. New password: at least 12 characters, not the same as the one the admin gave.
- Sessions stay 8 hours, cookie `mm_admin`, only the token hash stored. A session row now says whose it is (admin or a staff ID). Switching a person off, giving them a new password, or the person changing it ends all their sessions.

## 7.1 User Settings (admin only)

- The "Require sign-in" switch (default off), with one line saying what it does.
- A list of people: staff ID, name, role, sections, businesses, on/off.
- "Add person": staff ID, name, first password, role, sections (tick boxes), businesses (All, or tick some).
- Edit a person: the same fields except staff ID. Switch off / on. "Give a new password".
- Every change is a server action guarded by `requireAdmin()`.

## Server rules (where the checks live)

- `src/auth/access.ts` (new, the one seam): who is asking (`getPerson()`), what a person may open (`canOpen(person, pathname)`), may they enter data (`canEnterData`), their business scope, and whether source files are allowed.
- `src/proxy.ts`: for every page request and every server-action POST (not `/api/*`, not `/_next`, not files), visitors are sent to Sign in when required; people with a password to change are sent to "Set your own password"; other blocked pages are redirected to "No access" (`/no-access`). A server-action POST on a blocked page is refused too, because Next can render the page after an action. The month and brand rewrite stays as it is.
- Server actions: data entry (`saveChannelAction`, `saveFyAction`, `changeBillboardAction`) use the new `requireDataEntry()`; every other write stays `requireAdmin()`. The guard test is extended: an Editor is refused every admin action, a Viewer every action, a person with a password to change every action.
- API routes: each route checks access itself (same rules as its page). Upload preview/publish accept Editors. OOH master and photos stay admin only. Source download and Upload History file links refuse people limited to some businesses.
- Business scope: the page builders and the download builders take a scope (one business, a set of businesses, or all). TypeScript forces every builder to handle the set case.

## Store changes

- New table `staff`: id (staff ID, stored upper-case, 2 to 40 of letters, digits, dot, dash, underscore), name, password hash (bcrypt, same format as the admin's), must-change flag, role, on/off, sections (JSON list), businesses (JSON list, or null for all), created and updated times.
- `admin_session` gets `staff_id` (null = admin).
- `login_lock` keys: `admin`, `staff:<ID>`, `staff:?`.
- Setting `requireSignIn` (default false).
- One new migration in `drizzle-store/`.

## Out of scope

- Brands per person (part 2, tomorrow).
- Self sign-up, email, password reset by email.
- An activity log of who changed what.
- Business limits on uploads (decision 3): editors upload whole files, for every business.
- Manual entries do follow the business limit, because a limited person only sees their own rows. Their FY save keeps every row they did not open exactly as stored, and they cannot add a brand or bill for another business.

## Testing

- Unit tests with `createTestStore()`: staff create/edit/off, sign-in paths (admin, staff, wrong, off, locked, must-change), sessions ended on off/new password, `canOpen` for every page and role, business scope on every builder (a limited person never sees another business's rows), the extended guard test.
- Playwright on 3100 with the test admin: admin adds a person; the person signs in, sets a password, sees only their sections and businesses; a blocked link shows No access; Require sign-in on sends a visitor to Sign in.
- Live test on mm-live 3200 with subtitles, report in `.spine`.

## Threat notes for the final review

Account takeover by guessing (lock per account), a switched-off person keeping a session (sessions deleted), a person reaching hidden data by URL or API (proxy + per-route checks + builder scope), a person widening their own rights (all people edits are admin-only actions), a person learning other businesses through downloads (download builders use the same scope; source files refused).
