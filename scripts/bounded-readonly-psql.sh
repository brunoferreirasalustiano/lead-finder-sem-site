#!/usr/bin/env bash
set -Eeuo pipefail

if [[ -z "${DATABASE_URL:-}" || "$#" -eq 0 ]]; then
  echo 'BOUNDED_DATABASE_QUERY=INVALID_CONFIGURATION' >&2
  exit 2
fi

exec env \
  PGCONNECT_TIMEOUT=10 \
  PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=15000' \
  timeout --kill-after=5s 45s psql "$DATABASE_URL" "$@"
