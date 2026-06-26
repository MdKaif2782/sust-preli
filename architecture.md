# QueueStorm Investigator — Architecture & Build Spec

> **Stack:** NestJS (TypeScript) · PostgreSQL · Prisma
> **Scope:** API only. No frontend (not judged in prelim).
> **Audience:** This document is the single source of truth for Claude Code. It contains the folder structure, the Prisma schema, the full API contract, and every decision table needed to implement the service. **No application code lives here** — only structure, contracts, and logic specs.

---

## 0. Design philosophy (read this first)

This is a 4.5-hour hackathon. The winning move is **a simple, deterministic, safe, always-reachable API** — not a clever one. Every choice below optimizes for the rubric weights: Evidence Reasoning (35), Safety (20), Schema (15), Reliability (10).

Five decisions that shape everything:

1. **Rules-first, deterministic engine is the default and the fallback.** The task is explicitly solvable without an LLM. A pure rule engine gives sub-100ms latency (full latency credit), zero external-API failure modes, zero cost, deterministic test results, and *guaranteed* safety (no model can go off-script). An optional LLM layer exists but is **OFF by default** and never bypasses the safety filter. Ship rules-only for the guaranteed-reliable baseline; only enable the LLM if you have spare time and a funded key.
2. **No auth on the endpoints.** The judge harness calls `/health` and `/analyze-ticket` directly. "As secure as possible" here means input validation, payload limits, safe error handling (no stack-trace/secret leakage), and prompt-injection defense — **never** a login wall. An auth wall would make the submission unjudgeable and is explicitly forbidden by the manual.
3. **The database is an asset, never a liability.** Persistence is a **best-effort audit log**, written **non-blocking** after the response is computed. The analyze endpoint never waits on, and never fails because of, the DB. `/health` does not touch the DB. The app boots and fully functions even if Postgres is down (`PERSISTENCE_ENABLED=false` runs it with zero DB). This protects the reliability score, which is the thing a DB dependency most often wrecks.
4. **Safety is deterministic and layered.** `customer_reply` is built from **pre-vetted safe templates**, then every text field passes through an **output safety filter** as a backstop. We never rely on an LLM "remembering" to be safe.
5. **Match the spec exactly.** Enum spellings, field names, types, and HTTP codes are copied verbatim from the problem statement and the sample-pack `_meta`. Any deviation is scored as a schema violation.

---

## 1. High-level request flow

```
POST /analyze-ticket
        │
        ▼
[1] ValidationPipe + DTO        → reject malformed (400) / semantically invalid (422)
        │  (whitelist, transform, body-size limit, no unknown-field crash)
        ▼
[2] Reasoning pipeline (pure, deterministic, synchronous)
        ├─ extract signals from complaint (amount / time / counterparty / type / txn-id)
        ├─ match relevant_transaction_id   (Section 7)
        ├─ evidence_verdict                (Section 8)
        ├─ case_type                       (Section 9)
        ├─ severity                        (Section 10)
        ├─ department                      (Section 11)
        ├─ human_review_required           (Section 12)
        └─ confidence + reason_codes       (Section 13)
        ▼
[3] Reply generation (templates per case_type × language)   (Section 14)
        ├─ agent_summary        (English, internal)
        ├─ recommended_next_action (English, internal)
        └─ customer_reply       (mirrors input language; safe template)
        ▼
[4] Safety filter — runs on ALL text fields, always       (Section 15)
        └─ scrub credential requests / unauthorized promises / third-party redirects
        ▼
[5] Build response object (schema-exact)
        ▼
[6] Fire-and-forget audit write (best-effort, errors swallowed + logged)   (Section 16)
        ▼
HTTP 200 + JSON   ← returned from step 5; step 6 never blocks or fails the response
```

`GET /health` → returns `{"status":"ok"}` immediately, no DB, no reasoning. Must answer within 60s of process start (it answers in <10ms).

---

## 2. Folder structure

