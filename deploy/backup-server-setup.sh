#!/usr/bin/env bash
# Server side of the off-server backup. Runs as root ON THE SERVER; started by
# setup-backup-pull.sh, safe to run again. Argument: the Mac's public key.
set -euo pipefail

PUBKEY="$1"
USER_NAME="pelsmasher-backup"
HOME_DIR="/home/$USER_NAME"
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if ! id "$USER_NAME" >/dev/null 2>&1; then
  useradd --system --user-group --create-home --home-dir "$HOME_DIR" --shell /bin/sh "$USER_NAME"
fi

install -m 755 "$SRC/pelsmasher-backup.sh" /usr/local/bin/pelsmasher-backup.sh
install -m 755 "$SRC/pelsmasher-backup-serve.sh" /usr/local/bin/pelsmasher-backup-serve.sh
install -m 644 "$SRC/pelsmasher-backup.service" "$SRC/pelsmasher-backup.timer" /etc/systemd/system/

# Owned by root so the account cannot widen its own access.
install -d -m 755 -o root -g root "$HOME_DIR" "$HOME_DIR/.ssh"
printf 'restrict,command="/usr/local/bin/pelsmasher-backup-serve.sh" %s\n' "$PUBKEY" > "$HOME_DIR/.ssh/authorized_keys"
chmod 644 "$HOME_DIR/.ssh/authorized_keys"

# Tighten the dumps made before this change.
install -d -m 750 -o root -g "$USER_NAME" /var/backups/pelsmasher
find /var/backups/pelsmasher -name 'pelsmasher-*.sql.gz' -exec chgrp "$USER_NAME" {} + -exec chmod 640 {} +

systemctl daemon-reload
systemctl enable --now pelsmasher-backup.timer
systemctl start pelsmasher-backup.service
ls -l /var/backups/pelsmasher | tail -n 3
