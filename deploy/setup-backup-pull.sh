#!/usr/bin/env bash
# One-time (idempotent) setup of the off-server backup, run on the Mac:
#   ./deploy/setup-backup-pull.sh SERVER_IP
# Asks for root access to the server once; daily pulls afterwards use a
# separate key that can only read dumps.
set -euo pipefail

SERVER_HOST="${1:-}"
if [[ -z "$SERVER_HOST" || ! "$SERVER_HOST" =~ ^[A-Za-z0-9.-]+$ ]]; then
  echo "Usage: ./deploy/setup-backup-pull.sh SERVER_IP"
  exit 1
fi

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
KEY="$HOME/.ssh/pelsmasher_backup"
# Not under ~/Documents: macOS blocks launchd jobs from reading it.
APP_DIR="$HOME/Library/Application Support/pelsmasher-backup"
AGENT="$HOME/Library/LaunchAgents/fit.pelsmasher.backup-pull.plist"
LOG="$HOME/Library/Logs/pelsmasher-backup.log"

# No passphrase: the job runs unattended. The server limits what the key can do.
[[ -f "$KEY" ]] || ssh-keygen -t ed25519 -f "$KEY" -N "" -C "pelsmasher-backup-pull"

echo "1/3 Server side (root access to $SERVER_HOST is needed)..."
COPYFILE_DISABLE=1 tar --no-xattrs -C "$SRC" -cf - backup-server-setup.sh pelsmasher-backup.sh \
    pelsmasher-backup-serve.sh pelsmasher-backup.service pelsmasher-backup.timer |
  ssh "root@$SERVER_HOST" "set -e; d=\$(mktemp -d); trap 'rm -rf \"\${d:?}\"' EXIT; tar -C \"\$d\" -xf -; bash \"\$d/backup-server-setup.sh\" '$(cat "$KEY.pub")'"

echo "2/3 Daily job on this Mac..."
mkdir -p "$APP_DIR" "$(dirname "$AGENT")" "$(dirname "$LOG")"
install -m 755 "$SRC/pelsmasher-backup-pull.sh" "$APP_DIR/pull.sh"
printf 'SERVER_HOST=%s\n' "$SERVER_HOST" > "$APP_DIR/config"
cat > "$AGENT" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>fit.pelsmasher.backup-pull</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$APP_DIR/pull.sh</string></array>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>12</integer><key>Minute</key><integer>0</integer></dict>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PLIST

echo "3/3 First download..."
/bin/bash "$APP_DIR/pull.sh"
launchctl bootout "gui/$(id -u)/fit.pelsmasher.backup-pull" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$AGENT"

echo
echo "Done. Copies: $HOME/PelsmasherBackups   Log: $LOG"
