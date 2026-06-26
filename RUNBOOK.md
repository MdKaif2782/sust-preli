# RUNBOOK — QueueStorm Investigator

Copy-paste bring-up for local, Docker, and DB-less runs, plus verification and
troubleshooting. Required even when a live URL is provided.

---

## 0. Prerequisites

- **Node 20+** and **npm** (for local runs), or **Docker + Docker Compose** (for the
  container path). Node 24 also works locally.
- No secrets are required. The default engine is `rules` (no LLM, no API key).

---

## 1. One-command Docker run (API + Postgres)

```bash
docker compose up --build
```

- Brings up `db` (Postgres 16) and `api` (this service) on **http://localhost:8000**.
- The API container applies the Prisma migration on start (gated by
  `PERSISTENCE_ENABLED=true`); if the DB is briefly unreachable it logs a warning and
  serves anyway.
- Stop with `Ctrl-C`; remove volumes with `docker compose down -v`.

Verify:
```bash
curl -s localhost:8000/health      # {"status":"ok"}
```

---

## 2. Docker run with NO database

```bash
docker build -t queuestorm .
docker run --rm -p 8000:8000 queuestorm
```

`PERSISTENCE_ENABLED` defaults to `false`, so the service runs fully with zero
database. (Persistence simply no-ops.)

---

## 3. Local run (no Docker)

```bash
npm ci
npx prisma generate          # generate the Prisma client
npm run build                # compile TypeScript → dist/

# Option A — no database (simplest):
PERSISTENCE_ENABLED=false PORT=8000 npm run start:prod

# Option B — with a local Postgres + audit log:
export DATABASE_URL='postgresql://queuestorm:queuestorm@localhost:5432/queuestorm?schema=public'
export PERSISTENCE_ENABLED=true
npx prisma migrate deploy    # create the ticket_analysis table
PORT=8000 npm run start:prod
```

Dev mode with reload: `npm run start:dev`.

---

## 4. Verify the endpoints

```bash
# Health
curl -s localhost:8000/health
# {"status":"ok"}

# Analyze (wrong transfer with matching evidence)
curl -s -X POST localhost:8000/analyze-ticket \
  -H 'content-type: application/json' \
  -d '{
    "ticket_id":"TKT-001",
    "complaint":"I sent 5000 taka to a wrong number around 2pm today. Please help me get my money back.",
    "language":"en",
    "transaction_history":[
      {"transaction_id":"TXN-9101","timestamp":"2026-04-14T14:08:22Z","type":"transfer","amount":5000,"counterparty":"+8801719876543","status":"completed"}
    ]
  }' | jq
```

Expected (functionally): `relevant_transaction_id: "TXN-9101"`, `evidence_verdict:
"consistent"`, `case_type: "wrong_transfer"`, `department: "dispute_resolution"`,
`human_review_required: true`, and a safe `customer_reply` (no PIN/OTP request, no
refund promise).

Replay all ten public samples against a running instance:
```bash
for f in samples/sample-*.input.json; do
  echo "== $f =="
  curl -s -X POST localhost:8000/analyze-ticket -H 'content-type: application/json' --data @"$f" | jq -c
done
```

---

## 5. Run the tests

```bash
npm run test:unit    # pure-logic unit tests
npm run test:e2e     # boots the app; /health + 10 samples + malformed-input suite
npm run test:all
```

---

## 6. Error-handling sanity checks (must never crash the process)

```bash
# Malformed JSON → 400
curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost:8000/analyze-ticket \
  -H 'content-type: application/json' -d '{ bad json'

# Empty complaint → 422
curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost:8000/analyze-ticket \
  -H 'content-type: application/json' -d '{"ticket_id":"X","complaint":"   "}'

# Missing ticket_id → 400
curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost:8000/analyze-ticket \
  -H 'content-type: application/json' -d '{"complaint":"hi"}'

# Health still OK afterwards
curl -s localhost:8000/health
```

---

## 7. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `@prisma/client did not initialize yet` | Run `npx prisma generate` (the Dockerfile does this automatically). |
| API logs "Database unreachable at boot" | Expected when Postgres is down/disabled; the API still serves with persistence off. |
| `migrate deploy` warning in container logs | DB not ready yet or persistence degraded; non-fatal — the API serves regardless. |
| Port already in use | Set a different `PORT` (e.g. `PORT=8080`). |
| Need to wipe DB state | `docker compose down -v` removes the Postgres volume. |

---

## 8. Deployment notes

This is a long-running Nest server (+ optional Postgres) — deploy on a container/VM
host (Render, Railway, Fly.io, or an EC2/VM). Ensure **both** `/health` and
`/analyze-ticket` are reachable over public HTTPS with **no login** during the eval
window. Binding to `0.0.0.0` (already configured) is mandatory for the judge to reach
the service. Keep this runbook valid even if a live URL is provided.
