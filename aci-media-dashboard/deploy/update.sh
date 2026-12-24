#!/usr/bin/env bash
# Puts a version of the dashboard on this server, the first one or a newer one:  bash update.sh media-mind-<version>.tar.gz
# It makes a backup first, and goes back to the version before by itself when the new one does not work.
set -euo pipefail

say() { printf '\n== %s\n' "$*"; }
stop() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }
id_of() { docker image inspect --format '{{.Id}}' "$1" 2>/dev/null || true; }
version_of() { docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.version"}}' "$1" 2>/dev/null || echo unknown; }
start() { docker compose up -d --wait --wait-timeout 180; }

[ "$(id -u)" = 0 ] || stop "run this as root."
[ $# = 1 ] || stop "say which file to install: bash update.sh media-mind-<version>.tar.gz"
file=$(realpath -- "$1")
[ -f "$file" ] || stop "there is no file $file."
cd "$(dirname "$(realpath "$0")")"
[ -f .env ] || stop "there is no .env file here. Run setup-server.sh first."
grep -Eq '^SITE_DOMAIN=[A-Za-z0-9.-]+[[:space:]]*$' .env || stop "SITE_DOMAIN in $PWD/.env must be only the name, like dashboard.example.com."
if grep -q '^SITE_DOMAIN=www\.' .env; then stop "write SITE_DOMAIN in $PWD/.env without www. The www address goes there by itself."; fi
grep -Eq '^ADMIN_USER=.+' .env || stop "ADMIN_USER is empty in $PWD/.env."

say "Loading $(basename "$file")"
loaded=$(docker load -q -i "$file") || stop "the file could not be loaded. Nothing was changed. Copy it to the server again."
tag=$(printf '%s\n' "$loaded" | sed -n 's/^Loaded image: \(media-mind:.*\)$/\1/p')
[ -n "$tag" ] || stop "this file is not a dashboard image. Nothing was changed."
new=$(id_of "$tag")
old=$(id_of media-mind:current)
if [ -z "$old" ]; then docker tag "$tag" media-mind:current; fi

if ! grep -Eq '^ADMIN_PASSWORD_HASH=bcrypt:.+' .env; then
  stop "the admin password is not set yet. Run:  docker compose run --rm app hash-password
Put the line it prints in $PWD/.env, then run this again."
fi

if [ -f data/media-mind.db ]; then
  say "Making a backup first"
  docker compose run --rm -T backup backup --once || stop "the backup failed, so the update did not start. The site still runs the version it had."
fi

say "Starting version $(version_of "$tag")"
if [ -n "$old" ] && [ "$old" != "$new" ]; then docker tag media-mind:current media-mind:previous; fi
docker tag "$tag" media-mind:current
if start; then
  # Keep this version and the one before; older images only fill the disk.
  for t in $(docker images media-mind --format '{{.Tag}}'); do
    case "$t" in current | previous) ;; *) docker rmi "media-mind:$t" >/dev/null || true ;; esac
  done
  say "Done. The site now runs version $(version_of media-mind:current)."
  exit 0
fi

say "The new version did not start. Its last messages:"
docker compose logs --no-color --tail 40 app || true
previous=$(id_of media-mind:previous)
if [ -z "$previous" ] || [ "$previous" = "$new" ]; then
  stop "the site is NOT running, and there is no version before this one to go back to."
fi
say "Going back to version $(version_of media-mind:previous)"
docker tag media-mind:previous media-mind:current
if start; then
  stop "the update failed. The site runs the version from before, $(version_of media-mind:current), with all its data."
fi
stop "the update failed, and the version from before did not start either. The site is NOT running. Look at: docker compose logs app"
