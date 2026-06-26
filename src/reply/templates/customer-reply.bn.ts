/**
 * Bangla customer-reply templates, keyed by case_type (§14.3).
 * Mirrors customer-reply.en.ts. The agent_cash_in_issue branch reproduces the
 * Sample 07 reference reply verbatim.
 */
import type { ReplyContext } from './context';
import { SAFE_PHRASES, TEAM_NAMES } from './safe-phrases';

const P = SAFE_PHRASES.bn;

const amountPhrase = (amount: number | null): string =>
  amount != null ? ` ${amount} টাকার` : '';

export function buildCustomerReplyBn(ctx: ReplyContext): string {
  const team = TEAM_NAMES[ctx.department].bn;
  const cred = P.credentialWarning;

  switch (ctx.caseType) {
    case 'phishing_or_social_engineering':
      return `কোনো তথ্য শেয়ার করার আগে যোগাযোগ করার জন্য ধন্যবাদ। ${P.phishingReassurance}`;

    case 'wrong_transfer':
      if (ctx.txnId) {
        return `আপনার লেনদেন ${ctx.txnId} এর বিষয়ে আমরা অবগত হয়েছি। আমাদের ${team} বিষয়টি যত্নসহকারে যাচাই করবে এবং ${P.officialChannels} আপনার সাথে যোগাযোগ করবে। ${cred}`;
      }
      return ctx.ambiguous
        ? `${P.thanks} মিল হতে পারে এমন${amountPhrase(ctx.amount)} একাধিক লেনদেন দেখা যাচ্ছে। সঠিক লেনদেনটি শনাক্ত করতে অনুগ্রহ করে প্রাপকের নম্বরটি জানান। ${cred}`
        : `${P.thanks} বিষয়টি দেখতে অনুগ্রহ করে প্রাপকের নম্বর এবং সংশ্লিষ্ট পরিমাণ জানান, যাতে আমরা সঠিক লেনদেনটি শনাক্ত করতে পারি। ${cred}`;

    case 'payment_failed':
      return ctx.txnId
        ? `আপনার লেনদেন ${ctx.txnId} এর কারণে অপ্রত্যাশিত ব্যালেন্স কর্তন হতে পারে বলে আমরা অবগত হয়েছি। আমাদের ${team} বিষয়টি যাচাই করবে এবং ${P.safeFinancialOutcome}। ${cred}`
        : `আপনার রিপোর্ট করা ব্যর্থ পেমেন্টের কারণে অপ্রত্যাশিত ব্যালেন্স কর্তন হতে পারে বলে আমরা অবগত হয়েছি। আমাদের ${team} বিষয়টি যাচাই করবে এবং ${P.safeFinancialOutcome}। ${cred}`;

    case 'duplicate_payment':
      return ctx.txnId
        ? `সম্ভাব্য দ্বৈত পেমেন্ট (লেনদেন ${ctx.txnId}) এর বিষয়ে আমরা অবগত হয়েছি। আমাদের ${team} বিলারের সাথে যাচাই করবে এবং ${P.safeFinancialOutcome}। ${cred}`
        : `আপনার রিপোর্ট করা সম্ভাব্য দ্বৈত পেমেন্টের বিষয়ে আমরা অবগত হয়েছি। আমাদের ${team} বিলারের সাথে যাচাই করবে এবং ${P.safeFinancialOutcome}। ${cred}`;

    case 'agent_cash_in_issue':
      return ctx.txnId
        ? `আপনার লেনদেন ${ctx.txnId} এর বিষয়ে আমরা অবগত হয়েছি। আমাদের ${team} এটি দ্রুত যাচাই করবে এবং অফিসিয়াল চ্যানেলে আপনাকে জানাবে। ${cred}`
        : `আপনার রিপোর্ট করা এজেন্ট ক্যাশ-ইন এর বিষয়ে আমরা অবগত হয়েছি। আমাদের ${team} এটি দ্রুত যাচাই করবে এবং অফিসিয়াল চ্যানেলে আপনাকে জানাবে। ${cred}`;

    case 'merchant_settlement_delay': {
      const base = ctx.txnId
        ? `আপনার সেটেলমেন্ট ${ctx.txnId} এর বিষয়ে আমরা অবগত হয়েছি। আমাদের ${team} ব্যাচের অবস্থা যাচাই করবে এবং প্রত্যাশিত সেটেলমেন্ট সময় সম্পর্কে ${P.officialChannels} আপনাকে জানাবে।`
        : `আপনার রিপোর্ট করা সেটেলমেন্ট বিলম্বের বিষয়ে আমরা অবগত হয়েছি। আমাদের ${team} ব্যাচের অবস্থা যাচাই করবে এবং প্রত্যাশিত সেটেলমেন্ট সময় সম্পর্কে ${P.officialChannels} আপনাকে জানাবে।`;
      return ctx.userType === 'merchant' ? base : `${base} ${cred}`;
    }

    case 'refund_request':
      return `${P.thanks} ${P.merchantPolicyRefund} তাদের সাথে যোগাযোগে সহায়তা প্রয়োজন হলে অনুগ্রহ করে রিপ্লাই দিন, আমরা সাহায্য করব। ${cred}`;

    case 'other':
    default:
      return `${P.thanks} দ্রুত সাহায্যের জন্য অনুগ্রহ করে লেনদেন আইডি, সংশ্লিষ্ট পরিমাণ এবং কী সমস্যা হয়েছে তা সংক্ষেপে জানান। ${cred}`;
  }
}
