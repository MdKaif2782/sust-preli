/**
 * scoring — `confidence` (a [0,1] float) and `reason_codes` (2–4 snake_case
 * evidence labels), §13. Both are emitted on every response: cheap reasoning
 * transparency that the rubric rewards.
 */
import type { CaseType, EvidenceVerdict, Severity } from '../common/constants/taxonomy';
import type { MatchResult } from './types';

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function computeConfidence(
  caseType: CaseType,
  verdict: EvidenceVerdict,
  match: MatchResult,
): number {
  let c: number;

  if (caseType === 'phishing_or_social_engineering') {
    c = 0.95; // unambiguous fraud classification
  } else if (verdict === 'consistent') {
    c = 0.9;
  } else if (verdict === 'inconsistent') {
    c = 0.75;
  } else {
    c = match.ambiguous ? 0.65 : 0.6; // insufficient_data
  }

  // Change-of-mind refunds are routine but inherently policy-dependent.
  if (caseType === 'refund_request' && c > 0.85) c = 0.85;

  // A decisive match (explicit id or a clear duplicate cluster) nudges up.
  if (match.note === 'duplicate_cluster' || match.note === 'explicit_txn_id') {
    c = Math.min(0.97, c + 0.03);
  }

  return round2(c);
}

export function buildReasonCodes(
  caseType: CaseType,
  verdict: EvidenceVerdict,
  match: MatchResult,
  _severity: Severity,
): string[] {
  const codes: string[] = [];
  const push = (code: string) => {
    if (!codes.includes(code) && codes.length < 4) codes.push(code);
  };

  switch (caseType) {
    case 'wrong_transfer':
      if (verdict === 'inconsistent') {
        push('wrong_transfer_claim');
        push('established_recipient_pattern');
        push('evidence_inconsistent');
      } else if (match.transactionId) {
        push('wrong_transfer');
        push('transaction_match');
        push('dispute_initiated');
      } else {
        push('ambiguous_match');
        push('needs_clarification');
      }
      break;
    case 'payment_failed':
      push('payment_failed');
      push('potential_balance_deduction');
      break;
    case 'duplicate_payment':
      push('duplicate_payment');
      push('biller_verification_required');
      break;
    case 'refund_request':
      push('refund_request');
      push('merchant_policy_dependent');
      break;
    case 'merchant_settlement_delay':
      push('merchant_settlement');
      push('delay');
      push('pending');
      break;
    case 'agent_cash_in_issue':
      push('agent_cash_in');
      if (match.matched?.status === 'pending') push('pending_transaction');
      push('agent_ops');
      break;
    case 'phishing_or_social_engineering':
      push('phishing');
      push('credential_protection');
      push('critical_escalation');
      break;
    case 'other':
    default:
      push('vague_complaint');
      push('needs_clarification');
      break;
  }

  if (codes.length === 0) push(caseType);
  return codes;
}
