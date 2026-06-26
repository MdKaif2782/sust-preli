/**
 * department-router — map the decision to a routing `department` (§11 / §6.1).
 */
import type {
  CaseType,
  Department,
  EvidenceVerdict,
  Severity,
} from '../../common/constants/taxonomy';
import { CASE_TYPE_TO_DEPARTMENT } from '../../common/constants/taxonomy';

export function routeDepartment(
  caseType: CaseType,
  severity: Severity,
  verdict: EvidenceVerdict,
): Department {
  // Strong fraud signal → fraud_risk regardless of surface case_type.
  if (caseType === 'phishing_or_social_engineering' || severity === 'critical') {
    return 'fraud_risk';
  }

  // Refund nuance: change-of-mind / low → customer_support;
  // contested service failure → dispute_resolution.
  if (caseType === 'refund_request') {
    return severity === 'high' || verdict === 'inconsistent'
      ? 'dispute_resolution'
      : 'customer_support';
  }

  return CASE_TYPE_TO_DEPARTMENT[caseType];
}
