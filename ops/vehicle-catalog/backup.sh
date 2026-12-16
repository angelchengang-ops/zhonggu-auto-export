#!/bin/sh
set -eu
if [ "$(id -u)" = 0 ]; then
  chown postgres:postgres /backups
  chmod 700 /backups
  exec gosu postgres sh "$0" "$@"
fi
umask 077
dump() {
  tmp=$(mktemp /backups/.vehicles-XXXXXX)
  if pg_dump -Fc -d vehicle_catalog -f "$tmp" && pg_restore -l "$tmp" >/dev/null; then
    mv "$tmp" "$1"
    find /backups -name 'vehicles-????-??-??.dump' -type f -mtime +14 -delete
  else
    rm -f "$tmp"
    return 1
  fi
}
if [ "${1:-}" = once ]; then dump /backups/verify.dump; exit; fi
while :; do
  dest=/backups/vehicles-$(date +%F).dump
  if [ "$(date +%H%M)" -ge 2300 ] && [ ! -f "$dest" ]; then
    dump "$dest" || echo 'Vehicle dump failed' >&2
  fi
  sleep 120
done