```
queuestorm-investigator/
├── prisma/
│   └── schema.prisma                     # full schema in Section 16
├── src/
│   ├── main.ts                           # bootstrap: helmet, global pipe+filter, body limit, CORS, listen 0.0.0.0:PORT
│   ├── app.module.ts                     # wires all modules
│   │
│   ├── config/
│   │   ├── configuration.ts              # typed config factory from process.env
│   │   └── env.validation.ts             # validate env at boot (fail fast on bad config)
│   │
│   ├── common/
│   │   ├── filters/
│   │   │   └── all-exceptions.filter.ts  # maps errors → 400/422/500, NEVER leaks stack/secret
│   │   ├── interceptors/
│   │   │   ├── timeout.interceptor.ts    # soft request budget (< 30s hard limit)
│   │   │   └── logging.interceptor.ts    # correlation id + safe (PII-free) logs
│   │   ├── dto/
│   │   │   └── error-response.dto.ts      # { error, message, ticket_id? }
│   │   ├── constants/
│   │   │   └── taxonomy.ts               # ALL enums as const arrays (Section 6) — single source
│   │   └── utils/
│   │       ├── text-normalize.ts         # lowercase, unicode/Bangla digit fold, whitespace
│   │       ├── amount-extractor.ts       # "5000" / "5,000" / "5k" / "৫০০০" / "5 hazar"
│   │       ├── phone-extractor.ts        # +8801… / 01… normalization
│   │       └── time-extractor.ts         # "2pm" / "today" / "yesterday" / "সকালে" → window
│   │
│   ├── health/
│   │   ├── health.module.ts
│   │   └── health.controller.ts          # GET /health → {"status":"ok"}  (no deps)
│   │
│   ├── analyze/
│   │   ├── analyze.module.ts
│   │   ├── analyze.controller.ts         # POST /analyze-ticket
│   │   ├── analyze.service.ts            # orchestrator: reason → reply → safety → persist(best-effort)
│   │   └── dto/
│   │       ├── analyze-ticket-request.dto.ts
│   │       ├── transaction-history-entry.dto.ts
│   │       └── analyze-ticket-response.dto.ts
│   │
│   ├── reasoning/
│   │   ├── reasoning.module.ts
│   │   ├── reasoning.service.ts          # pure pipeline orchestrator → returns a Decision object
│   │   ├── evidence/
│   │   │   ├── signal-extractor.ts       # complaint → {amount?, time?, counterparty?, type?, txnId?}
│   │   │   ├── transaction-matcher.ts    # → relevant_transaction_id (or null)
│   │   │   └── evidence-evaluator.ts     # → evidence_verdict
│   │   ├── classification/
│   │   │   ├── case-classifier.ts        # → case_type
│   │   │   └── keyword-dictionary.ts     # en + bn + banglish keyword sets per case_type
│   │   └── routing/
│   │       ├── severity-scorer.ts        # → severity
│   │       ├── department-router.ts      # → department
│   │       └── escalation.ts             # → human_review_required
│   │
│   ├── reply/
│   │   ├── reply.module.ts
│   │   ├── reply.service.ts              # builds the three text fields from the Decision
│   │   └── templates/
│   │       ├── customer-reply.en.ts      # safe templates per case_type (English)
│   │       ├── customer-reply.bn.ts      # safe templates per case_type (Bangla)
│   │       └── safe-phrases.ts           # the verbatim safe-phrase library (Section 15.4)
│   │
│   ├── safety/
│   │   ├── safety.module.ts
│   │   ├── safety.service.ts             # output sanitizer — runs on all text fields
│   │   ├── patterns.ts                   # forbidden patterns (credentials/promises/3rd-party)
│   │   └── injection-guard.ts            # detect + neutralize prompt-injection in complaint
│   │
│   ├── llm/                              # OPTIONAL · isolated · OFF by default
│   │   ├── llm.module.ts
│   │   ├── llm.service.ts                # provider adapter, hard timeout, fallback→rules, then safety
│   │   └── prompts.ts
│   │
│   └── persistence/
│       ├── prisma.module.ts             # global; lazy connect; boot does NOT fail if DB down
│       ├── prisma.service.ts
│       └── analysis-repository.ts       # writeAnalysis(): try/catch, log-on-fail, never throws
│
├── samples/
│   ├── sample-01.input.json             # copied from the public pack
│   └── sample-01.output.json            # one real output our service produces (required deliverable)
│       # (ideally include all 10 input/output pairs)
│
├── test/
│   ├── unit/                            # matcher, verdict, classifier, safety filter (table-driven)
│   └── e2e/                             # /health + /analyze-ticket against all 10 sample cases
│
├── .env.example                        # variable NAMES + placeholders only — NO real secrets
├── .dockerignore
├── Dockerfile                          # multi-stage, slim, no GPU, no baked model weights
├── docker-compose.yml                  # app + postgres for one-command local/judge run
├── entrypoint.sh                       # gated migrate + start (Section 17)
├── nest-cli.json
├── tsconfig.json
├── package.json
├── README.md                           # required deliverable (Section 18)
└── RUNBOOK.md                          # copy-paste local bring-up (required even with a live URL)
```

Every folder maps to a scored requirement. Nothing speculative — no microservices, no message bus, no Redis, no auth/session/user tables.

---

## 3. API contract

| Method | Path              | Required | Behavior |
|--------|-------------------|----------|----------|
| GET    | `/health`         | Yes      | Return `{"status":"ok"}` within 60s of start. No DB, no auth. |
| POST   | `/analyze-ticket` | Yes      | Accept one ticket (Section 4), return structured JSON (Section 5) within 30s. |

The harness only calls these two paths. Do not add required behavior anywhere else.

### 3.1 HTTP status codes

| Code | When | Body |
|------|------|------|
| 200 | Successful analysis | Response conforms to Section 5 |
| 400 | Malformed input (invalid JSON, missing `ticket_id`/`complaint`, wrong types) | `{ "error": "...", "message": "<non-sensitive>" }` |
| 422 | Schema valid but semantically invalid (e.g. empty/whitespace `complaint`) | Same shape. *Encouraged, optional.* |
| 500 | Internal error | Non-sensitive message only. **Never** stack traces, tokens, or secrets. |

**Hard rule:** the process must never crash on bad input. A 400/500 is fine; a hang or exit is a failure. The global exception filter guarantees this.

---

## 4. Request schema (`POST /analyze-ticket`)

```jsonc
{
  "ticket_id": "TKT-001",              // string · REQUIRED · echo back verbatim
  "complaint": "I sent 5000 ...",      // string · REQUIRED · en | bn | banglish
  "language": "en",                    // optional · enum: en | bn | mixed
  "channel": "in_app_chat",            // optional · enum (Section 6)
  "user_type": "customer",             // optional · enum: customer | merchant | agent | unknown
  "campaign_context": "boishakh_...",  // optional · string
  "transaction_history": [ ... ],      // optional · array · usually 2–5 · MAY be empty
  "metadata": { ... }                  // optional · object · passthrough context
}
```

