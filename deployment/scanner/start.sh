#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${REDOCX_SCANNER_TOKEN:?scanner secret required}"
export CLAMAV_DB_DIR=/var/lib/clamav
export REDOCX_CLAMD_SOCKET=/run/redocx-clamav/clamd.sock
mkdir -p "$CLAMAV_DB_DIR" /run/redocx-clamav
chown clamav:clamav "$CLAMAV_DB_DIR" /run/redocx-clamav
chmod 750 "$CLAMAV_DB_DIR" /run/redocx-clamav
for name in main daily bytecode; do
  if [[ ! -s "$CLAMAV_DB_DIR/$name.cvd" && ! -s "$CLAMAV_DB_DIR/$name.cld" ]]; then
    for ext in cvd cld; do
      if [[ -s /opt/redocx-scanner/seed/$name.$ext ]]; then
        tmp=$(mktemp "$CLAMAV_DB_DIR/.seed.XXXXXXXX")
        install -o clamav -g clamav -m 0640 "/opt/redocx-scanner/seed/$name.$ext" "$tmp"
        mv -f -- "$tmp" "$CLAMAV_DB_DIR/$name.$ext"
        break
      fi
    done
  fi
done
# Do not accept arbitrary configuration text from environment variables.
cat >/run/redocx-clamav/clamd.conf <<'CONF'
DatabaseDirectory /var/lib/clamav
LocalSocket /run/redocx-clamav/clamd.sock
LocalSocketMode 660
FixStaleSocket yes
User clamav
Foreground yes
LogTime yes
LogClean no
MaxThreads 2
MaxQueue 8
ConcurrentDatabaseReload no
MaxScanSize 1G
MaxFileSize 500M
StreamMaxLength 500M
AlertExceedsMax yes
AlertEncrypted yes
MaxRecursion 8
MaxFiles 500
Bytecode yes
ReadTimeout 300
CommandReadTimeout 10
MaxScanTime 240000
CONF
cat >/run/redocx-clamav/freshclam.conf <<'CONF'
DatabaseDirectory /var/lib/clamav
DatabaseOwner clamav
DatabaseMirror database.clamav.net
TestDatabases no
NotifyClamd /run/redocx-clamav/clamd.conf
Checks 12
LogTime yes
CONF
chmod 644 /run/redocx-clamav/*.conf
exec python3 /opt/redocx-scanner/scanner_gateway.py
