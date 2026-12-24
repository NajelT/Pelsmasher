#!/usr/bin/env bash
# Forced command for the Mac's backup key: the only things that key can do are
# list the dumps and download one. Installed to /usr/local/bin on the server.
set -euo pipefail

BACKUP_DIR="${PELSMASHER_BACKUP_DIR:-/var/backups/pelsmasher}"
NAME_PATTERN='^pelsmasher-[0-9]{8}-[0-9]{6}\.sql\.gz$'
read -r action name extra <<< "${SSH_ORIGINAL_COMMAND:-}" || true

case "${action:-}" in
  list)
    ls -1 "$BACKUP_DIR" | grep -E "$NAME_PATTERN" || true
    ;;
  get)
    if [[ -n "${extra:-}" || ! "${name:-}" =~ $NAME_PATTERN ]]; then
      echo "bad file name" >&2
      exit 1
    fi
    cat -- "$BACKUP_DIR/$name"
    ;;
  *)
    echo "only 'list' and 'get <dump>' are allowed" >&2
    exit 1
    ;;
esac