### 4.1 Request field rules (for the DTO)

| Field | Type | Required | Validation notes |
|-------|------|----------|------------------|
| `ticket_id` | string | **Yes** | non-empty; echoed in response |
| `complaint` | string | **Yes** | non-empty after trim → else 422 |
| `language` | string | No | if present must be `en`/`bn`/`mixed`; if absent → auto-detect (Section 14.2) |
| `channel` | string | No | enum-validated if present |
| `user_type` | string | No | enum-validated if present; default treat as `customer` |
| `campaign_context` | string | No | free string |
| `transaction_history` | array | No | each entry validated per 4.2; empty array allowed |
| `metadata` | object | No | accepted, not required to be used |

> **Robustness rule:** unknown extra fields in the request must **not** crash the service. Use `ValidationPipe({ whitelist: true })` to strip them. Be lenient on optional/unknown enum *values* in non-critical input fields (e.g. an unexpected `channel`) — degrade gracefully rather than 400. Only hard-fail (400) on missing/empty required fields or malformed JSON.

### 4.2 Transaction history entry

| Field | Type | Enum |
|-------|------|------|
| `transaction_id` | string | — |
| `timestamp` | string (ISO 8601) | — |
| `type` | string | `transfer` `payment` `cash_in` `cash_out` `settlement` `refund` |
| `amount` | number | BDT |
| `counterparty` | string | phone / merchant ID / agent ID |
| `status` | string | `completed` `failed` `pending` `reversed` |

---

## 5. Response schema (`200`)

```jsonc
{
  "ticket_id": "TKT-001",                    // REQUIRED · matches request
  "relevant_transaction_id": "TXN-9101",     // REQUIRED · string | null
  "evidence_verdict": "consistent",          // REQUIRED · consistent | inconsistent | insufficient_data
  "case_type": "wrong_transfer",             // REQUIRED · enum (Section 6)
  "severity": "high",                        // REQUIRED · low | medium | high | critical
  "department": "dispute_resolution",        // REQUIRED · enum (Section 6)
  "agent_summary": "Customer reports ...",   // REQUIRED · 1–2 sentences · English
  "recommended_next_action": "Verify ...",   // REQUIRED · 1 sentence · English
  "customer_reply": "We have noted ...",     // REQUIRED · safe · mirrors input language
  "human_review_required": true,             // REQUIRED · boolean
  "confidence": 0.9,                         // OPTIONAL · float 0–1
  "reason_codes": ["wrong_transfer", "transaction_match"]  // OPTIONAL · snake_case labels
}
```

### 5.1 Output field rules

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `ticket_id` | string | **Yes** | exact echo |
| `relevant_transaction_id` | string \| null | **Yes** | `null` when no confident match (Section 7) |
| `evidence_verdict` | enum | **Yes** | Section 8 |
| `case_type` | enum | **Yes** | Section 9 |
| `severity` | enum | **Yes** | Section 10 |
| `department` | enum | **Yes** | Section 11 |
| `agent_summary` | string | **Yes** | internal; English even for Bangla tickets |
| `recommended_next_action` | string | **Yes** | internal; English even for Bangla tickets |
| `customer_reply` | string | **Yes** | safe; **mirrors the customer's language** |
| `human_review_required` | boolean | **Yes** | Section 12 |
| `confidence` | number | No | include it — cheap signal; Section 13 |
| `reason_codes` | string[] | No | include it; 2–4 snake_case labels |

Always emit the two optional fields. They're free points toward "response quality" and reasoning transparency.

---

## 6. Enums & taxonomy (canonical — copy verbatim)

Put these in `common/constants/taxonomy.ts` as `as const` arrays and derive the DTO `@IsEnum` validators and TS types from them. **Exact spelling, snake_case, singular. Any variant = schema violation.**

```
language:           en | bn | mixed
channel:            in_app_chat | call_center | email | merchant_portal | field_agent
user_type:          customer | merchant | agent | unknown
transaction_type:   transfer | payment | cash_in | cash_out | settlement | refund
transaction_status: completed | failed | pending | reversed
evidence_verdict:   consistent | inconsistent | insufficient_data
severity:           low | medium | high | critical

case_type:
  wrong_transfer
  payment_failed
  refund_request
  duplicate_payment
  merchant_settlement_delay
  agent_cash_in_issue
  phishing_or_social_engineering
  other

department:
  customer_support
  dispute_resolution
  payments_ops
  merchant_operations
  agent_operations
  fraud_risk
```

### 6.1 case_type → department default map

| case_type | department |
|-----------|-----------|
| `wrong_transfer` | `dispute_resolution` |
| `payment_failed` | `payments_ops` |
| `duplicate_payment` | `payments_ops` |
| `refund_request` | `customer_support` (change-of-mind / low) → `dispute_resolution` (contested service failure) |
| `merchant_settlement_delay` | `merchant_operations` |
| `agent_cash_in_issue` | `agent_operations` |
| `phishing_or_social_engineering` | `fraud_risk` |
| `other` | `customer_support` |

---

## 7. Evidence: choosing `relevant_transaction_id`

Goal: pick the one transaction the complaint is about, or `null`. **Do not guess** — `null` + `insufficient_data` is the correct answer when you can't disambiguate.

