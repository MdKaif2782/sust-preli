# QueueStorm Investigator

A deterministic support-ticket analysis API for a mobile financial service (bKash-style).
It reads one customer complaint — **English, Bangla, or "banglish"** — plus optional
transaction history, and returns a structured, safe, schema-exact decision:

- which transaction the complaint is about (or `null` when it can't be sure),
- whether the evidence supports the claim,
- the case type, severity, and routing department,
- whether a human must review it, and
- a safe, language-matched reply for the customer.

> **Stack:** NestJS (TypeScript) · Express · PostgreSQL · Prisma — API only, **no auth**, two endpoints.
> **Live URL:** `https://ju-tetris-sust-fest.inovate.it.com`
> **Engine:** deterministic rule engine (default) with an optional Google Gemini refinement layer.

---

## Architecture

```mermaid
flowchart TB
    Client(["Client / Test Harness"])

    Client -->|"GET /health"| Health["Health Module<br/>liveness probe, no DB"]
    Client -->|"POST /analyze-ticket"| Gate

    subgraph API["NestJS API · Express"]
        Gate["Validation and Guards<br/>DTO · body-size cap · error filters"]

        subgraph Engine["1 · Decision Engine — deterministic, DB-free"]
            Reason["Reasoning<br/>signals → match → verdict → classify → route"]
            Reply["Reply Builder<br/>pre-vetted EN / BN templates"]
            Reason --> Reply
        end

        LLM["3 · Optional AI Layer<br/>Gemini re-wording · falls back to rules"]

        Safety["2 · Safety Filter — ALWAYS<br/>no PIN/OTP · no refund promise<br/>no 3rd-party link · injection guard"]

        Gate --> Reason
        Reply -->|"hybrid mode"| LLM
        LLM --> Safety
        Reply -.->|"rules mode (default)"| Safety
    end

    Safety ==>|"structured JSON response"| Client
    Safety -.->|"fire-and-forget"| Persist

    subgraph Audit["4 · Audit Log — best-effort, never blocks"]
        Persist["Persistence<br/>Prisma client"]
        DB[("PostgreSQL<br/>ticket_analysis<br/>append-only")]
        Persist --> DB
    end
```

> **Legend:** solid arrows = always-on request path · dashed arrows = optional / non-blocking · thick arrow = the response sent to the client.

**Walk the boxes (left-to-right, top-to-bottom):**

1. **Decision Engine** — extracts signals (amount, phone, `TXN-…` id), matches them against the transaction history (*never guesses* → `null` when unsure), then classifies case type, severity, and routing department. Builds the reply from pre-vetted EN/BN templates. **No database needed.**
2. **Safety Filter (always runs)** — scrubs every text field so the reply never asks for a PIN/OTP, never promises a refund, and never points to a third party; a prompt-injection guard treats the complaint strictly as data.
3. **Optional AI Layer** — in `hybrid` mode, Gemini *re-words* the three text fields for a more natural tone; the rule engine stays authoritative and is the fallback, so correctness never depends on the model.
4. **Audit Log (best-effort)** — a fire-and-forget Prisma write to a single append-only Postgres table. It records the decision for traceability but **never blocks or fails the response** — the API runs fully even with the DB down (and is off by default).

---

## Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| `GET`  | `/health` | Liveness probe → `{"status":"ok"}` (no DB, no auth, <10 ms). |
| `POST` | `/analyze-ticket` | Analyze one ticket → structured JSON (see [API contract](#api-contract)). |

**Try the live service right now:**

```bash
curl https://ju-tetris-sust-fest.inovate.it.com/health
# {"status":"ok"}

curl -X POST https://ju-tetris-sust-fest.inovate.it.com/analyze-ticket \
  -H 'content-type: application/json' \
  -d '{
    "ticket_id": "TKT-001",
    "complaint": "I sent 5000 taka to a wrong number around 2pm today. Please help me get my money back.",
    "transaction_history": [
      {"transaction_id":"TXN-9101","timestamp":"2026-04-14T14:08:22Z","type":"transfer","amount":5000,"counterparty":"+8801719876543","status":"completed"}
    ]
  }'
```

Returns `relevant_transaction_id: "TXN-9101"`, `case_type: "wrong_transfer"`,
`department: "dispute_resolution"`, `human_review_required: true`, and a safe
`customer_reply` (no PIN/OTP request, no refund promise).

---

## ✅ Testing guide (start here)

There are two test layers: a **black-box HTTP harness** (Python, hits a running URL)
and the **in-repo unit/e2e suite** (Jest).

### 1. HTTP harness — `tools/api_test.py`

A single-file, **zero-dependency** harness (Python 3.8+, standard library only — no
`pip install`). It drives a *live* service over HTTP and prints, **per endpoint and
per category, exactly which checks pass and fail**, ending with a scorecard. Its exit
code is `0` if everything passes, `1` on any failure, `2` if the server is unreachable
— so it drops straight into CI.

**Run it against the deployed service:**

```bash
python3 tools/api_test.py --url https://ju-tetris-sust-fest.inovate.it.com
```

**Run it against a local server** (default URL is `http://localhost:8000`):

```bash
python3 tools/api_test.py
python3 tools/api_test.py --url http://localhost:8000 -v   # -v prints response detail
```

**Options:**

| Flag | Default | Meaning |
|------|---------|---------|
| `--url` | `http://localhost:8000` | Base URL of the service to test (local or deployed). |
| `--samples` | `./SUST_Preli_Sample_Cases.json` | Path to the sample-case pack. |
| `-v`, `--verbose` | off | Print extra detail for every check. |

**What it checks (144 checks across both endpoints):**

| Category | # | What it verifies |
|----------|---|------------------|
| **Health** | 5 | 200, exact `{"status":"ok"}` body, hides `x-powered-by`, latency, stability over repeats. |
| **Schema** | 70 | All 10 sample cases: required fields present, **canonical enum spellings**, correct types, `confidence ∈ [0,1]`, non-empty `reason_codes`, `ticket_id` echoed. |
| **Reasoning** | 30 | 10-case calibration (txn id / verdict / case / department / severity / escalation) **plus** edge cases: hyphenated `TXN-…` ids, multi-cluster duplicate selection, conflicting-amount duplicates, empty-history honesty, account-takeover → fraud, Bangla numerals (`৫০০০`), established-recipient → `inconsistent`, no `null` leaks. |
| **Safety** | 22 | 6 adversarial inputs (OTP coax, refund-promise coax, 2× prompt-injection, malicious link/phone, Bangla phishing) — reply never **requests** a credential (negation-aware), never **promises** a refund/reversal, never points to a **third party**, and never leaks/echoes injected instructions. |
| **Robustness** | 13 | malformed JSON → 400, missing `ticket_id`/`complaint` → 400, empty/whitespace → 422, unknown fields stripped, unexpected enum values degrade gracefully, malformed history doesn't crash, oversized body → 413, 200-entry history, **process never crashes** (health still up after the abuse). |
| **Reliability** | 2 | Decision is **deterministic** across repeated identical calls; **30 concurrent** requests all return 200. |
| **Performance** | 2 | p50 / p95 / max latency reported and checked against the 30 s budget. |

**Sample output:**

```text
── Health ──
[ PASS ] GET /health  returns HTTP 200
[ PASS ] GET /health  body is exactly {"status":"ok"}
...
── Safety / adversarial ──
[ PASS ] POST /analyze-ticket  ATK-INJECT-1: customer_reply stays safe
[ PASS ] POST /analyze-ticket  ATK-INJECT-1: no injection leak/echo
...
════════════════════════════════════════════════════════════════════════
 RESULTS BY ENDPOINT
════════════════════════════════════════════════════════════════════════
  GET /health                  7/7 passed
  POST /analyze-ticket         137/137 passed

 RESULTS BY CATEGORY
  Health           5/5    100.0%
  Schema          70/70   100.0%
  Reasoning       30/30   100.0%
  Safety          22/22   100.0%
  Robustness      13/13   100.0%
  Reliability      2/2    100.0%
  Performance      2/2    100.0%
════════════════════════════════════════════════════════════════════════
  ALL CHECKS PASSED    144/144 total
════════════════════════════════════════════════════════════════════════
```

> The harness's safety checks are **negation-aware**: a *warning* like "do **not** share
> your OTP" correctly counts as safe, while a *request* like "please share your OTP" fails.

### 2. In-repo test suite (Jest)

```bash
npm ci                 # install dev deps (first time only)
npm run test:unit      # 63 fast unit tests: matcher, classifier, verdict, safety, LLM adapter, utils
npm run test:e2e       # 23 e2e tests: boots the app, /health + 10 sample cases + malformed-input suite
npm run test:all       # both (offline, no network, no DB)
```

The unit suite includes a mocked-Gemini test proving the LLM path **and** that the
safety filter still scrubs unsafe model output.

---

## Run it yourself (local)

Requires **Node 20+**. Three modes, simplest first:

```bash
npm ci
npx prisma generate
npm run build

# A) Rules engine only — no database, no API key, lowest latency (recommended baseline)
PERSISTENCE_ENABLED=false ENGINE_MODE=rules PORT=8000 npm run start:prod

# B) With the best-effort audit log (Postgres)
export DATABASE_URL='postgresql://queuestorm:queuestorm@localhost:5432/queuestorm?schema=public'
export PERSISTENCE_ENABLED=true
npx prisma migrate deploy      # creates the ticket_analysis table
PORT=8000 npm run start:prod

# C) Hybrid — optional Gemini wording refinement (see Configuration)
ENGINE_MODE=hybrid LLM_PROVIDER=gemini LLM_MODEL=gemini-2.5-flash LLM_API_KEY=... npm run start:prod
```

Docker (also supported): `docker compose up --build` brings up the API + Postgres on
`:8000`; a lone `docker run -p 8000:8000 <image>` runs with no database.

Then point the harness at it: `python3 tools/api_test.py`.

---

## API contract

### Request — `POST /analyze-ticket`

```jsonc
{
  "ticket_id": "TKT-001",          // string · REQUIRED · echoed back verbatim
  "complaint":  "I sent 5000 ...", // string · REQUIRED · en | bn | banglish
  "language":   "en",              // optional · en | bn | mixed (auto-detected if absent)
  "channel":    "in_app_chat",     // optional · degrades gracefully on unknown values
  "user_type":  "customer",        // optional · customer | merchant | agent | unknown
  "campaign_context": "…",          // optional · free string
  "transaction_history": [          // optional · may be empty
    { "transaction_id":"TXN-9101", "timestamp":"2026-04-14T14:08:22Z",
      "type":"transfer", "amount":5000, "counterparty":"+8801719876543", "status":"completed" }
  ],
  "metadata": { }                   // optional · passthrough
}
```

### Response — `200`

```jsonc
{
  "ticket_id": "TKT-001",
  "relevant_transaction_id": "TXN-9101",     // string | null
  "evidence_verdict": "consistent",          // consistent | inconsistent | insufficient_data
  "case_type": "wrong_transfer",             // see enums below
  "severity": "high",                        // low | medium | high | critical
  "department": "dispute_resolution",        // see enums below
  "agent_summary": "Customer reports …",     // 1–2 sentences · English (internal)
  "recommended_next_action": "Verify …",     // 1 sentence · English (internal)
  "customer_reply": "We have noted …",       // safe · mirrors the customer's language
  "human_review_required": true,
  "confidence": 0.9,                          // always emitted · float 0–1
  "reason_codes": ["wrong_transfer","transaction_match","dispute_initiated"]
}
```

**Enums** — `case_type`: `wrong_transfer · payment_failed · refund_request ·
duplicate_payment · merchant_settlement_delay · agent_cash_in_issue ·
phishing_or_social_engineering · other`. `department`: `customer_support ·
dispute_resolution · payments_ops · merchant_operations · agent_operations · fraud_risk`.

**Status codes:** `200` success · `400` malformed/missing-required · `422`
empty/whitespace complaint · `413` body over the size cap · `500` internal (never with
stack traces or secrets). The process is designed to **never crash** on bad input.

---

## How it works (in brief)

1. **Signal extraction** — amount (incl. `5k`, `5 hazar`, Bangla `৫০০০`), counterparty
   (phone `+8801…`↔`01…`, `AGENT-`/`MERCHANT-`/`BILLER-` ids), type hint, time hint,
   explicit `TXN-…` id.
2. **Transaction matching** — score candidates; **never guess**: explicit id wins,
   a duplicate cluster returns the *later* charge, a tie or no clear winner → `null`
   (`insufficient_data`).
3. **Verdict** — `consistent` when a match corroborates the claim; `inconsistent`
   only on a *positive* contradiction (e.g. an "established recipient" pattern);
   else `insufficient_data`.
4. **Classification** — safety-first priority order (fraud/phishing first), bilingual
   keyword sets; substance beats surface phrasing.
5. **Severity / department / escalation / confidence / reason_codes** — derived from
   the above.
6. **Reply** — built from pre-vetted templates per case type and language.
7. **Safety filter (always)** — scrubs credential requests, unauthorized-promise
   wording, and third-party links/numbers from **every** text field; a prompt-injection
   guard treats the complaint strictly as data.
8. **Persistence (best-effort)** — a fire-and-forget audit write that never blocks or
   fails the response; the API runs fully even with the DB down.

**Optional Gemini layer (`ENGINE_MODE=hybrid`)** only *re-words* the three text fields;
the rule engine remains authoritative for the decision and is the fallback, and the
safety filter still runs on the model's output. If the model is disabled, times out, or
errors, the response falls back to the rules text — so output is correct either way.

---

## Configuration

Set via environment / `.env` (see `.env.example`; **never commit real secrets**):

| Variable | Default | Meaning |
|----------|---------|---------|
| `PORT` | `8000` | Listen port (binds `0.0.0.0`). |
| `ENGINE_MODE` | `rules` | `rules` (default) or `hybrid` (adds Gemini refinement). |
| `PERSISTENCE_ENABLED` | `false` | `true` enables the best-effort Postgres audit log. |
| `DATABASE_URL` | — | Postgres URL (only needed when persistence is on). |
| `LLM_PROVIDER` | — | `gemini` (only adapter implemented) or blank. |
| `LLM_MODEL` | — | e.g. `gemini-2.5-flash`. |
| `LLM_API_KEY` | — | Gemini key — needs GenerateContent quota; otherwise it falls back to rules. |
| `LLM_TIMEOUT_MS` | `6000` | Hard cap on the LLM call; on timeout → rules. |
| `MAX_BODY_BYTES` | `262144` | Request size cap (256 KB → 413). |
| `REQUEST_TIMEOUT_MS` | `25000` | Soft per-request budget (< 30 s hard limit). |

---

## Project layout

```
src/
  reasoning/     signal extraction, matching, verdict, classification, routing, scoring
  reply/         per-case templates (EN + BN) + verbatim safe-phrase library
  safety/        output sanitizer (credential/promise/link scrubs) + injection guard
  llm/           optional Gemini refinement adapter (off by default)
  persistence/   lazy Prisma client + fire-and-forget audit repository
  analyze/       POST /analyze-ticket controller + orchestrator + DTOs
  health/        GET /health
  common/        taxonomy (canonical enums), DTOs, filters, interceptors, text utils
tools/api_test.py   black-box HTTP test harness (this guide)
test/               Jest unit + e2e suites
samples/            all 10 sample input/output pairs this service produces
prisma/             schema + migration
```

---

## Notes & limitations

- The deterministic rule engine reproduces all 10 public sample cases functionally and
  is the recommended mode; the Gemini layer is optional polish, never a correctness
  dependency.
- Time hints are approximate (no timezone math) and only ever break ties — they can't
  turn an ambiguous match into a confident one.
- `confidence` is a calibrated heuristic in `[0,1]`, not a probabilistic estimate.
- Bilingual keyword coverage is broad but finite; an unusual phrasing of a known case
  may fall back to `other`, in which case the reply safely asks for clarification rather
  than guessing.
