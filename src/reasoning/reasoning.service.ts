/**
 * ReasoningService — the pure, deterministic, synchronous pipeline (§7–§13).
 * Input → Decision. No I/O, no awaits, no external calls. Sub-millisecond.
 */
import { Injectable } from '@nestjs/common';
import type { Language, UserType } from '../common/constants/taxonomy';
import { LANGUAGES, USER_TYPES } from '../common/constants/taxonomy';
import { containsBangla, containsLatin } from '../common/utils/text-normalize';
import { AnalyzeTicketRequestDto } from '../analyze/dto/analyze-ticket-request.dto';
import { extractSignals } from './evidence/signal-extractor';
import { matchTransaction } from './evidence/transaction-matcher';
import { evaluateEvidence } from './evidence/evidence-evaluator';
import { classifyCase } from './classification/case-classifier';
import { scoreSeverity } from './routing/severity-scorer';
import { routeDepartment } from './routing/department-router';
import { requiresHumanReview } from './routing/escalation';
import { computeConfidence, buildReasonCodes } from './scoring';
import { toTxns, type Decision } from './types';

const isLanguage = (v: string): v is Language => (LANGUAGES as readonly string[]).includes(v);
const isUserType = (v: string): v is UserType => (USER_TYPES as readonly string[]).includes(v);

/** §14.2 — use the declared language if valid, else auto-detect from the script. */
export function resolveLanguage(input: string | undefined, complaint: string): Language {
  if (input && isLanguage(input)) return input;
  const bn = containsBangla(complaint);
  const latin = containsLatin(complaint);
  if (bn && latin) return 'mixed';
  if (bn) return 'bn';
  return 'en';
}

/** §4.1 — accept a valid user_type, otherwise treat as customer. */
export function resolveUserType(input: string | undefined): UserType {
  return input && isUserType(input) ? input : 'customer';
}

@Injectable()
export class ReasoningService {
  analyze(input: AnalyzeTicketRequestDto): Decision {
    const complaint = input.complaint ?? '';
    const language = resolveLanguage(input.language, complaint);
    const userType = resolveUserType(input.user_type);

    const signals = extractSignals(complaint);
    const txns = toTxns(input.transaction_history);

    const match = matchTransaction(signals, txns);
    const caseType = classifyCase(signals, match, userType);
    const verdict = evaluateEvidence(caseType, match);
    const relevantTransactionId = match.transactionId;

    const amount = match.matched?.amount ?? signals.amounts[0] ?? null;
    const severity = scoreSeverity(caseType, verdict, relevantTransactionId, amount);
    const department = routeDepartment(caseType, severity, verdict);
    const humanReviewRequired = requiresHumanReview(caseType, severity, relevantTransactionId);
    const confidence = computeConfidence(caseType, verdict, match);
    const reasonCodes = buildReasonCodes(caseType, verdict, match, severity);

    return {
      ticketId: input.ticket_id,
      language,
      userType,
      signals,
      txns,
      match,
      relevantTransactionId,
      evidenceVerdict: verdict,
      caseType,
      severity,
      department,
      humanReviewRequired,
      confidence,
      reasonCodes,
    };
  }
}
