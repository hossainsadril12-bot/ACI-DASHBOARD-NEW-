# Go-live package Implementation Plan

**Goal:** An eye button on every password box, and a Docker package that runs the dashboard on one small Linux server with https and nightly backups.

**Spec:** `docs/spine/specs/2026-12-24-go-live-package-design.md`

## Global Constraints

- Never open `D:/media-mind-data`. Never commit `.env*` (except `.env.example` files with empty values), `Asset/`, `.spine/`, `.claude/`.
- The image and the repository hold no secret and no client data. The repository is public.
- No new npm package.
- Security: no password in logs, addresses or storage; the app container runs as a non-root user; only Caddy publishes ports; Caddy must not trust an incoming `X-Forwarded-For`; the backup and data folders are readable by the app user only.
- Visible text: plain English, no em dash.

### Task 1: Show-password button

**Files:** create `src/components/ui/password-input.tsx` and `password-input.test.tsx`; change `src/app/sign-in/sign-in-form.tsx`, `src/app/sign-in/reset/reset-form.tsx`, `src/app/change-password/change-password-form.tsx`, `src/app/(modules)/settings/access/new-code-dialog.tsx`, `src/app/(modules)/settings/users/person-form.tsx`, and the e2e specs whose label lookup would now also match the button.

**Produces:** `PasswordInput(props: Omit<React.ComponentProps<"input">, "type">)`: the shared `Input` plus the button. Every other prop goes to the input.

- [ ] Failing tests: starts as `type="password"`; the button is `type="button"` with label "Show password"; a press shows the text, changes the label to "Hide password" and keeps the value; a second press hides it; a form submit hides it; a disabled input disables the button; `aria-invalid`, `aria-describedby`, `id`, `name`, `autoComplete`, `className` reach the input.
- [ ] Run them, see them fail. Build the component. Run them, see them pass.
- [ ] Use it in the five places. A test lists every `type="password"` left in `src` and allows only the hidden placeholder.
- [ ] e2e: exact labels where needed; one step on the sign-in page presses the eye and reads the text.
- [ ] vitest for the touched folders, tsc, eslint. Commit.

### Task 2: Server package

**Files:** `next.config.ts` (`output: "standalone"` only when `BUILD_STANDALONE=1`), `Dockerfile`, `.dockerignore`, `deploy/compose.yml`, `deploy/Caddyfile`, `deploy/.env.example`, `deploy/setup-server.sh`, `deploy/update.sh`, `deploy/README.md`, `scripts/server/retention.mjs`, `scripts/server/backup.mjs` with tests, `.github/workflows/server-image.yml` at the repository root.

**Produces:**

- `retention.mjs`: `keepers(names: string[], now: Date): Set<string>`, pure. Names are `media-mind-YYYY-MM-DDTHH-mm.db` (Dhaka time). Keeps the last 14 nights, the newest of each of the last 13 ISO weeks, the newest of every month. A name it does not know is always kept.
- `backup.mjs`: `node backup.mjs --once` makes one checked copy, prunes and exits 0, or exits 1 and deletes nothing. Without `--once` it waits for 02:30 Dhaka each night.
- Image commands: `restore-backup`, `admin-reset` and `hash-password`, each runnable with `docker compose run --rm app ...`.

- [ ] Failing tests for `keepers` (20 nights, week edges over New Year, a month kept after a year, unknown names, empty list) and for `--once` (a temp store open for writing at the same time, a broken source, two runs in one minute). See them fail, build, see them pass.
- [ ] Standalone build without Docker: start `server.js` with a temp data folder and check sign-in, static files, a PDF and an Excel download (fonts), migrations from `drizzle-store`, an upload over 10 MB.
- [ ] Dockerfile (Node 22 slim, npm ci, clean `.next`, non-root user, health check), compose, Caddyfile, scripts, guide.
- [ ] Workflow: on `workflow_dispatch` only. Builds the image, runs it behind Caddy with a test admin, checks that sign-in answers, a restart keeps the data, `--once` makes a copy, the user is not root, and no `.env` or `.db` file is in the image. Then keeps the image as a build artifact (`docker save` through gzip).
- [ ] vitest, tsc, eslint, `sh -n` on the scripts. Commit.

### Finish

Stack on the finished `plan-sqlite` branch, whole browser suite once, final whole-branch review from 256f480, live test, the user's OK, one landing on main. Then: run the workflow, load the image on the server, put the checked data copy in place, turn on required sign-in, connect the domain, take a first backup, test a restore.
