/**
 * English customer-reply templates, keyed by case_type (§14.3).
 * Each branch (1) acknowledges the txn if known, (2) states the safe next step,
 * (3) uses the safe financial-outcome phrasing where money is involved, and
 * (4) appends the credential-protection warning (merchant-settlement B2B excepted).
 */
import type { ReplyContext } from './context';
import { SAFE_PHRASES, TEAM_NAMES } from './safe-phrases';

const P = SAFE_PHRASES.en;

const amountPhrase = (amount: number | null): string =>
  amount != null ? ` of ${amount} BDT` : '';

export function buildCustomerReplyEn(ctx: ReplyContext): string {
  const team = TEAM_NAMES[ctx.department].en;
  const cred = P.credentialWarning;

  switch (ctx.caseType) {
    case 'phishing_or_social_engineering':
      return `Thank you for reaching out before sharing any information. ${P.phishingReassurance}`;

    case 'wrong_transfer':
      if (ctx.txnId) {
        return `We have noted your concern about transaction ${ctx.txnId}. ${cred} Our ${team} will review the case carefully and contact you ${P.officialChannels}.`;
      }
      return ctx.ambiguous
        ? `${P.thanks} We see multiple transactions${amountPhrase(ctx.amount)} that could match. Could you share the recipient's number so we can identify the right transaction? ${cred}`
        : `${P.thanks} To look into this, could you share the recipient's number and the amount${ctx.amount != null ? '' : ' involved'} so we can identify the right transaction? ${cred}`;

    case 'payment_failed':
      return ctx.txnId
        ? `We have noted that transaction ${ctx.txnId} may have caused an unexpected balance deduction. Our ${team} will review the case and ${P.safeFinancialOutcome}. ${cred}`
        : `We have noted your reported failed payment that may have caused an unexpected balance deduction. Our ${team} will review the case and ${P.safeFinancialOutcome}. ${cred}`;

    case 'duplicate_payment':
      return ctx.txnId
        ? `We have noted the possible duplicate payment for transaction ${ctx.txnId}. Our ${team} will verify with the biller and ${P.safeFinancialOutcome}. ${cred}`
        : `We have noted your reported duplicate payment. Our ${team} will verify with the biller and ${P.safeFinancialOutcome}. ${cred}`;

    case 'agent_cash_in_issue':
      return ctx.txnId
        ? `We have noted your concern about transaction ${ctx.txnId}. Our ${team} will verify it promptly and update you ${P.officialChannels}. ${cred}`
        : `We have noted your concern about the reported agent cash-in. Our ${team} will verify it promptly and update you ${P.officialChannels}. ${cred}`;

    case 'merchant_settlement_delay': {
      const base = ctx.txnId
        ? `We have noted your concern about settlement ${ctx.txnId}. Our ${team} will check the batch status and update you on the expected settlement time ${P.officialChannels}.`
        : `We have noted your concern about the reported settlement delay. Our ${team} will check the batch status and update you on the expected settlement time ${P.officialChannels}.`;
      // B2B settlement context: the PIN/OTP warning may be omitted (Sample 09).
      return ctx.userType === 'merchant' ? base : `${base} ${cred}`;
    }

    case 'refund_request':
      return `${P.thanks} ${P.merchantPolicyRefund} If you need help reaching them, please reply and we will guide you. ${cred}`;

    case 'other':
    default:
      return `${P.thanks} To help you faster, please share the transaction ID, the amount involved, and a short description of what went wrong. ${cred}`;
  }
}
