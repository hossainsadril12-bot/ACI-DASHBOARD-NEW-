#!/usr/bin/env bash
# Puts a version of the dashboard on this server, the first one or a newer one:  bash update.sh media-mind-<version>.tar.gz
# It makes a backup first, and goes back to the version before by itself when the new one does not work.
set -euo pipefail

say() { printf '\n== %s\n' "$*"; }
stop() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }
id_of() { docker image inspect --format '{{.Id}}' "$1" 2>/dev/null || true; }
version_of() { docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.version"}}' "$1" 2>/dev/null || echo unknown; }
# Asked again after "up --wait", because Compose before 5.5.1 can report a version that never got healthy as started.
healthy() { [ "$(docker inspect --format '{{.State.Health.Status}}' "$(docker compose ps -q "$1")" 2>/dev/null)" = healthy ]; }
# Caddy is made new every time, so a changed Caddyfile always takes effect.
start() {
  opening="" # says whether it came as far as Caddy
  docker compose up -d --wait --wait-timeout 180 app backup && healthy app && healthy backup && opening=1 &&
    docker compose up -d --wait --wait-timeout 60 --force-recreate caddy
}
# What to add when a start failed only because of Caddy. The app and the data are fine then, so a restore would not help.
caddy_hint() {
  if [ -n "$opening" ] && healthy app && healthy backup; then
    printf '%s\n' "The dashboard itself runs and can read its data. Only Caddy, which opens it to the internet, did not start." \
      'If the messages above say "address already in use", another program holds port 80 or 443. This shows which:  ss -tlnp'
  fi
}
restore_line() {
  [ -n "$1" ] || { echo "(there was no data yet, so there is no backup)"; return; }
  echo "docker compose stop app backup && docker compose run --rm tools restore-backup /backups/$1; docker compose up -d"
}
# .working holds the compose.yml and Caddyfile of the version that runs, .previous those of media-mind:previous.
in_use() { cmp -s compose.yml "$1/compose.yml" && cmp -s Caddyfile "$1/Caddyfile"; }
COPY_AGAIN="copy the whole package to the server again"
# Puts the working pair back. The new pair is kept in .refused, because a next try with the new version needs it.
# Nothing here may stop the script, also not a full disk: the site must still go back.
files_back() {
  local next="run:  cp .refused/* $PWD/"
  if [ ! -d .working ] || in_use .working; then return 0; fi
  rm -f .refused/* || true
  if ! { mkdir -p .refused && cp compose.yml Caddyfile .refused/; }; then
    rm -f .refused/* || true
    next=$COPY_AGAIN
  fi
  # -p keeps the older date: that is how refused_waits tells these files from a new copy of the package.
  if cp -p .working/compose.yml .working/Caddyfile .; then
    printf '\n%s\n' "compose.yml and Caddyfile are again the ones that work.
Before you try the new version again, $next" >&2
  else
    printf '\n%s\n' "compose.yml and Caddyfile could not be put back. The ones that work are in $PWD/.working." >&2
  fi
}
stop_unchanged() { files_back; stop "$1"; }
# The files of a refused version wait in .refused, and the ones in use are neither those nor both copied here later.
refused_waits() {
  [ -d .refused ] && ! in_use .refused && ! { [ compose.yml -nt .refused ] && [ Caddyfile -nt .refused ]; }
}

# Everything runs inside main, which bash reads whole before it starts, so replacing this file during a run is safe.
main() {
  [ "$(id -u)" = 0 ] || stop "run this as root."
  [ $# = 1 ] || stop "say which file to install: bash update.sh media-mind-<version>.tar.gz"
  local file loaded tag new old check made copy="" hint again t
  file=$(realpath -- "$1")
  [ -f "$file" ] || stop "there is no file $file."
  cd "$(dirname "$(realpath "$0")")"
  exec 9> /run/lock/media-mind-update.lock
  flock -n 9 || stop "another update is running. Wait until it is done."
  if refused_waits; then
    check="cp .refused/* $PWD/"
    if [ ! -f .refused/compose.yml ] || [ ! -f .refused/Caddyfile ]; then check=$COPY_AGAIN; fi
    stop "an earlier update did not work, and compose.yml and Caddyfile are not the ones that came with it.
The site was not changed. Do one of these, then run this again:
- use the files of the update that failed:  $check
- keep the files that are here now (choose this if you have just copied a newer package):  rm -r $PWD/.refused"
  fi

  [ -f .env ] || stop "there is no .env file here. Run setup-server.sh first."
  grep -Eq '^SITE_DOMAIN=[A-Za-z0-9.-]+[[:space:]]*$' .env || stop "SITE_DOMAIN in $PWD/.env must be only the name, like dashboard.example.com."
  if grep -q '^SITE_DOMAIN=www\.' .env; then stop "write SITE_DOMAIN in $PWD/.env without www. The www address goes there by itself."; fi
  grep -Eq '^ADMIN_USER=.+' .env || stop "ADMIN_USER is empty in $PWD/.env."

  say "Loading $(basename "$file")"
  loaded=$(docker load -q -i "$file") || stop_unchanged "the file could not be loaded. The site was not changed. Copy it to the server again."
  tag=$(printf '%s\n' "$loaded" | sed -n 's/^Loaded image: \(media-mind:.*\)$/\1/p')
  [ -n "$tag" ] || stop_unchanged "this file is not a dashboard image. The site was not changed."
  new=$(id_of "$tag")
  old=$(id_of media-mind:current)
  if [ -z "$old" ]; then docker tag "$tag" media-mind:current; fi

  if ! grep -Eq '^ADMIN_PASSWORD_HASH=bcrypt:.+' .env; then
    stop "the admin password is not set yet. Run:  docker compose run --rm tools hash-password
Put the line it prints in $PWD/.env, then run this again."
  fi
  check=$(docker compose run --rm -T --no-deps caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1) ||
    stop_unchanged "Caddy cannot start with the new compose.yml and Caddyfile. The site was not changed. It says:
$check"

  if [ -f data/media-mind.db ]; then
    say "Making a backup first"
    made=$(docker compose run --rm -T backup backup --once) || stop_unchanged "the backup failed, so the update did not start. The site still runs the version it had."
    printf '%s\n' "$made"
    copy=$(printf '%s\n' "$made" | sed -n 's/^Backup made: //p')
  fi

  say "Starting version $(version_of "$tag")"
  if [ -n "$old" ] && [ "$old" != "$new" ]; then
    docker tag media-mind:current media-mind:previous
    rm -rf .previous
    if [ -d .working ]; then cp -r .working .previous; fi
  fi
  docker tag "$tag" media-mind:current
  if start; then
    rm -rf .refused
    mkdir -p .working
    cp compose.yml Caddyfile .working/
    # Keep this version and the one before; older images only fill the disk.
    for t in $(docker images media-mind --format '{{.Tag}}'); do
      case "$t" in current | previous) ;; *) docker rmi "media-mind:$t" > /dev/null || true ;; esac
    done
    docker image prune -f --filter label=org.opencontainers.image.title=media-mind > /dev/null || true
    say "Done. The site now runs version $(version_of media-mind:current)."
    if [ -n "$copy" ]; then echo "The backup from just before this update is $copy"; fi
    exit 0
  fi

  say "Version $(version_of "$tag") did not start. Its last messages:"
  docker compose logs --no-color --tail 40 app backup caddy || true
  # Going back is only for the version that ran until now. An older one may not fit the data.
  # .working is made by the first start that works. "Try again" is this script and not "docker compose up", because only this makes it.
  hint=$(caddy_hint)
  again="The messages above say why. When that is solved, run this again:  bash update.sh $file"
  if [ -z "$old" ] || [ ! -d .working ]; then
    stop "the site is NOT open, and there is no version before this one that worked.
${hint:+$hint
}$again"
  fi
  if [ "$old" = "$new" ]; then
    if [ -d .previous ]; then again="$again
Or go back by hand, see the guide (Update to a new version)."; fi
    stop "this version was already installed, so this script does not go back by itself. The site may NOT be open.
${hint:+$hint
}$again"
  fi
  say "Going back to version $(version_of media-mind:previous)"
  docker tag media-mind:previous media-mind:current
  files_back
  if start; then
    stop "the update failed. The site runs the version from before, $(version_of media-mind:current), with all its data.
Look through the site. Only if pages show errors: the new version may have changed the data. Then restore the backup from
just before this update. What was entered after it is lost:
$(restore_line "$copy")"
  fi
  hint=$(caddy_hint)
  if [ -n "$hint" ]; then
    stop "the update failed, and the site is NOT open. The version from before, $(version_of media-mind:current), is back.
$hint
When that is solved, open the site again:  docker compose up -d
Then look through it. Only if pages show errors, restore the backup from just before this update. What was entered after it is lost:
$(restore_line "$copy")"
  fi
  stop "the update failed, and the version from before did not start either. The site is NOT running.
Restore the backup from just before this update:
$(restore_line "$copy")
If that does not help, look at: docker compose logs app"
}

main "$@"; exit
