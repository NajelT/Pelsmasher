#!/usr/bin/env bash
# Runs on the Mac (launchd): downloads server dumps that are not here yet and
# warns if the newest local copy is getting old. Must work with macOS bash 3.2.
set -euo pipefail

CONFIG="${PELSMASHER_PULL_CONFIG:-$HOME/Library/Application Support/pelsmasher-backup/config}"
if [[ -f "$CONFIG" ]]; then . "$CONFIG"; fi

DEST="${DEST:-$HOME/PelsmasherBackups}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/pelsmasher_backup}"
KEEP_COUNT="${KEEP_COUNT:-90}"
MAX_AGE_HOURS="${MAX_AGE_HOURS:-48}"
NAME_PATTERN='^pelsmasher-[0-9]{8}-[0-9]{6}\.sql\.gz$'

umask 077
mkdir -p "$DEST"

log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*"; }

notify() {
  log "WARNING: $1"
  if [[ -z "${NO_NOTIFY:-}" ]]; then
    osascript -e "display notification \"$1\" with title \"Pelsmasher: бэкап\"" >/dev/null 2>&1 || true
  fi
}

remote() {
  if [[ -n "${REMOTE_COMMAND:-}" ]]; then
    SSH_ORIGINAL_COMMAND="$*" "$REMOTE_COMMAND"   # used by local tests
  else
    ssh -n -i "$SSH_KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20 \
      "pelsmasher-backup@$SERVER_HOST" "$*"
  fi
}

# A complete pg_dump ends with this marker; anything else is truncated.
is_complete() {
  gzip -t "$1" 2>/dev/null && gzip -dc "$1" | tail -n 20 | grep 'PostgreSQL database dump complete' >/dev/null
}

local_dumps() { ls -1 "$DEST" | grep -E "$NAME_PATTERN" | sort || true; }

failed=0
if list="$(remote list)"; then
  for name in $(echo "$list" | grep -E "$NAME_PATTERN" || true); do
    [[ -f "$DEST/$name" ]] && continue
    if remote get "$name" > "$DEST/$name.part" && is_complete "$DEST/$name.part"; then
      mv "$DEST/$name.part" "$DEST/$name"
      log "downloaded $name"
    else
      rm -f "${DEST:?}/${name:?}.part"
      log "could not download a complete copy of $name"
      failed=1
    fi
  done
else
  log "cannot reach the server"
  failed=1
fi

# Retention by count, not age: if the server dies, nothing here expires.
total="$(local_dumps | grep -c . || true)"
if (( total > KEEP_COUNT )); then
  local_dumps | head -n "$(( total - KEEP_COUNT ))" | while read -r old; do
    rm -f "${DEST:?}/${old:?}"
  done
fi

newest="$(local_dumps | tail -n 1)"
if [[ -z "$newest" ]]; then
  notify "На Mac нет ни одной копии базы"
  exit 1
fi
stamp="${newest#pelsmasher-}"
stamp="${stamp%.sql.gz}"
# The server names dumps in UTC.
age_hours=$(( ($(date +%s) - $(date -j -u -f '%Y%m%d-%H%M%S' "$stamp" +%s)) / 3600 ))
if (( age_hours > MAX_AGE_HOURS )); then
  notify "Свежей копии базы нет уже $(( age_hours / 24 )) дн."
  exit 1
fi
log "newest copy: $newest (${age_hours}h old)"
exit "$failed"
