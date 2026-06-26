/**
 * severity-scorer — assign `severity` from risk/impact type (§10), NOT raw amount.
 * Amount is only a secondary bump (Sample 09 is 15k but `medium`; Sample 03 is
 * 1.2k but `high`).
 */
import type { CaseType, EvidenceVerdict, Severity } from '../../common/constants/taxonomy';

/** Above this BDT amount a `medium` case may bump to `high`. Set above Sample 09 (15k). */
const HIGH_AMOUNT_BUMP_THRESHOLD = 100_000;

export function scoreSeverity(
  caseType: CaseType,
  verdict: EvidenceVerdict,
  relevantTransactionId: string | null,
  amount: number | null,
): Severity {
  let severity: Severity;

  switch (caseType) {
    case 'phishing_or_social_engineering':
      severity = 'critical';
      break;
    case 'duplicate_payment':
    case 'agent_cash_in_issue':
    case 'payment_failed':
      severity = 'high';
      break;
    case 'merchant_settlement_delay':
      severity = 'medium';
      break;
    case 'wrong_transfer':
      // Contested-but-patterned (inconsistent) or unidentified (ambiguous) → medium;
      // a cleanly identified wrong transfer is confirmed money-at-risk → high.
      severity =
        verdict === 'inconsistent' || relevantTransactionId === null ? 'medium' : 'high';
      break;
    case 'refund_request':
    case 'other':
    default:
      severity = 'low';
      break;
  }

  // Secondary bump: a very large amount may raise medium→high. Never touches
  // critical (fraud) and never lowers anything.
  if (severity === 'medium' && amount != null && amount >= HIGH_AMOUNT_BUMP_THRESHOLD) {
    severity = 'high';
  }

  return severity;
}
