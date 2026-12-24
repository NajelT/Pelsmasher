#!/usr/bin/env bash
# Proves a dump can be restored: loads it into a throwaway Postgres container
# and prints the row count of every table. Needs Docker; touches nothing else.
#   ./deploy/restore-check.sh [DUMP.sql.gz]     (default: newest in ~/PelsmasherBackups)
set -euo pipefail

DUMP="${1:-$(ls -1 "$HOME"/PelsmasherBackups/pelsmasher-*.sql.gz 2>/dev/null | sort | tail -n 1)}"
if [[ -z "$DUMP" || ! -f "$DUMP" ]]; then
  echo "No dump found. Usage: ./deploy/restore-check.sh DUMP.sql.gz"
  exit 1
fi

# Same major version as the server that made the dump.
MAJOR="$(gzip -dc "$DUMP" | sed -n 's/^-- Dumped from database version \([0-9]*\).*/\1/p')"
IMAGE="postgres:${MAJOR:-16}-alpine"
NAME="pelsmasher-restore-check-$$"

trap 'docker rm -f -v "$NAME" >/dev/null 2>&1 || true' EXIT
docker run -d --name "$NAME" --network none -e POSTGRES_HOST_AUTH_METHOD=trust "$IMAGE" >/dev/null

# TCP check: the temporary init server only listens on the socket.
for _ in $(seq 60); do
  docker exec "$NAME" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break
  sleep 1
done

# A database dump does not carry roles, only the GRANT/OWNER lines naming them.
ROLES="$(gzip -dc "$DUMP" | sed -nE 's/^(GRANT|REVOKE|ALTER) .* (TO|FROM) ([a-z_][a-z0-9_]*);$/\3/p' | sort -u)"
for role in $(printf '%s\n' pelsmasher $ROLES | sort -u); do
  [[ "$role" == postgres ]] || docker exec "$NAME" createuser -U postgres "$role"
done
docker exec "$NAME" createdb -U postgres -O pelsmasher pelsmasher
gzip -dc "$DUMP" | docker exec -i "$NAME" psql -U postgres -d pelsmasher -q -v ON_ERROR_STOP=1 --single-transaction >/dev/null

echo "Restored $(basename "$DUMP") into $IMAGE. Rows per table:"
docker exec -i "$NAME" psql -U postgres -d pelsmasher -At -F ': ' <<'SQL'
SELECT table_name,
       (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1]
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;
SQL