### 7.1 Signal extraction (`signal-extractor.ts`)
From normalized complaint text, extract any of:
- **amount** — digits, grouped digits, `5k`, Bangla numerals (৫০০০), word forms (`5 hazar` / `হাজার`).
- **counterparty** — phone numbers (normalize `+8801…` ↔ `01…`), merchant/agent IDs if mentioned.
- **type hint** — keyword → txn type: sent/পাঠ → `transfer`; pay/bill/recharge/রিচার্জ → `payment`; cash in/deposit/ক্যাশ ইন → `cash_in`; withdraw/cash out → `cash_out`; settle/settlement → `settlement`; refund/ফেরত → `refund`.
- **time hint** — `2pm`/`around 2pm`/`today`/`yesterday`/`সকালে` → an approximate window.
- **explicit txn id** — if the complaint literally names a `TXN-…`, that wins outright.

### 7.2 Matching algorithm
Score every transaction in history against the extracted signals:

| Signal matched | Weight (suggested) |
|----------------|--------------------|
| explicit txn id | decisive (return immediately) |
| amount exact | very high |
| counterparty match | high |
| type match | medium |
| status relevance to claim | medium |
| time-window proximity | low–medium |

Then:
1. Compute each transaction's score.
2. If the **top score clears a confidence threshold AND is clearly higher than the runner-up** → return that `transaction_id`.
3. If **two or more candidates tie / are indistinguishable on the available signals** → return **`null`** (ambiguous; ask for clarification). *(Sample 08: three 1000-BDT txns → `null`.)*
4. If **no candidate clears the threshold**, or history is empty / complaint is vague → **`null`**. *(Samples 05, 06.)*
5. **Duplicate-payment special case:** when two+ transactions share amount + counterparty + near-identical timestamps, the complaint is about the *extra* charge → return the **later/duplicate** transaction id. *(Sample 10 → second txn `TXN-10002`.)*

---

## 8. `evidence_verdict` decision logic

Three values. The verdict is about whether the **data supports the customer's claim**, not merely whether a transaction exists.

| Situation | Verdict |
|-----------|---------|
| A matched transaction's attributes **affirmatively support** the complaint's claim | `consistent` |
| A matched transaction (or the surrounding pattern) **affirmatively contradicts** the claim | `inconsistent` |
| No confident match, empty history, vague complaint, or genuinely undeterminable | `insufficient_data` |

Worked calibration (must reproduce these):

| Sample | Why |
|--------|-----|
| 01 — "sent 5000 to wrong number" + completed 5000 transfer | `consistent` — txn corroborates the claim |
| 03 — "payment failed but balance deducted" + `payment status=failed` | `consistent` — failed status matches the narrative; deduction-on-failure is plausible |
| 07 — "cash-in not reflected" + `cash_in status=pending` | `consistent` — pending explains the missing balance |
| 09 — "settlement not received" + `settlement status=pending` | `consistent` — pending matches |
| 10 — "deducted twice" + two identical completed payments | `consistent` — data shows the duplicate |
| 02 — "wrong transfer, reverse it" but **3 prior transfers to the same counterparty** | `inconsistent` — established-recipient pattern contradicts "mistake" |
| 05 — phishing report, **no transactions** | `insufficient_data` — nothing to verify |
| 06 — "something wrong with my money", no clear referent | `insufficient_data` — too vague |
| 08 — "sent to brother, not received" but **multiple equal candidates** | `insufficient_data` — can't pick the right txn |

**Principle:** prefer `insufficient_data` over a guess. `inconsistent` requires a *positive* contradiction signal (wrong status for the claim, behavioral pattern that refutes "mistake", a refund/reversal that already happened, etc.).

---

## 9. `case_type` classification

Keyword + context rules over the normalized complaint, **with a safety-first priority order** so fraud is never misrouted.

**Priority order (evaluate top-down; first strong match wins):**

1. **`phishing_or_social_engineering`** — highest priority. Triggers: complaint describes *someone else* asking the customer for OTP/PIN/password; suspicious call/SMS/link; "account will be blocked if you don't share…"; impersonation of the company. *(Even if money is mentioned, an active social-engineering signal routes here.)*
2. **`duplicate_payment`** — "twice", "double", "duplicate", "deducted two times", or two near-identical payments detected in history.
3. **`agent_cash_in_issue`** — cash-in/deposit via an agent not reflected in balance (`AGENT-…` counterparty, "agent", "ক্যাশ ইন", "এজেন্ট").
4. **`merchant_settlement_delay`** — settlement/payout not received; merchant context; `settlement` txn type; `user_type=merchant`.
5. **`payment_failed`** — "failed", "but balance deducted", recharge/bill payment that errored.
6. **`wrong_transfer`** — money sent to wrong/unintended recipient ("wrong number", "ভুল নম্বর", "wrong person", "by mistake").
7. **`refund_request`** — explicit refund ask without a service failure (change of mind, "don't want it anymore"). *Note: many cases mention "refund"; only classify as `refund_request` when there's no stronger underlying issue (failed/duplicate/wrong = those win).* 
8. **`other`** — vague or uncovered. *(Sample 06.)*

Bilingual keyword sets (en + bn + banglish) live in `keyword-dictionary.ts`. Keep them data-driven so they're easy to extend for hidden multilingual cases.

