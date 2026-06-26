import type {
  CaseType,
  Department,
  EvidenceVerdict,
  Severity,
} from '../../common/constants/taxonomy';

/**
 * Response body for `POST /analyze-ticket` (§5).
 *
 * This is a plain serialisable shape (not a validated input), so it's an
 * interface — the field order here is the wire order. The two optional fields
 * (`confidence`, `reason_codes`) are ALWAYS emitted (§5.1: "free points").
 */
export interface AnalyzeTicketResponseDto {
  ticket_id: string;
  relevant_transaction_id: string | null;
  evidence_verdict: EvidenceVerdict;
  case_type: CaseType;
  severity: Severity;
  department: Department;
  agent_summary: string;
  recommended_next_action: string;
  customer_reply: string;
  human_review_required: boolean;
  confidence?: number;
  reason_codes?: string[];
}
