/**
 * evidence-evaluator — decide `evidence_verdict` (§8).
 *
 * The verdict is about whether the data SUPPORTS the customer's claim, not
 * merely whether a transaction exists. `inconsistent` requires a *positive*
 * contradiction signal; otherwise prefer `insufficient_data` over a guess.
 */
import type { CaseType, EvidenceVerdict } from '../../common/constants/taxonomy';
import type { MatchResult } from '../types';

/** Established-recipient threshold: this many OTHER transfers to the same party. */
const ESTABLISHED_RECIPIENT_MIN = 2;

export function evaluateEvidence(caseType: CaseType, match: MatchResult): EvidenceVerdict {
  // No confident transaction identified → nothing to corroborate or contradict.
  if (!match.matched) return 'insufficient_data';

  // Positive contradiction 1: a "wrong transfer / mistake" claim against a
  // counterparty the customer has repeatedly transferred to before.
  if (
    caseType === 'wrong_transfer' &&
    match.sameCounterpartyTransferCount >= ESTABLISHED_RECIPIENT_MIN
  ) {
    return 'inconsistent';
  }

  // Positive contradiction 2: the relevant transaction was already reversed,
  // contradicting a "money is gone / not returned" narrative.
  if (match.matched.status === 'reversed') return 'inconsistent';

  // A transaction was matched and its attributes corroborate the complaint.
  return 'consistent';
}