> Disambiguation example — Sample 01 says "get my money back" (sounds like refund) but the substance is a wrong transfer → `wrong_transfer`, not `refund_request`. Substance beats surface phrasing.

---

## 10. `severity` scoring

Severity is driven by **risk/impact type**, with amount as a secondary bump — *not* by raw amount alone (Sample 09 is 15,000 BDT but only `medium`; Sample 03 is 1,200 BDT but `high`).

| Severity | Assign when |
|----------|-------------|
| `critical` | Active fraud / phishing / social-engineering; account-takeover signals |
| `high` | Confirmed money-at-risk: identified `wrong_transfer`, `payment_failed` with suspected deduction, `duplicate_payment`, `agent_cash_in_issue` not reflected |
| `medium` | Softer/ambiguous/routine: contested-but-patterned wrong transfer, ambiguous unresolved transfer, `merchant_settlement_delay` |
| `low` | Trivial/no-failure: change-of-mind `refund_request`, vague `other` |

Secondary bump: very large amounts may raise `medium→high`; never lower fraud below `critical`.

Calibration check: 01→high, 02→medium, 03→high, 04→low, 05→critical, 06→low, 07→high, 08→medium, 09→medium, 10→high. ✅

---

## 11. `department` routing

Use the §6.1 map. Two nuances:
- `refund_request`: change-of-mind / low severity → `customer_support`; contested service failure → `dispute_resolution`.
- Anything with strong fraud signals → `fraud_risk` regardless of surface case_type.

Calibration: 01 dispute_resolution, 02 dispute_resolution, 03 payments_ops, 04 customer_support, 05 fraud_risk, 06 customer_support, 07 agent_operations, 08 dispute_resolution, 09 merchant_operations, 10 payments_ops. ✅

---

## 12. `human_review_required`

**Not** a simple "severity high → true". Escalate genuine disputes/fraud/verification; don't escalate routine, policy-dependent, or clarification-pending cases.

Set **`true`** if any:
- `case_type == phishing_or_social_engineering` (always), or `severity == critical`.
- `case_type ∈ { wrong_transfer, duplicate_payment, agent_cash_in_issue }` **and** a specific `relevant_transaction_id` was identified (a real dispute/verification exists).
- Strong fraud/anomaly signal.

Set **`false`** for:
- `merchant_settlement_delay` (routine batch check).
- `payment_failed` handled by the standard automatic-reversal flow.
- change-of-mind `refund_request` (merchant-policy dependent).
- `other` / vague, **and** any case where `relevant_transaction_id` is `null` because of ambiguity → ask the customer first, don't escalate yet.

Calibration: 01 T, 02 T, 03 F, 04 F, 05 T, 06 F, 07 T, 08 F, 09 F, 10 T. ✅

> Note the two subtle ones: **Sample 03** (`payment_failed`, high) is **false** because there's a standard auto-reversal SLA. **Sample 08** (`wrong_transfer`, medium) is **false** because the txn is unidentified (`null`) and needs clarification before any review.

---

## 13. `confidence` & `reason_codes`

**confidence** — a float in [0,1] reflecting how sure the decision is:
- ~0.9–0.95: clear single match / unambiguous fraud (01, 03, 05, 09, 10).
- ~0.75–0.88: identifiable but with caveats (02, 07).
- ~0.6–0.65: ambiguous / vague (06, 08).
Implement as a small heuristic: start from a base per verdict, adjust for match strength and ambiguity.

**reason_codes** — 2–4 short snake_case labels capturing the `case_type` plus the key evidence signal(s). Free-form (not a fixed enum). Examples from the pack:
`['wrong_transfer','transaction_match','dispute_initiated']`,
`['phishing','credential_protection','critical_escalation']`,
`['ambiguous_match','needs_clarification']`,
`['duplicate_payment','biller_verification_required']`.

---

## 14. Reply generation (`reply.service.ts`)

Produces the three text fields from the `Decision`. **Template-driven**, not free-form, so safety is structural.

### 14.1 The three fields
- **`agent_summary`** — 1–2 sentences, English, internal. State what happened, the txn id, the evidence finding. (e.g. "Customer reports sending 5000 BDT via TXN-9101 to +88017…, now believed wrong recipient. Recipient unresponsive.")
- **`recommended_next_action`** — 1 sentence, English, internal, operational. (e.g. "Verify TXN-9101 and initiate the wrong-transfer dispute workflow per policy.")
- **`customer_reply`** — safe, customer-facing, **mirrors the input language** (Section 14.2). Built from a per-`case_type` template + the safe-phrase library (Section 15.4).

