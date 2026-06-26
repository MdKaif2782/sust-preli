import type {
  CaseType,
  Department,
  EvidenceVerdict,
  UserType,
} from '../../common/constants/taxonomy';

/**
 * The slim, pre-resolved view of a Decision that the reply templates render.
 * Templates are pure functions of this context — no access to raw input — so
 * customer-facing text is safe by construction.
 */
export interface ReplyContext {
  caseType: CaseType;
  verdict: EvidenceVerdict;
  department: Department;
  userType: UserType;
  /** Relevant transaction id, or null when none was confidently matched. */
  txnId: string | null;
  /** Amount of the matched transaction (or salient complaint amount), if any. */
  amount: number | null;
  /** Raw counterparty of the matched transaction, if any. */
  counterparty: string | null;
  /** Status of the matched transaction, if any. */
  status: string | null;
  /** True when several transactions plausibly matched (ask-to-clarify path). */
  ambiguous: boolean;
  /** The two ids of a detected duplicate cluster (earlier, later), if any. */
  duplicateIds: [string, string] | null;
  /** Count of prior transfers to the same counterparty (established-recipient). */
  sameCounterpartyTransferCount: number;
}
