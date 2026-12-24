# Go-live package and show-password button: design

Asked for by the user on 24 Dec 2026: the server package plan shown that day, with one addition ("in password eye icon need to add").

## 1. Show-password button

- Every password box a person types in gets an eye button at its right end: Sign in, Change password (3 boxes), Reset admin password, the new recovery code dialog, and the first and new password in People and access.
- Pressing it shows the typed text; pressing it again hides it. The box starts hidden each time it opens.
- The box goes back to hidden when its form is sent, so the browser saves it as a password and nothing stays on screen.
- It is a real button (`type="button"`), reachable by keyboard, label "Show password" or "Hide password". Icons come from lucide, which the app already uses. Touch size on a phone is 44 px.
- Nothing about sign-in, hashing, limits or stored data changes. The password never goes to a log, the address or storage.
- The hidden placeholder on Change password keeps its plain box.

## 2. Server package

One rented Linux server (2 GB, Singapore). Docker Compose runs three services:

- **app**: the Next.js server as a non-root user. Its data folder is a folder on the server (`/opt/media-mind/data`), so updating the app never touches it. It restarts by itself.
- **caddy**: the only service open to the internet (80, 443). It gets and renews the https certificate, and passes the visitor's address on, which the sign-in limits need. `www.` goes to the main name.
- **backup**: the app image running a nightly job at 02:30 Dhaka time. It makes a consistent copy with `VACUUM INTO`, checks it with `PRAGMA integrity_check`, and only then keeps it in `/opt/media-mind/backups`.

Copies kept: every night for the last 14 nights, the newest of each week for 13 weeks, the newest of each month forever. A failed night never deletes an older copy. The provider's daily server backup is separate.

Rules:

- The image holds no secret and no client data. The admin name and hash come from `/opt/media-mind/.env` on the server.
- The image is built on GitHub Actions or on a PC with Docker, from a clean `.next`, never on the 2 GB server. The build also starts the image and checks that Sign in answers, that data survives a restart, and that a backup is made.
- Restoring a backup and resetting the admin password must work on the server with one command each.
- The domain is one setting, so it can change without a new build.
- Only 22, 80 and 443 are open. Logs are capped so they cannot fill the disk.
- Sign-in is required for every reader before the site opens.

## Out of scope

A second server, automatic deploys, email, monitoring services, copies to another cloud.
