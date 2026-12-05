#!/usr/bin/env bash
set -euo pipefail

export CLAMAV_DB_DIR="${CLAMAV_DB_DIR:-/var/lib/clamav}"
export CLAMAV_RUN_DIR="${CLAMAV_RUN_DIR:-/var/run/clamav}"
export CLAMAV_LOG_DIR="${CLAMAV_LOG_DIR:-/var/log/clamav}"

# Optional boot lets the web process start while the scanner is recovering.
export CLAMD_BOOT_MODE="${CLAMD_BOOT_MODE:-optional}"

mkdir -p "$CLAMAV_DB_DIR" "$CLAMAV_RUN_DIR" "$CLAMAV_LOG_DIR"
chown -R clamav:clamav "$CLAMAV_DB_DIR" "$CLAMAV_RUN_DIR" "$CLAMAV_LOG_DIR" || true
chmod 755 "$CLAMAV_RUN_DIR"

FRESHCLAM_CONF="/usr/local/etc/freshclam.conf"
CLAMD_CONF="/usr/local/etc/clamd.conf"
export REDOCX_CLAMD_CONFIG="$CLAMD_CONF"

cat > "$FRESHCLAM_CONF" <<EOF
DatabaseDirectory $CLAMAV_DB_DIR
UpdateLogFile $CLAMAV_LOG_DIR/freshclam.log
LogTime yes
DatabaseMirror database.clamav.net
# FreshClam still verifies signatures. clamd loads the database before serving scans.
TestDatabases no
NotifyClamd $CLAMD_CONF
Checks 12
EOF

cat > "$CLAMD_CONF" <<EOF
DatabaseDirectory $CLAMAV_DB_DIR
LocalSocket $CLAMAV_RUN_DIR/clamd.ctl
LocalSocketMode 666
FixStaleSocket yes
User clamav
Foreground true
LogTime yes
LogFile $CLAMAV_LOG_DIR/clamd.log

# Reduce clamd memory pressure
MaxThreads 1
MaxQueue 4
ConcurrentDatabaseReload no
# Vault permits a single file up to its plan's aggregate 500 MB allowance.
# Other features retain their existing upload limits in the backend.
MaxScanSize ${CLAMAV_MAX_SCAN_SIZE:-1G}
MaxFileSize ${CLAMAV_MAX_FILE_SIZE:-500M}
StreamMaxLength ${CLAMAV_STREAM_MAX_LENGTH:-500M}
AlertExceedsMax yes
MaxRecursion 8
MaxFiles 500
Bytecode yes
EOF

# Copy only missing signature sets. Keep newer databases and the updater cooldown
# on the mounted volume. Rename within that volume so interrupted seeds stay private.
backend_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
seed_dir=/opt/clamav-seed
for db in main daily bytecode; do
  if [[ -s "$CLAMAV_DB_DIR/$db.cvd" || -s "$CLAMAV_DB_DIR/$db.cld" ]]; then
    continue
  fi
  for ext in cvd cld; do
    if [[ -s "$seed_dir/$db.$ext" ]]; then
      seed=$(mktemp "$CLAMAV_DB_DIR/.seed.XXXXXXXX")
      install -p -o clamav -g clamav -m 0644 "$seed_dir/$db.$ext" "$seed"
      mv -f -- "$seed" "$CLAMAV_DB_DIR/$db.$ext"
      break
    fi
  done
done

export UPLOAD_MALWARE_SCANNER="${UPLOAD_MALWARE_SCANNER:-clamdscan}"
export UPLOAD_MALWARE_SCAN_MODE="${UPLOAD_MALWARE_SCAN_MODE:-required}"
export UPLOAD_MALWARE_SCAN_TIMEOUT_SECONDS="${UPLOAD_MALWARE_SCAN_TIMEOUT_SECONDS:-30}"

# FreshClam respects its persisted server cooldown and notifies clamd on updates.
# Restart failed native processes without restarting the web service or redownloading on every retry.
(
  while true; do
    freshclam --daemon --foreground --config-file="$FRESHCLAM_CONF" --datadir="$CLAMAV_DB_DIR" || true
    sleep 300
  done
) &
(
  while true; do
    if python "$backend_dir/upload_security.py" --check-clamd-databases; then
      clamd --config-file="$CLAMD_CONF" || true
    fi
    sleep 30
  done
) &

probe=$(mktemp "$CLAMAV_RUN_DIR/readiness.XXXXXXXX")
trap 'rm -f -- "$probe"' EXIT
printf '%s\n' 'ReDOCX scanner readiness check' > "$probe"
ready=0
for ((attempt=0; attempt<${CLAMD_STARTUP_TIMEOUT_SECONDS:-90}; attempt++)); do
  if [[ -S "$CLAMAV_RUN_DIR/clamd.ctl" ]] &&
     clamdscan --config-file="$CLAMD_CONF" --ping 1 >/dev/null 2>&1 &&
     python "$backend_dir/upload_security.py" --check-clamd-ready >/dev/null 2>&1 &&
     clamdscan --config-file="$CLAMD_CONF" --fdpass --no-summary "$probe" >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
rm -f -- "$probe"
trap - EXIT
if [[ "$ready" == 1 ]]; then
  echo "ClamAV loaded complete signatures and passed a quarantine-style scan."
elif [[ "$CLAMD_BOOT_MODE" == required ]]; then
  echo "ClamAV did not become ready with complete signatures." >&2
  exit 1
else
  echo "ClamAV is recovering. Required scans will report service unavailable until it is ready." >&2
fi

exec uvicorn api.api_v1:app --host 0.0.0.0 --port "${PORT:-8080}"
