#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${REDOCX_SCANNER_URL:?private scanner URL required}"
: "${REDOCX_SCANNER_TOKEN:?private scanner token required}"
: "${REDOCX_JOB_KEY_B64:?job key required}"
: "${REDOCX_QUEUE_FEATURES:?choose canary features}"
export REDOCX_SCANNER_BACKEND=remote UPLOAD_MALWARE_SCAN_MODE=required REDOCX_BATCH_CONCURRENCY_MAX=1
export REDOCX_REQUIRE_DISTRIBUTED_LIMITS=1 PYTHONUNBUFFERED=1
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 NUMEXPR_NUM_THREADS=1 MALLOC_ARENA_MAX=2
export DB_POOL_MIN_SIZE=0 DB_POOL_MAX_SIZE="${DB_POOL_MAX_SIZE:-4}" DB_POOL_TIMEOUT_SECONDS="${DB_POOL_TIMEOUT_SECONDS:-5}"
case "${1:-worker}" in
  worker) exec python -m backend.job_worker ;;
  cleanup) exec python -m backend.job_cleanup ;;
  maintenance) exec python -m backend.job_maintenance ;;
  ingress) exec uvicorn backend.job_ingress:app --host 0.0.0.0 --port "${PORT:-8080}" --workers 1 --no-access-log ;;
  *) echo "use worker, maintenance, cleanup or ingress" >&2; exit 2 ;;
esac
