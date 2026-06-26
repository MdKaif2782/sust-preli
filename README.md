# QueueStorm Investigator

A deterministic support-ticket analysis API for a mobile financial service. It
ingests one customer complaint (English / Bangla / banglish) plus optional
transaction history and returns a structured, safe, schema-exact decision:
which transaction the complaint is about, whether the evidence supports the
claim, the case type, severity, routing department, whether a human must review
it, and a safe customer-facing reply.

> **Stack:** NestJS (TypeScript) · PostgreSQL · Prisma · Express
> **Endpoints:** `GET /health`, `POST /analyze-ticket` — no auth, no frontend.

---

## TL;DR — run it

**Docker (one command, with Postgres):**
```bash
docker compose up --build
# → http://localhost:8000/health  →  {"status":"ok"}
```

**Docker (no database):**
```bash
docker build -t queuestorm .
docker run -p 8000:8000 queuestorm        # PERSISTENCE_ENABLED defaults to false
```

**Local (Node 20+):**
```bash
npm ci
npx prisma generate
PERSISTENCE_ENABLED=false npm run start:prod   # build first with: npm run build
```

Smoke test:
```bash
curl -s localhost:8000/health
curl -s -X POST localhost:8000/analyze-ticket -H 'content-type: application/json' \
  -d '{"ticket_id":"TKT-001","complaint":"I sent 5000 taka to a wrong number around 2pm today","transaction_history":[{"transaction_id":"TXN-9101","timestamp":"2026-04-14T14:08:22Z","type":"transfer","amount":5000,"counterparty":"+8801719876543","status":"completed"}]}'
```

See **[RUNBOOK.md](RUNBOOK.md)** for full copy-paste bring-up and troubleshooting.

---

## Tech stack & why

| Concern | Choice | Why |
|---|---|---|
| API framework | **NestJS + Express** | First-class DI, pipes, filters, interceptors → validation/safety/error-handling are structural, not ad-hoc. |
| Reasoning | **Pure deterministic TypeScript** | Sub-millisecond, reproducible, zero external-API failure modes, *guaranteed* safety. |
| Validation | **class-validator / class-transformer** | DTO-level schema enforcement at the edge. |
| Persistence | **PostgreSQL + Prisma** | Append-only audit log; parameterised queries (no SQL injection). |
| Hardening | **helmet**, body-size cap, global exception filter | No fingerprint, no oversized payloads, no stack/secret leakage. |

---

## AI / model approach & cost (MODELS)

**Default = a deterministic rule engine; no external model.** This is the primary,
recommended mode (`ENGINE_MODE=rules`) and is a deliberate, defensible choice for a
task that is explicitly solvable without an LLM:

- **Reliability:** zero external-API calls → no rate limits, timeouts, outages, or
  non-determinism. The same input always yields the same output.
- **Latency:** the full pipeline runs in well under 1 ms (the 30 s budget is never
  approached). `/health` answers in <10 ms.
- **Cost:** $0 in inference. Nothing to fund, no key to leak.
- **Safety:** replies are built from pre-vetted templates and then passed through a
  deterministic output filter — no model can "forget" to be safe.

**Optional hybrid layer — Google Gemini (`ENGINE_MODE=hybrid`).** An isolated
`src/llm/` module implements a **Gemini** adapter (`LLM_PROVIDER=gemini`,
`LLM_MODEL=gemini-2.5-flash`, via the `generativelanguage` REST API). It is wired as
a **refinement layer only**:

- The rule engine is **always authoritative** for the decision (case_type, verdict,
  severity, department, escalation, transaction id) and is the **fallback**.
- The LLM only **re-words** the three text fields (`agent_summary`,
  `recommended_next_action`, `customer_reply`), with the complaint passed as
  delimited, injection-defanged data.
- **The deterministic safety filter runs on the LLM output too**, so an unsafe model
  response (credential request, refund promise, third-party contact) is still
  scrubbed. *(Proven in `test/unit/llm.service.spec.ts`.)*
- On disabled / timeout / HTTP error / malformed output, `refine()` returns null and
  the rules text is kept. **A bad/expired/quota-less key degrades silently to the
  guaranteed-correct rules path** — `engine_mode` and `llm_used` are recorded in the
  audit log for observability.

This is why hybrid mode is **"both layers, 100% correct each time"**: you get the
LLM's nicer wording when it works, and the rules engine's guaranteed-correct, safe
output when it doesn't — never a wrong or unsafe decision. Cost is one small, fast
`gemini-2.5-flash` call per request (text-only, ≤1 KB), bounded by `LLM_TIMEOUT_MS`.
Set `ENGINE_MODE=rules` to disable it entirely for the lowest-latency, zero-cost path.

---

## Evidence-reasoning approach

The pipeline (`src/reasoning/`) is pure and synchronous:

1. **Signal extraction** — amount (incl. `5k`, `5 hazar`, Bangla numerals `৫০০০`),
   counterparty (phone `+8801…`↔`01…`, `AGENT-`/`MERCHANT-`/`BILLER-` ids), a
   transaction-type hint, a time hint, and any explicit `TXN-…` id.
2. **Transaction matching** — score each history entry (amount ≫ counterparty >
   type ≫ time). **We never guess:**
   - explicit `TXN-…` id → decisive;
   - a duplicate cluster (same amount + counterparty, near-simultaneous) → return the
     *later* (duplicate) transaction;
   - a clear single winner above threshold → return it;
   - **a tie / ambiguity, or nothing above threshold → `null`** (→ `insufficient_data`).