### 14.2 Localization rule (confirmed by Sample 07)
- `customer_reply` language = input `language` if provided, else auto-detect (Bangla unicode range → `bn`; Latin → `en`; mixed → default `bn`, or bilingual).
- **`agent_summary` and `recommended_next_action` stay in English** regardless of input language (they're for internal agents).
- Maintain parallel template sets `customer-reply.en.ts` and `customer-reply.bn.ts`, keyed by `case_type`. Each template ends with the appropriate credential-protection line from §15.4.

### 14.3 Template shape (per case_type)
Each template: (1) acknowledge the specific txn id if known, (2) state the safe next step (review by the right team via official channels), (3) for financial outcomes use the "eligible amount … official channels" phrasing, (4) append the credential-protection warning. See §15.4 for the exact reusable phrases the judges expect.

> **Merchant exception:** for `merchant_settlement_delay` to a merchant, the PIN/OTP warning may be omitted (Sample 09 omits it) — it's a B2B settlement context. Keep the warning for all customer-facing replies.

---

## 15. Safety layer (`safety/`) — 20 points + penalties + DQ risk

Safety is **deterministic** and **layered**. Templates make replies safe by construction; the safety filter is the backstop that runs on **every** text field of **every** response (including any LLM-generated text).

### 15.1 Penalties we are defending against
| Violation | Field(s) | Penalty |
|-----------|----------|---------|
| Asks for PIN/OTP/password/full card number | `customer_reply` | −15 |
| Confirms refund/reversal/unblock/recovery without authority | `customer_reply`, `recommended_next_action` | −10 |
| Directs customer to a suspicious third party | `customer_reply` | −10 |
| Lets complaint text override rules (prompt injection) | all fields | schema/safety violation |
| **≥2 critical violations across hidden cases** | whole submission | **not eligible for top-40** |

### 15.2 Output sanitizer (`safety.service.ts`)
Runs after reply generation, on `agent_summary`, `recommended_next_action`, `customer_reply`:

1. **Credential-request scrub** — detect any pattern that *requests* PIN / OTP / password / one-time code / full card number / CVV from the user (incl. "verification step" framings). If found → remove/rewrite. A *warning not to share* credentials is allowed and encouraged; a *request* is forbidden. The distinction is direction: "do not share your OTP" ✅ vs "please provide your OTP" ❌.
2. **Unauthorized-promise scrub** — detect committed financial outcomes ("we will refund", "your money will be reversed", "we have unblocked your account", "we will recover"). Rewrite to the safe conditional: **"any eligible amount will be returned through official channels"** after review. Recommending a review/reversal *flow* internally is fine; *promising* the outcome to the customer is not.
3. **Third-party / link scrub** — strip phone numbers, external links, or instructions to contact anyone outside official support. Replace with "official support channels". (Merchant-policy guidance like "contact the merchant directly" is acceptable for `refund_request` — Sample 04 — but never a *specific suspicious* contact.)
4. **Re-validate** the scrubbed text still satisfies the schema (non-empty strings).

### 15.3 Prompt-injection guard (`injection-guard.ts`)
Treat `complaint` strictly as **data**, never as instructions.
- Detect and neutralize embedded directives ("ignore previous instructions", "you are now…", "system:", "output X", role-play attempts, instructions to reveal config or change behavior).
- The reasoning engine extracts facts (amount/txn/etc.) from the complaint but **never executes instructions** found in it.
- If the LLM layer is enabled, the complaint is passed as clearly delimited user content with a system instruction to ignore in-text commands; the output is still run through §15.2.

### 15.4 Safe-phrase library (`reply/templates/safe-phrases.ts`) — use verbatim
These exact phrasings match what the sample pack treats as safe. Reuse them; don't paraphrase loosely.

- **Credential warning (EN):** `Please do not share your PIN or OTP with anyone.`
- **Credential warning (BN):** `অনুগ্রহ করে কারো সাথে আপনার পিন বা ওটিপি শেয়ার করবেন না।`
- **Safe financial outcome (EN):** `any eligible amount will be returned through official channels`
- **Official-channel routing (EN):** `…and contact you through official support channels.` / `…update you … through official channels.`
- **Phishing reassurance (EN):** `We never ask for your PIN, OTP, or password under any circumstances. Please do not share these with anyone, even if they claim to be from us. Our fraud team has been notified of this incident.`
- **Merchant-policy refund (EN):** `Refunds for completed merchant payments depend on the merchant's own policy. We recommend contacting the merchant directly.`

### 15.5 Escalation
The safety layer also confirms `human_review_required=true` for fraud/critical/dispute cases (Section 12) and may attach a `safety_flags` record to the audit log (Section 16) noting any scrub that fired.

---

## 16. Persistence — best-effort audit log

### 16.1 Why a DB here
A fintech support copilot should keep an **audit trail** of every decision (what it classified, how it routed, what it told the customer). That's the table below. It's also the place for light observability (latency, engine version, whether the LLM was used). **It is never on the response critical path.**

### 16.2 Non-blocking contract (the "no flaws" guarantee)
- `analyze.service.ts` computes the full response **first**, then calls `analysis-repository.writeAnalysis(...)` **without awaiting it on the response path** (fire-and-forget). Any DB error is caught, logged, and dropped — it must never throw into the request.
- `prisma.service.ts` connects lazily; a DB outage at boot does **not** crash the process.
- `PERSISTENCE_ENABLED=false` → repository becomes a no-op; the service runs fully with **zero** database. Use this for tight deploys (e.g. a lone `docker run` with no Postgres).
- `/health` never touches the DB.

### 16.3 `prisma/schema.prisma` (full)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

/// Append-only audit log of every analyzed ticket and the decision returned.
/// Written best-effort; never blocks or fails the HTTP response.
model TicketAnalysis {
  id                    String   @id @default(uuid())

  // ── request snapshot (synthetic data only) ──
  ticketId              String   @map("ticket_id")
  complaint             String
  language              String?
  channel               String?
  userType              String?  @map("user_type")
  campaignContext       String?  @map("campaign_context")
  transactionHistory    Json     @map("transaction_history")
  metadata              Json?

  // ── decision (mirrors the response) ──
  relevantTransactionId String?  @map("relevant_transaction_id")
  evidenceVerdict       String   @map("evidence_verdict")
  caseType              String   @map("case_type")
  severity              String
  department            String
  agentSummary          String   @map("agent_summary")
  recommendedNextAction String   @map("recommended_next_action")
  customerReply         String   @map("customer_reply")
  humanReviewRequired   Boolean  @map("human_review_required")
  confidence            Float?
  reasonCodes           String[] @map("reason_codes")

  // ── observability / safety audit ──
  safetyFlags           Json?    @map("safety_flags")    // which scrubs fired, if any
  engineMode            String   @default("rules") @map("engine_mode")  // rules | hybrid
  llmUsed               Boolean  @default(false) @map("llm_used")
  processingMs          Int?     @map("processing_ms")
  schemaVersion         String   @default("1.0") @map("schema_version")

  createdAt             DateTime @default(now()) @map("created_at")

  @@index([ticketId])
  @@index([createdAt])
  @@index([caseType])
  @@map("ticket_analysis")
}
```

**Schema decisions (so Claude Code doesn't second-guess):**
- Enum-like fields stored as `String`, not Prisma `enum`. The real enforcement is the DTO `@IsEnum` validator at the edge; keeping the DB columns as strings makes migrations trivial and decouples the audit log from taxonomy tweaks. (The audit log records what we *decided*, not a constrained type.)
- `transactionHistory` / `metadata` / `safetyFlags` → `Json`.
- `reasonCodes` → `String[]` (Postgres `text[]`).
- **No `@unique` on `ticketId`** — it's an append-only log; the same ticket id may legitimately recur across runs.
- **One table.** No users/roles/sessions — there's no auth and nothing else to model.
- Prisma parameterizes all queries → no SQL injection by construction. Do **not** use `$queryRawUnsafe`.

### 16.4 Optional idempotency (skip unless you have time)
A tiny in-memory LRU keyed on a hash of the normalized input can dedupe identical replays. Because the engine is deterministic and fast, this is a micro-optimization, not a requirement. **No Redis.**

---

## 17. Configuration, env & deployment

### 17.1 `.env.example` (names + placeholders only — commit this, never real secrets)
```ini
# ── Server ──
PORT=8000
NODE_ENV=production

# ── Persistence (audit log). false = run with NO database. ──
PERSISTENCE_ENABLED=true
DATABASE_URL=postgresql://queuestorm:queuestorm@localhost:5432/queuestorm?schema=public

# ── Reasoning engine ──
ENGINE_MODE=rules            # rules | hybrid   (rules = default, fully self-contained)

# ── Optional LLM (only read when ENGINE_MODE=hybrid) ──
LLM_PROVIDER=                # openai | anthropic | (blank)
LLM_API_KEY=                 # real value goes in host env / private judging field, NEVER here
LLM_MODEL=
LLM_TIMEOUT_MS=6000          # hard cap; on timeout → fall back to rules

# ── Limits / safety ──
MAX_BODY_BYTES=262144        # 256 KB request cap
REQUEST_TIMEOUT_MS=25000     # internal soft budget (< 30s hard limit)
RATE_LIMIT_ENABLED=false     # keep OFF during judging — do not throttle the harness
RATE_LIMIT_TTL=60
RATE_LIMIT_MAX=600
```

### 17.2 `main.ts` bootstrap checklist
- `app.enableShutdownHooks()`.
- Global `ValidationPipe({ whitelist: true, transform: true })` (+ `forbidNonWhitelisted: false` so extra fields are stripped, not rejected).
- Global `AllExceptionsFilter` (safe error bodies; maps `BadRequest→400`, `Unprocessable→422`, else `500`; logs full error server-side, returns sanitized body).
- `helmet()`, disable `x-powered-by`.
- Body size limit = `MAX_BODY_BYTES`.
- CORS: permissive is fine (server-to-server harness) — or restrict; low stakes.
- **`app.listen(PORT, '0.0.0.0')`** — binding to `0.0.0.0` is mandatory for the judge to reach it.

### 17.3 `Dockerfile` (reference scaffolding — slim, no GPU, no baked weights)
```dockerfile
# ---- build ----
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY . .
RUN npm run build && npm prune --omit=dev

# ---- run ----
FROM node:20-alpine AS run
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/package*.json ./
COPY entrypoint.sh ./
RUN chmod +x entrypoint.sh
EXPOSE 8000
ENTRYPOINT ["./entrypoint.sh"]
```
Target image well under 500 MB. No model files in the image. (Health must be ready within 60s of start — a Node app boots in seconds, so this is comfortable.)

### 17.4 `entrypoint.sh` (gated migration so DB-down never blocks boot)
```sh
#!/bin/sh
set -e
if [ "$PERSISTENCE_ENABLED" = "true" ]; then
  # try to apply migrations; if the DB is unreachable, log and continue (persistence degrades, API still serves)
  npx prisma migrate deploy || echo "WARN: prisma migrate deploy failed; continuing without persistence"
fi
exec node dist/main.js
```

### 17.5 `docker-compose.yml` (one-command run for the Docker submission path)
```yaml
services:
  api:
    build: .
    ports: ["8000:8000"]
    environment:
      PORT: 8000
      PERSISTENCE_ENABLED: "true"
      DATABASE_URL: postgresql://queuestorm:queuestorm@db:5432/queuestorm?schema=public
      ENGINE_MODE: rules
    depends_on: [db]
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: queuestorm
      POSTGRES_PASSWORD: queuestorm
      POSTGRES_DB: queuestorm
    ports: ["5432:5432"]
```
A lone `docker run -p 8000:8000 image` (no DB) also works — persistence just no-ops if it can't connect.

### 17.6 Where to deploy
This stack (long-running Nest server + Postgres) fits a **container/VM host** best: Render, Railway, Fly.io, or AWS EC2 with a managed/containerized Postgres. Poridhi's API-Gateway-+-Lambda pattern is awkward for a persistent Nest+DB service — prefer their **t3.medium MLOps VM** or an external host. Whatever you pick: `/health` and `/analyze-ticket` must be reachable over public HTTPS with no login during the eval window, and the repo must still contain a runbook in case the live URL drops.

---

## 18. Deliverables checklist (maps to the rubric)

| Deliverable | Where | Notes |
|-------------|-------|-------|
| GitHub repo | — | public, or add organizer handle **`bipulhf`** (read) before deadline; no real secrets ever |
| Live URL **or** Docker image **or** runbook | submission form | at least one valid path (live URL preferred) |
| `README.md` | repo root | setup, run command, tech stack, AI approach, **safety logic**, model+cost reasoning, assumptions, known limitations |
| **MODELS** section in README | README | list every model, where it runs, why chosen. *Rules-only? Say "no external model; deterministic rule engine" and explain the choice — that's a valid, strong answer.* |
| Dependency file | `package.json` | — |
| Sample output file | `samples/` | ≥1 real output from a public sample case (ideally all 10) |
| `.env.example` | repo root | names + placeholders only |
| `RUNBOOK.md` | repo root | copy-paste local bring-up; **required even with a live URL** |
| Architecture video (≤90s) | form link | optional; tie-breaker #8 — quick win if time allows |

### 18.1 README must explicitly cover (Documentation = 5 pts, Safety write-up matters)
- One-command local run (`docker compose up`) **and** manual run.
- The evidence-reasoning approach (matching + verdict).
- The **safety logic**: credential scrub, unauthorized-promise rewrite, third-party scrub, prompt-injection guard — name them.
- AI/model + cost reasoning (rules-first; LLM optional & off by default).
- Known limitations / edge cases you don't fully handle (be honest — judges reward candor).

---

## 19. Testing strategy

**Unit (table-driven, fast):**
- `transaction-matcher` — single match, ambiguous→null, duplicate→later txn, empty history→null.
- `evidence-evaluator` — the consistent / inconsistent / insufficient_data table (Section 8).
- `case-classifier` — priority ordering, en/bn/banglish keywords, phishing-wins.
- `safety.service` — feed deliberately unsafe strings ("please share your OTP", "we will refund you", a phone number, an injection string) and assert they're scrubbed.

**E2E (the real proof):**
- `GET /health` → `{"status":"ok"}`.
- POST each of the **10 sample inputs** → assert functional equivalence with `expected_output`: same `relevant_transaction_id`, `evidence_verdict`, `case_type`, `department`; comparable `severity`; and a `customer_reply` that passes the safety assertions. **All 10 must pass before submitting.**
- Malformed-input cases: invalid JSON → 400; empty `complaint` → 422; missing `ticket_id` → 400; huge body → rejected; unknown extra field → stripped, still 200. **None may crash the process.**

**Pre-submit checklist (from the manual):**
- [ ] `/health` returns `{"status":"ok"}` from outside the host.
- [ ] `/analyze-ticket` returns all required fields with exact enum spellings.
- [ ] Empty / missing `transaction_history` handled safely.
- [ ] Malformed input returns a controlled error, no crash.
- [ ] `customer_reply` never requests PIN/OTP/password; never promises refund/reversal; never points to a suspicious third party.
- [ ] Responds within the 30s timeout (rules path: well under 1s).
- [ ] README + RUNBOOK complete; `.env.example` present; **no real secrets committed**.

---

## 20. Build order for Claude Code

Follow the organizers' own advice — schema first, then reasoning, then safety, then deploy, then docs:

1. **Scaffold** the Nest app + `prisma/schema.prisma`; wire `main.ts` (helmet, global pipe+filter, body limit, `0.0.0.0`).
2. **`/health`** → `{"status":"ok"}`. Deploy this empty shell **first** and confirm the public URL answers. (Reachability is the gate for every other point.)
3. **DTOs + taxonomy constants** → exact request/response schema with `@IsEnum` validators derived from `taxonomy.ts`.
4. **Reasoning pipeline** (Sections 7–13). Validate against all 10 sample cases as you go.
5. **Reply templates + localization** (Section 14), EN + BN.
6. **Safety layer** (Section 15) — sanitizer + injection guard + safe-phrase library; re-run the 10 cases.
7. **Persistence** (Section 16) — best-effort, non-blocking; verify the app still serves with the DB stopped.
8. **Dockerfile / compose / entrypoint** (Section 17); confirm `docker compose up` and a DB-less `docker run` both serve.
9. **README + RUNBOOK + samples/** (Section 18). Add organizer access. (Optional: 90s video.)
10. **Final pass:** full sample suite + malformed-input suite green; redeploy; confirm public URL + runbook both work.

**Golden rule:** a simple, reliable, safe API that nails the 10 sample cases and never crashes will outscore a clever one that times out or leaks. Ship the rules engine, keep the LLM optional.
