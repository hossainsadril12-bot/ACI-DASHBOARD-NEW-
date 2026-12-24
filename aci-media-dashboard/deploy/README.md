# Put the dashboard on a server

One DigitalOcean server runs everything: the app, Caddy (https) and a nightly backup. All of it lives in `/opt/media-mind`:

| Path | What it is |
| --- | --- |
| `.env` | The settings: address, admin name, admin password hash. Never share it. |
| `data/media-mind.db` | All the data, uploaded files and photos included |
| `backups/` | The nightly copies |

In this guide `SERVER_IP` is the server's address, and `<version>` is the version in the file name.

## First time

**1. Make the server.** DigitalOcean, Create, Droplet: Singapore, plain **Ubuntu 24.04**, 2 GB memory, sign in with an SSH key. Leave IPv6 off. Turn on DigitalOcean's own daily backups.

**2. Get the package.** On GitHub: Actions, Server package, Run workflow. When it is green, download `media-mind-server-<version>` at the bottom of the run. It is kept for 3 days. Unpack it on your PC and rename the folder to `media-mind`.

**3. Copy it to the server.** On your PC, in the folder that holds `media-mind`:

```
scp -r media-mind root@SERVER_IP:/opt/
```

**4. Prepare the server.** This installs Docker, a swap file, the firewall and automatic security updates. It is safe to run again.

```
ssh root@SERVER_IP
cd /opt/media-mind
bash setup-server.sh
```

**5. Choose the address.** Run `nano .env` and fill in `SITE_DOMAIN` and `ADMIN_USER`.

- **No domain yet:** use the server's address with dashes and `.sslip.io`. For the server 203.0.113.5 that is `203-0-113-5.sslip.io`. It works at once, with https.
- **Your own domain:** write it without `https://` and without `www`. First point it at the server, see "Connect the domain" below.
- **`ADMIN_USER`:** choose a name that is not easy to guess, so not `admin`. Five wrong tries lock the admin's sign-in for 10 minutes, and anyone who knows the name can do that.

**6. Set the admin password and start.** The first command stops and asks for the password. The second asks for it twice, shows nothing while you type, and prints one line. Put that line in `.env` in place of the empty `ADMIN_PASSWORD_HASH=`, then run the first command again.

```
bash update.sh media-mind-<version>.tar.gz
docker compose run --rm tools hash-password
```

Open `https://` and your address. The certificate can take a minute. The site always asks visitors to sign in.

**7. Bring in the data from the PC,** as in the next part. Skip this if you start empty.

**8. Make a recovery code.** Do this after step 7, because the data from the PC replaces an earlier code. Sign in as the admin. In My Access, make a recovery code and save it.

## Bring in the data from the PC

On the PC, sign in as the admin and download a backup from the top bar. If the admin password was ever changed or reset on the PC, that password comes with the copy. Otherwise the one in `.env` stays. The user name is always the one in `.env`. Copy the file to the server under a simple name:

```
scp media-mind-backup-....db root@SERVER_IP:/root/first-data.db
```

On the server:

```
cd /opt/media-mind
install -o 10001 -g 10001 -m 600 /root/first-data.db backups/first-data.db
docker compose stop app backup && docker compose run --rm tools restore-backup /backups/first-data.db; docker compose up -d
```

Open the site in a private window: it must ask you to sign in. Then remove the extra copies: `rm /root/first-data.db backups/first-data.db`. Now make the recovery code, step 8.

## Connect the domain

In Cloudflare, DNS, add two records:

- Type A, name `@`, the server's address, Proxy status **DNS only** (grey cloud)
- Type A, name `www`, the same address, **DNS only**

Keep them on DNS only. With the orange cloud every visitor would look like one address, and the sign-in limit would lock people out together. Do not add an AAAA record, for the same reason.

Then change `SITE_DOMAIN` in `.env` and run `docker compose up -d`. Nothing else changes, and everyone signs in again.

