/**
 * case-classifier — assign `case_type` via a SAFETY-FIRST priority order (§9).
 * First strong match wins, evaluated top-down so fraud is never misrouted.
 */
import type { CaseType, UserType } from '../../common/constants/taxonomy';
import type { MatchResult, Signals } from '../types';
import {
  hasAny,
  CREDENTIAL_TERMS,
  PHISHING_CONTEXT_TERMS,
  PHISHING_REQUEST_TERMS,
  ACCOUNT_TAKEOVER_TERMS,
  WRONG_TRANSFER_STRONG_TERMS,
  REFUND_TERMS,
  AGENT_TERMS,
  CASH_IN_TERMS,
  SETTLEMENT_TERMS,
  FAILED_TERMS,
  DEDUCTED_TERMS,
  NOT_RECEIVED_TERMS,
  TYPE_HINT_KEYWORDS,
} from './keyword-dictionary';

const IMPERSONATION_TERMS = [
  'claiming to be', 'claim to be', 'claims to be', 'impersonat', 'pretend',
  'fake', 'ভুয়া', 'প্রতারক', 'নিজেকে', 'পরিচয় দিয়ে',
];
const CHANNEL_TERMS = [
  'call', 'called', 'calling', 'sms', 'text message', 'link', 'message',
  'ফোন', 'কল', 'এসএমএস', 'লিংক', 'বার্তা',
];
const SCAM_TERMS = ['phishing', 'scam', 'fraud', 'প্রতারণা', 'ফিশিং', 'জালিয়াতি'];
const BLOCK_THREAT_TERMS = [
  'blocked if', 'will be blocked', 'account will be', 'be suspended', 'suspend',
  'ব্লক', 'বন্ধ করে', 'বন্ধ হয়ে',
];
const REVERSE_INTENT_TERMS = [
  'reverse', 'get my money back', 'money back', 'refund', 'return my money',
  'ফেরত', 'রিভার্স', 'টাকা ফেরত',
];

function isPhishing(s: Signals): boolean {
  const t = s.text;
  const credential = hasAny(t, CREDENTIAL_TERMS);
  const context = hasAny(t, PHISHING_CONTEXT_TERMS);
  const request = hasAny(t, PHISHING_REQUEST_TERMS);
  const impersonation = hasAny(t, IMPERSONATION_TERMS);
  const channel = hasAny(t, CHANNEL_TERMS);
  const scam = hasAny(t, SCAM_TERMS);
  const blockThreat = hasAny(t, BLOCK_THREAT_TERMS);

  // Someone is asking the customer for credentials, or an impersonation/scam over
  // a channel, or a reported account takeover / unauthorized access.
  return (
    (credential && (context || request)) ||
    (impersonation && channel) ||
    (scam && channel) ||
    (blockThreat && (credential || request)) ||
    hasAny(t, ACCOUNT_TAKEOVER_TERMS)
  );
}

function isDuplicate(s: Signals, m: MatchResult): boolean {
  return s.duplicateKeyword || m.note === 'duplicate_cluster';
}

function isAgentCashIn(s: Signals, m: MatchResult): boolean {
  const t = s.text;
  const agent = hasAny(t, AGENT_TERMS);
  const cashIn = hasAny(t, CASH_IN_TERMS);
  const matchedCashIn = m.matched?.type === 'cash_in';
  const matchedAgentCp = !!m.matched?.counterparty?.toUpperCase().startsWith('AGENT-');
  return (agent || matchedAgentCp) && (cashIn || matchedCashIn);
}

function isMerchantSettlement(s: Signals, m: MatchResult, userType: UserType): boolean {
  const t = s.text;
  const settlement = hasAny(t, SETTLEMENT_TERMS);
  const matchedSettlement = m.matched?.type === 'settlement';
  const merchantNotReceived = userType === 'merchant' && hasAny(t, NOT_RECEIVED_TERMS);
  return settlement || matchedSettlement || merchantNotReceived;
}

function isPaymentFailed(s: Signals, m: MatchResult): boolean {
  const t = s.text;
  const failed = hasAny(t, FAILED_TERMS);
  const deducted = hasAny(t, DEDUCTED_TERMS);
  const paymentContext =
    hasAny(t, TYPE_HINT_KEYWORDS.payment) || m.matched?.type === 'payment';
  const matchedFailedPayment =
    m.matched?.status === 'failed' && m.matched?.type === 'payment';
  return matchedFailedPayment || (failed && (deducted || paymentContext));
}

function isWrongTransfer(s: Signals, m: MatchResult): boolean {
  const t = s.text;
  const strong = hasAny(t, WRONG_TRANSFER_STRONG_TERMS);
  const transferHint = s.typeHints.includes('transfer') || m.matched?.type === 'transfer';
  const notReceived = hasAny(t, NOT_RECEIVED_TERMS);
  const reverseIntent = hasAny(t, REVERSE_INTENT_TERMS);
  return strong || (transferHint && (notReceived || reverseIntent));
}

function isRefundRequest(s: Signals): boolean {
  return hasAny(s.text, REFUND_TERMS);
}

/** Classify in strict priority order; the first match wins. */
export function classifyCase(s: Signals, m: MatchResult, userType: UserType): CaseType {
  if (isPhishing(s)) return 'phishing_or_social_engineering';
  if (isDuplicate(s, m)) return 'duplicate_payment';
  if (isAgentCashIn(s, m)) return 'agent_cash_in_issue';
  if (isMerchantSettlement(s, m, userType)) return 'merchant_settlement_delay';
  if (isPaymentFailed(s, m)) return 'payment_failed';
  if (isWrongTransfer(s, m)) return 'wrong_transfer';
  if (isRefundRequest(s)) return 'refund_request';
  return 'other';
}
