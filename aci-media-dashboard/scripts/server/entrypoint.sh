#!/bin/sh
# Starts what the container was asked for. The short names are the server commands that come with the app:
#   docker compose run --rm tools hash-password
set -e
umask 077 # The store and the backups are for the app user only.
case "$1" in
  backup | restore-backup | admin-reset | hash-password)
    command=$1
    shift
    exec node --disable-warning=ExperimentalWarning "/app/commands/$command.cjs" "$@"
    ;;
esac
# The image is public, so the server never runs with the keys inside it. No new keys, no server.
if [ "$*" = "node server.js" ]; then node /app/commands/new-keys.cjs; fi
exec "$@"
