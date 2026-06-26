/**
 * Internal reasoning types — the shared vocabulary of the deterministic engine.
 * Kept separate from the DTOs so the pipeline reasons over normalised values
 * and never touches raw request shapes directly.
 */
import type {
  CaseType,
  Department,
  EvidenceVerdict,
  Language,
  Severity,
  TransactionType,
  UserType,
} from '../common/constants/taxonomy';
import { TRANSACTION_TYPES, TRANSACTION_STATUSES } from '../common/constants/taxonomy';
import { normalizePhone } from '../common/utils/phone-extractor';
import type { TimeHint } from '../common/utils/time-extractor';

/** A defensively-normalised transaction-history entry. */
export interface Txn {
  transactionId: string | null;
  /** Epoch ms parsed from the ISO timestamp, or null if unparseable. */
  timestampMs: number | null;
  type: string | null;
  amount: number | null;
  counterparty: string | null;
  /** Counterparty normalised to `01XXXXXXXXX` when it is a phone, else null. */
  counterpartyPhone: string | null;
  status: string | null;
}

/** Signals extracted from the complaint text. */
export interface Signals {
  /** The normalised complaint text (lowercased, Bangla digits folded). */
  text: string;
  amounts: number[];
  phones: string[];
  counterpartyIds: string[];
  typeHints: TransactionType[];
  time: TimeHint;
  explicitTxnId: string | null;
  /** Complaint explicitly alleges a double/duplicate charge. */
  duplicateKeyword: boolean;
}

/** Result of matching the complaint against transaction history. */
export interface MatchResult {
  transactionId: string | null;
  matched: Txn | null;
  topScore: number;
  runnerUpScore: number;
  ambiguous: boolean;
  /** Transactions forming a detected duplicate cluster (same amount+counterparty, near-simultaneous). */
  duplicateCluster: Txn[] | null;
  /** How the matched counterparty appears elsewhere in history (established-recipient signal). */
  sameCounterpartyTransferCount: number;
  note: string;
}

/** The complete internal decision the response + reply are built from. */
export interface Decision {
  ticketId: string;
  language: Language;
  userType: UserType;
  signals: Signals;
  txns: Txn[];
  match: MatchResult;
  relevantTransactionId: string | null;
  evidenceVerdict: EvidenceVerdict;
  caseType: CaseType;
  severity: Severity;
  department: Department;
  humanReviewRequired: boolean;
  confidence: number;
  reasonCodes: string[];
}

const isTransactionType = (v: string): v is TransactionType =>
  (TRANSACTION_TYPES as readonly string[]).includes(v);

const isTransactionStatus = (v: string): boolean =>
  (TRANSACTION_STATUSES as readonly string[]).includes(v);

/**
 * Defensively coerce one raw history entry into a normalised `Txn`.
 * Tolerates missing/odd fields (string amounts, unknown enum values, etc.) so
 * weird hidden-case input never throws.
 */
export function toTxn(raw: unknown): Txn | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;

  const transactionId =
    typeof r.transaction_id === 'string' && r.transaction_id.trim()
      ? r.transaction_id.trim()
      : null;

  let amount: number | null = null;
  if (typeof r.amount === 'number' && Number.isFinite(r.amount)) amount = r.amount;
  else if (typeof r.amount === 'string') {
    const n = Number.parseFloat(r.amount.replace(/,/g, ''));
    if (Number.isFinite(n)) amount = n;
  }

  let timestampMs: number | null = null;
  if (typeof r.timestamp === 'string') {
    const t = Date.parse(r.timestamp);
    if (Number.isFinite(t)) timestampMs = t;
  }

  const type =
    typeof r.type === 'string' && isTransactionType(r.type) ? r.type : null;
  const status =
    typeof r.status === 'string' && isTransactionStatus(r.status) ? r.status : null;
  const counterparty =
    typeof r.counterparty === 'string' && r.counterparty.trim()
      ? r.counterparty.trim()
      : null;

  return {
    transactionId,
    timestampMs,
    type,
    amount,
    counterparty,
    counterpartyPhone: counterparty ? normalizePhone(counterparty) : null,
    status,
  };
}

/** Normalise the whole history array, dropping unusable entries. */
export function toTxns(history: unknown): Txn[] {
  if (!Array.isArray(history)) return [];
  const out: Txn[] = [];
  for (const entry of history) {
    const t = toTxn(entry);
    if (t) out.push(t);
  }
  return out;
}
