#!/usr/bin/env bash
set -euo pipefail
# Public deployment must not launch ClamAV or relax file security.
: "${REDOCX_SCANNER_URL:?private scanner URL required}"
: "${REDOCX_SCANNER_TOKEN:?private scanner token required}"
export REDOCX_SCANNER_BACKEND=remote
if [[ "${UPLOAD_MALWARE_SCAN_MODE:-required}" != required ]]; then
  echo 'Refusing insecure production upload malware scan mode' >&2; exit 1
fi
export UPLOAD_MALWARE_SCAN_MODE=required
export REDOCX_BATCH_CONCURRENCY_MAX=1
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 NUMEXPR_NUM_THREADS=1
export MALLOC_ARENA_MAX=2
# One process/replica until durable distributed admission is integrated.
exec uvicorn api.api_v1:app --host 0.0.0.0 --port "${PORT:-8080}" --workers 1
