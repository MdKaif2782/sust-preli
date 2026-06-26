#!/bin/sh
# Gated migration so a DB outage never blocks boot (§17.4).
# - If persistence is enabled, try to apply migrations; on any failure
#   (DB unreachable, etc.) we LOG and CONTINUE — the API still serves, with
#   persistence degraded to a no-op.
# - If persistence is disabled, skip the DB entirely.
set -e

if [ "$PERSISTENCE_ENABLED" = "true" ]; then
  echo "INFO: PERSISTENCE_ENABLED=true — applying migrations (best-effort)."
  npx prisma migrate deploy \
    || echo "WARN: prisma migrate deploy failed; continuing WITHOUT persistence."
else
  echo "INFO: PERSISTENCE_ENABLED!=true — running with NO database."
fi

exec node dist/main.js