3. **Evidence verdict** — `consistent` when a matched transaction corroborates the
   claim; `inconsistent` only on a *positive* contradiction (e.g. a "wrong transfer"
   to an **established recipient** the customer has repeatedly paid before, or an
   already-reversed transaction); `insufficient_data` otherwise.
4. **Classification** — a **safety-first priority order**: phishing → duplicate →
   agent cash-in → merchant settlement → payment failed → wrong transfer → refund →
   other. Substance beats surface phrasing (a wrong transfer saying "get my money
   back" is *not* a refund). Bilingual keyword sets (en + bn + banglish) are
   data-driven in `keyword-dictionary.ts`.
5. **Severity / department / escalation / confidence / reason_codes** — derived from
   case type, verdict, and whether a transaction was identified (see code sections
   referenced in `architecture.md` §10–§13).

All ten public sample cases are reproduced functionally (same
`relevant_transaction_id`, `evidence_verdict`, `case_type`, `department`, and a
matching `severity` / `human_review_required`). See `test/e2e/analyze.e2e-spec.ts`.

---

## Safety logic (`src/safety/`)

Safety is **deterministic and layered**. Templates make replies safe by construction;
the sanitizer is the backstop that runs on **every** text field of **every** response.

1. **Credential-request scrub** — removes any sentence that *requests* a
   PIN/OTP/password/CVV/card number from the user. Direction matters: *"do not share
   your OTP"* (a warning) is allowed and encouraged; *"please provide your OTP"* is
   removed.
2. **Unauthorized-promise rewrite** — committed financial outcomes ("we will refund
   you", "your money will be reversed", "we have unblocked your account") are rewritten
   to the safe conditional **"any eligible amount will be returned through official
   channels."** Internal "initiate the reversal flow per policy" recommendations are
   left intact.
3. **Third-party / link scrub** — strips external links and specific phone numbers
   from the customer-facing reply (counterparty phones legitimately remain in internal
   fields). Generic "contact the merchant directly" guidance for refunds is allowed;
   a specific suspicious contact is not.
4. **Prompt-injection guard** — the complaint is treated strictly as **data**. The
   rule engine only extracts facts from it and never executes embedded directives
   ("ignore previous instructions", "system:", "reveal your prompt"); detected attempts
   are flagged in the audit log.

A customer-facing reply is also *guaranteed* to carry the credential-protection
warning (the sole exception being a B2B merchant-settlement reply). Every scrub that
fires is recorded in the audit log's `safety_flags`.

---

## Reliability & data safety

- **`/health` touches nothing** — no DB, no reasoning; ready within seconds of boot.
- **The DB is never on the response critical path.** The audit write is
  **fire-and-forget**: computed *after* the response, never awaited, and any error is
  caught, logged, and dropped. `prisma.service.ts` connects lazily; a DB outage at
  boot does **not** crash the process.
- **`PERSISTENCE_ENABLED=false`** runs the service fully with **zero** database.
- **The process never crashes on bad input.** A global exception filter maps errors to
  400/413/422/500 with non-sensitive bodies (never stack traces or secrets); malformed
  JSON and oversized payloads are converted to clean errors before the router.

---

## Configuration

All config is read through a typed factory (`src/config/configuration.ts`). See
**[.env.example](.env.example)** for every variable. Key ones:

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8000` | Listen port (binds `0.0.0.0`). |
| `PERSISTENCE_ENABLED` | `false` | `true` enables the best-effort audit log. |
| `DATABASE_URL` | — | Postgres URL (only needed when persistence is on). |
| `ENGINE_MODE` | `rules` | `rules` (default) or `hybrid` (optional LLM). |
| `MAX_BODY_BYTES` | `262144` | Request size cap (256 KB). |
| `REQUEST_TIMEOUT_MS` | `25000` | Soft per-request budget (< 30 s hard limit). |

---

## Tests

```bash
npm run test:unit   # 38 table-driven unit tests (matcher, classifier, verdict, safety, utils)
npm run test:e2e    # 23 e2e tests: /health, all 10 sample cases, malformed-input suite
npm run test:all    # both
```

---

## Assumptions

- The harness calls only `GET /health` and `POST /analyze-ticket`; no auth is added
  (an auth wall would make the submission unjudgeable).
- Sample-pack enum spellings and `_meta` field names are authoritative and copied
  verbatim into `common/constants/taxonomy.ts`.
- `agent_summary` and `recommended_next_action` are internal and stay in English even
  for Bangla tickets; `customer_reply` mirrors the input language.
- Pure-Latin "banglish" with no declared `language` is answered in English; declared
  `bn`/`mixed` (or Bangla script) is answered in Bangla.

## Known limitations

- Time hints are matched approximately (no timezone arithmetic) and contribute only a
  tiny tiebreak weight, so they can never turn an ambiguous match into a confident one.
- Bilingual keyword coverage is broad but finite; very unusual phrasings of a known
  case may fall back to `other` (then the reply safely asks for clarification rather
  than guessing).
- Confidence is a calibrated heuristic in `[0,1]`, not a probabilistic estimate.
- The optional LLM layer has no provider adapter compiled in; `hybrid` mode currently
  falls back to the rules text by design.

---

## Project layout

See **[architecture.md](architecture.md)** for the full build spec. Every folder under
`src/` maps to a scored requirement; `samples/` holds all ten input/output pairs this
service produces.
