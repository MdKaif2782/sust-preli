/**
 * ReplyService — builds the three text fields from a Decision (§14).
 *  - agent_summary & recommended_next_action: English, internal, operational.
 *  - customer_reply: mirrors the input language, from safe templates.
 * Template-driven so safety is structural; the safety filter is a backstop.
 */
import { Injectable } from '@nestjs/common';
import type { Decision } from '../reasoning/types';
import type { ReplyContext } from './templates/context';
import { buildCustomerReplyEn } from './templates/customer-reply.en';
import { buildCustomerReplyBn } from './templates/customer-reply.bn';

export interface ReplyTexts {
  agent_summary: string;
  recommended_next_action: string;
  customer_reply: string;
}

const amt = (n: number | null): string => (n != null ? `${n} BDT` : 'an amount');
const cp = (c: string | null): string => c ?? 'the recipient';
const txn = (id: string | null): string => id ?? 'the transaction';

@Injectable()
export class ReplyService {
  build(decision: Decision): ReplyTexts {
    const ctx = this.toContext(decision);
    return {
      agent_summary: this.buildAgentSummary(decision, ctx),
      recommended_next_action: this.buildRecommendedAction(decision, ctx),
      customer_reply:
        decision.language === 'bn' || decision.language === 'mixed'
          ? buildCustomerReplyBn(ctx)
          : buildCustomerReplyEn(ctx),
    };
  }

  private toContext(d: Decision): ReplyContext {
    let duplicateIds: [string, string] | null = null;
    const cluster = d.match.duplicateCluster;
    if (cluster && cluster.length >= 2) {
      const sorted = [...cluster].sort(
        (a, b) => (a.timestampMs ?? 0) - (b.timestampMs ?? 0),
      );
      const earlier = sorted[0].transactionId;
      const later = sorted[sorted.length - 1].transactionId;
      if (earlier && later) duplicateIds = [earlier, later];
    }
    return {
      caseType: d.caseType,
      verdict: d.evidenceVerdict,
      department: d.department,
      userType: d.userType,
      txnId: d.relevantTransactionId,
      amount: d.match.matched?.amount ?? d.signals.amounts[0] ?? null,
      counterparty: d.match.matched?.counterparty ?? null,
      status: d.match.matched?.status ?? null,
      // True ONLY when several transactions plausibly matched — not for empty/
      // vague history (where no candidate exists). Keeps "we see multiple
      // transactions" phrasing honest.
      ambiguous: d.match.ambiguous,
      duplicateIds,
      sameCounterpartyTransferCount: d.match.sameCounterpartyTransferCount,
    };
  }

  /** 1–2 sentence English internal summary (§14.1). */
  private buildAgentSummary(d: Decision, ctx: ReplyContext): string {
    const a = amt(ctx.amount);
    switch (ctx.caseType) {
      case 'phishing_or_social_engineering':
        return `Customer reports an unsolicited contact claiming to be from the company and requesting credentials (e.g. OTP/PIN). Likely a social engineering attempt; no transaction to verify.`;
      case 'wrong_transfer':
        if (d.evidenceVerdict === 'inconsistent') {
          return `Customer claims ${txn(ctx.txnId)} (${a} to ${cp(ctx.counterparty)}) was a wrong transfer, but history shows ${ctx.sameCounterpartyTransferCount} prior transfer(s) to the same counterparty, suggesting an established recipient.`;
        }
        if (ctx.txnId) {
          return `Customer reports sending ${a} via ${ctx.txnId} to ${cp(ctx.counterparty)}, which they now believe was the wrong recipient.`;
        }
        return ctx.ambiguous
          ? `Customer reports a transfer of ${a} that the intended recipient did not receive, but multiple transactions plausibly match; the specific transaction cannot be determined without more detail.`
          : `Customer reports a transfer of ${a} that the intended recipient did not receive, but no matching transaction could be identified from the available history.`;
      case 'payment_failed':
        return `Customer attempted a ${a} payment (${txn(ctx.txnId)}) which failed but reports the balance was deducted. Requires payments operations investigation.`;
      case 'duplicate_payment': {
        const ids = ctx.duplicateIds ? ` (${ctx.duplicateIds[0]} and ${ctx.duplicateIds[1]})` : '';
        return `Customer reports a duplicate payment of ${a} to ${cp(ctx.counterparty)}. Two near-identical transactions were found${ids}; the later one (${txn(ctx.txnId)}) is the likely duplicate.`;
      }
      case 'refund_request':
        return `Customer requests a refund of ${a} for ${txn(ctx.txnId)} (merchant payment) due to change of mind. Not a service failure.`;
      case 'merchant_settlement_delay':
        return `Merchant reports a ${a} settlement (${txn(ctx.txnId)}) is delayed beyond the expected window. Settlement status is ${ctx.status ?? 'pending'}.`;
      case 'agent_cash_in_issue':
        return `Customer reports a ${a} cash-in via ${cp(ctx.counterparty)} (${txn(ctx.txnId)}) not reflected in balance. Transaction status is ${ctx.status ?? 'pending'}.`;
      case 'other':
      default:
        return `Customer reports a vague concern without specifying a transaction, amount, or clear issue. Insufficient detail to identify a relevant transaction.`;
    }
  }

  /** 1 sentence English internal operational action (§14.1). */
  private buildRecommendedAction(d: Decision, ctx: ReplyContext): string {
    switch (ctx.caseType) {
      case 'phishing_or_social_engineering':
        return `Escalate to the fraud risk team immediately, confirm to the customer that the company never asks for OTP, and log the reported contact for fraud pattern analysis.`;
      case 'wrong_transfer':
        if (d.evidenceVerdict === 'inconsistent') {
          return `Flag for human review and verify with the customer whether this was genuinely a wrong transfer given the established transaction pattern with this recipient.`;
        }
        if (ctx.txnId) {
          return `Verify ${ctx.txnId} details with the customer and initiate the wrong-transfer dispute workflow per policy.`;
        }
        return `Ask the customer for the recipient's number to identify the correct transaction; do not initiate a dispute until the transaction is confirmed.`;
      case 'payment_failed':
        return `Investigate ${txn(ctx.txnId)} ledger status; if balance was deducted on a failed payment, initiate the automatic reversal flow within standard SLA.`;
      case 'duplicate_payment':
        return `Verify the duplicate with payments operations; if the biller confirms a single payment, initiate reversal of ${txn(ctx.txnId)}.`;
      case 'refund_request':
        return `Inform the customer that refund eligibility depends on the merchant's own policy and guide them to contact the merchant directly.`;
      case 'merchant_settlement_delay':
        return `Route to merchant operations to verify the settlement batch status and communicate a revised ETA to the merchant if it is delayed.`;
      case 'agent_cash_in_issue':
        return `Investigate ${txn(ctx.txnId)} pending status with agent operations and resolve within the standard cash-in SLA.`;
      case 'other':
      default:
        return `Reply to the customer requesting specific details: which transaction, what amount, what went wrong, and the approximate time.`;
    }
  }
}