The site tells browsers to use only https for your domain and every name under it, for a year. So any other site under this domain needs https too.

## Update to a new version

On your PC, delete or rename the old `media-mind` folder first. Get the package as in step 2, and again rename the folder to `media-mind`. Copy the whole folder over the old one. This also brings the new `Caddyfile`, `compose.yml` and `update.sh`. Your `.env`, `data` and `backups` are not in the package, so they stay as they are.

```
scp -r media-mind root@SERVER_IP:/opt/
ssh root@SERVER_IP
cd /opt/media-mind
bash update.sh media-mind-<version>.tar.gz
```

It makes a backup and names it, starts the new version, and goes back to the version before by itself if the new one does not work. The site is away for some seconds. When the site works, delete the `media-mind-<version>.tar.gz` file.

If the new version does not work, it also puts back the `compose.yml` and `Caddyfile` that work, and prints the line that brings the new ones back for the next try. If you forget that line, the next try stops and asks you to choose.

To go back by hand to the version before, with its own `compose.yml` and `Caddyfile`:

```
cp .previous/* .working/ && cp -p .previous/* . && docker tag media-mind:previous media-mind:current && docker compose up -d --force-recreate
```

After going back, look through the site. If the pages work, do nothing more: no data is lost. Only if pages show errors, the new version may have changed the data. Then restore the backup that `update.sh` named, as in "Restore a backup". What was entered after the update is lost.

## Backups

Every night at 02:30 (Dhaka) the server makes a copy, checks it, and only then removes old ones. It keeps every copy of the last 14 days, the newest of each week for 13 weeks, and the newest of each month forever. A failed night removes nothing. Files with other names are never touched.

```
ls -lh backups                                  # what is there
docker compose logs backup                      # what happened at night
docker compose run --rm backup backup --once    # make one now
```

**Once a week:** run `ls backups` and check that the newest copy is from last night. If it is not, `docker compose logs backup` says why. Also run `df -h /` and look at the free disk space, because the monthly copies are kept forever. The copies are on the same server, so save the newest one on your PC:

```
scp root@SERVER_IP:/opt/media-mind/backups/media-mind-....db .
```

## Restore a backup

Put the backup's name in this one line. It stops the site, restores and starts it again:

```
docker compose stop app backup && docker compose run --rm tools restore-backup /backups/media-mind-....db; docker compose up -d
```

If the restore is refused, the data stays as it was. After a restore everyone signs in again. The admin password and the recovery code are the ones from that backup, so make a new recovery code if you do not have that one. The data from before is kept in `data/` as `media-mind.before-restore-....db`. Delete it, with its `-wal` and `-shm` files, when you no longer need it.

## Admin password lost

```
docker compose run --rm tools admin-reset
```

It asks for a new password twice, shows nothing while you type, and prints a new recovery code once. The app can keep running. Changing `ADMIN_PASSWORD_HASH` in `.env` does not change the password of a site that already has one.

## When something is wrong

```
docker compose ps -a                 # app and backup must say healthy, caddy must say Up
docker compose logs --tail 100 app
docker compose logs --tail 100 caddy # certificate problems
df -h /                              # free disk space
```

- **No https:** the address must point at this server (`ping` your domain), and ports 80 and 443 must be open. DigitalOcean's own firewall, if you use it, must allow them too.
- **"address already in use":** another program on the server holds port 80 or 443, so Caddy cannot start. `ss -tlnp` shows which one. Stop it, then run the same command again. The data is fine, so do not restore a backup for this.
- **A big upload fails on a slow connection:** an upload that takes more than 5 minutes is cut off. Try again on a faster connection.
- **Backup says healthy:** that only means it can write to its folder. Whether last night's copy worked, `ls backups` tells you, see "Backups".
- **After a server restart** everything starts by itself.
- **Once a month:** `apt update && apt upgrade -y && reboot`. This also updates Docker.
- Changed the `Caddyfile`? Run `docker compose up -d --force-recreate caddy`.
