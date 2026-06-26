/**
 * escalation — decide `human_review_required` (§12).
 *
 * NOT a simple "severity high → true". We escalate genuine disputes/fraud/
 * verification, but NOT routine, policy-dependent, or clarification-pending
 * cases. Notably: payment_failed (auto-reversal SLA) and an ambiguous wrong
 * transfer with no identified transaction are both `false`.
 */
import type { CaseType, Severity } from '../../common/constants/taxonomy';

const DISPUTE_CASE_TYPES: ReadonlySet<CaseType> = new Set<CaseType>([
  'wrong_transfer',
  'duplicate_payment',
  'agent_cash_in_issue',
]);

export function requiresHumanReview(
  caseType: CaseType,
  severity: Severity,
  relevantTransactionId: string | null,
): boolean {
  // Fraud / phishing / critical always escalates.
  if (caseType === 'phishing_or_social_engineering' || severity === 'critical') return true;

  // A real, identified dispute/verification (a specific transaction exists).
  if (DISPUTE_CASE_TYPES.has(caseType) && relevantTransactionId !== null) return true;

  // Everything else: routine, policy-dependent, or pending clarification.
  return false;
}
