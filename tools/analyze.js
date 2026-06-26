#!/usr/bin/env node
/*
 * Dev CLI: run a ticket JSON through the deterministic engine (reasoning →
 * reply → safety), mirroring the /analyze-ticket response (minus persistence).
 *
 * Usage:
 *   node tools/analyze.js '<json>'
 *   echo '<json>' | node tools/analyze.js
 *
 * Requires a prior `npm run build` (reads from ./dist).
 */
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

const { ReasoningService } = require(path.join(ROOT, 'dist/reasoning/reasoning.service.js'));
const { ReplyService } = require(path.join(ROOT, 'dist/reply/reply.service.js'));
const { SafetyService } = require(path.join(ROOT, 'dist/safety/safety.service.js'));
const { InjectionGuard } = require(path.join(ROOT, 'dist/safety/injection-guard.js'));

const reasoning = new ReasoningService();
const reply = new ReplyService();
const safety = new SafetyService(new InjectionGuard());

function analyze(input) {
  const decision = reasoning.analyze(input);
  const texts = reply.build(decision);
  const { texts: safe, flags } = safety.apply(texts, decision, input.complaint || '');
  return {
    ticket_id: decision.ticketId,
    relevant_transaction_id: decision.relevantTransactionId,
    evidence_verdict: decision.evidenceVerdict,
    case_type: decision.caseType,
    severity: decision.severity,
    department: decision.department,
    agent_summary: safe.agent_summary,
    recommended_next_action: safe.recommended_next_action,
    customer_reply: safe.customer_reply,
    human_review_required: decision.humanReviewRequired,
    confidence: decision.confidence,
    reason_codes: decision.reasonCodes,
    _safety_flags: flags,
  };
}

function run(raw) {
  let input;
  try {
    input = JSON.parse(raw);
  } catch (e) {
    console.error('Invalid JSON input:', e.message);
    process.exit(2);
  }
  try {
    console.log(JSON.stringify(analyze(input), null, 2));
  } catch (e) {
    // The engine should never throw; surface it loudly if it does.
    console.error('ENGINE THREW:', e && e.stack ? e.stack : String(e));
    process.exit(1);
  }
}

const arg = process.argv[2];
if (arg) {
  run(arg);
} else {
  let data = '';
  process.stdin.on('data', (c) => (data += c));
  process.stdin.on('end', () => run(data));
}
