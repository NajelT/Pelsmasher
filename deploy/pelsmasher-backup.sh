#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="/var/backups/pelsmasher"
# Group of the read-only user the Mac pulls with (see backup-server-setup.sh).
PULL_GROUP="pelsmasher-backup"
KEEP_DAYS=14
STAMP="$(date +%Y%m%d-%H%M%S)"
TARGET="$BACKUP_DIR/pelsmasher-$STAMP.sql.gz"

# Dumps contain password hashes: never world-readable.
umask 027

mkdir -p "$BACKUP_DIR"
chmod 750 "$BACKUP_DIR"

# Write under a temporary name so a failed or half-written dump is never pulled.
trap 'rm -f "${TARGET:?}.tmp"' EXIT
runuser -u postgres -- pg_dump pelsmasher | gzip > "$TARGET.tmp"

if getent group "$PULL_GROUP" >/dev/null; then
  chgrp "$PULL_GROUP" "$BACKUP_DIR" "$TARGET.tmp"
fi
mv "$TARGET.tmp" "$TARGET"

find "$BACKUP_DIR" -name 'pelsmasher-*.sql.gz' -mtime "+$KEEP_DAYS" -delete
