#!/bin/sh
set -eu

PUID="${PUID:-1000}"
PGID="${PGID:-1000}"
DONNEES="${GENEALOGIE_DONNEES:-/app/donnees}"
MODIFS="${GENEALOGIE_MODIFS:-$DONNEES/modifs}"

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DONNEES" "$MODIFS"
  chown -R "$PUID:$PGID" "$DONNEES"
  if [ "$MODIFS" != "$DONNEES/modifs" ] && [ "$MODIFS" != "lecture" ] && [ "$MODIFS" != "aucune" ]; then
    chown -R "$PUID:$PGID" "$MODIFS"
  fi
  exec python3 -I -B -c '
import os, sys
uid, gid = int(sys.argv[1]), int(sys.argv[2])
os.setgroups([])
os.setgid(gid)
os.setuid(uid)
os.execvp(sys.argv[3], sys.argv[3:])
' "$PUID" "$PGID" "$@"
fi

exec "$@"
