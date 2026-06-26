/**
 * CANONICAL TAXONOMY — single source of truth for every enum in the contract.
 *
 * Spellings are copied verbatim from the problem statement and the sample-pack
 * `_meta.allowed_enums`. Any deviation (casing, plural, hyphen) is scored as a
 * schema violation, so DTO validators and TS types are DERIVED from these
 * `as const` arrays — never re-typed by hand.
 */

export const LANGUAGES = ['en', 'bn', 'mixed'] as const;
export type Language = (typeof LANGUAGES)[number];

export const CHANNELS = [
  'in_app_chat',
  'call_center',
  'email',
  'merchant_portal',
  'field_agent',
] as const;
export type Channel = (typeof CHANNELS)[number];

export const USER_TYPES = ['customer', 'merchant', 'agent', 'unknown'] as const;
export type UserType = (typeof USER_TYPES)[number];

export const TRANSACTION_TYPES = [
  'transfer',
  'payment',
  'cash_in',
  'cash_out',
  'settlement',
  'refund',
] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const TRANSACTION_STATUSES = [
  'completed',
  'failed',
  'pending',
  'reversed',
] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const EVIDENCE_VERDICTS = [
  'consistent',
  'inconsistent',
  'insufficient_data',
] as const;
export type EvidenceVerdict = (typeof EVIDENCE_VERDICTS)[number];

export const SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
export type Severity = (typeof SEVERITIES)[number];

export const CASE_TYPES = [
  'wrong_transfer',
  'payment_failed',
  'refund_request',
  'duplicate_payment',
  'merchant_settlement_delay',
  'agent_cash_in_issue',
  'phishing_or_social_engineering',
  'other',
] as const;
export type CaseType = (typeof CASE_TYPES)[number];

export const DEPARTMENTS = [
  'customer_support',
  'dispute_resolution',
  'payments_ops',
  'merchant_operations',
  'agent_operations',
  'fraud_risk',
] as const;
export type Department = (typeof DEPARTMENTS)[number];

/**
 * §6.1 — case_type → default department.
 * `refund_request` is intentionally mapped to its low-severity default
 * (customer_support); the department-router overrides it to dispute_resolution
 * for contested service failures.
 */
export const CASE_TYPE_TO_DEPARTMENT: Record<CaseType, Department> = {
  wrong_transfer: 'dispute_resolution',
  payment_failed: 'payments_ops',
  duplicate_payment: 'payments_ops',
  refund_request: 'customer_support',
  merchant_settlement_delay: 'merchant_operations',
  agent_cash_in_issue: 'agent_operations',
  phishing_or_social_engineering: 'fraud_risk',
  other: 'customer_support',
};

/** Mutable-array helper for class-validator's `@IsIn(...)`. */
export const asMutable = <T>(arr: readonly T[]): T[] => [...arr];
