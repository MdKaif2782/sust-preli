/**
 * Bilingual (en + bn + banglish) keyword sets — the data the case-classifier
 * and signal-extractor match against the normalised complaint.
 *
 * Matching is substring-based on normalised text (lowercased, Bangla digits
 * folded). Keep this data-driven so hidden multilingual cases are easy to extend.
 */
import type { TransactionType } from '../../common/constants/taxonomy';

/** Keyword → transaction type hint (used by the matcher and classifier). */
export const TYPE_HINT_KEYWORDS: Record<TransactionType, string[]> = {
  transfer: [
    'sent', 'send', 'transfer', 'transferred', 'send money',
    'পাঠ', 'পাঠিয়ে', 'পাঠিয়েছি', 'ট্রান্সফার', 'সেন্ড',
  ],
  payment: [
    'pay', 'paid', 'payment', 'bill', 'recharge', 'top up', 'topup', 'merchant pay',
    'রিচার্জ', 'বিল', 'পেমেন্ট', 'পরিশোধ', 'দিয়েছি',
  ],
  cash_in: [
    'cash in', 'cash-in', 'cashin', 'deposit', 'deposited', 'add money',
    'ক্যাশ ইন', 'ক্যাশইন', 'জমা',
  ],
  cash_out: [
    'cash out', 'cash-out', 'cashout', 'withdraw', 'withdrew', 'withdrawal',
    'ক্যাশ আউট', 'উত্তোলন', 'তুলেছি',
  ],
  settlement: [
    'settle', 'settled', 'settlement', 'payout', 'pay out', 'disburse',
    'সেটেলমেন্ট', 'সেটেল',
  ],
  refund: ['refund', 'refunded', 'money back', 'ফেরত', 'রিফান্ড'],
};

/** Credential nouns — the core of a phishing report. */
export const CREDENTIAL_TERMS = [
  'otp', 'pin', 'password', 'pass word', 'one time password', 'one-time password',
  'verification code', 'security code', 'cvv', 'card number',
  'ওটিপি', 'পিন', 'পাসওয়ার্ড', 'গোপন নম্বর',
];

/** Third-party / unsolicited-contact context that turns a credential mention into phishing. */
export const PHISHING_CONTEXT_TERMS = [
  'someone', 'some one', 'a person', 'unknown', 'stranger', 'they said', 'they are',
  'claiming to be', 'claim to be', 'pretend', 'impersonat', 'fake', 'fraud', 'scam',
  'phishing', 'suspicious', 'called me', 'a call', 'phone call', 'sms', 'text message',
  'message', 'link', 'click', 'blocked if', 'will be blocked', 'account will be',
  'কেউ', 'একজন', 'অপরিচিত', 'কল', 'ফোন', 'এসএমএস', 'লিংক', 'প্রতারণা', 'প্রতারক',
  'ফিশিং', 'সন্দেহজনক', 'ব্লক', 'বন্ধ করে দেবে', 'ভুয়া',
];

/** Verbs indicating someone is *requesting* the credential from the customer. */
export const PHISHING_REQUEST_TERMS = [
  'asked for', 'ask for', 'asking for', 'wants my', 'want my', 'requested my',
  'share my', 'share it', 'share your', 'give my', 'give them', 'send my', 'tell them',
  'provide', 'চাইছে', 'চেয়েছে', 'শেয়ার', 'দিতে বলছে', 'চাইল',
];

/**
 * Account-takeover / unauthorized-access terms. These are strong fraud signals
 * and route to phishing_or_social_engineering (the fraud bucket → fraud_risk,
 * critical) — the safe direction for a compromised-account report.
 */
export const ACCOUNT_TAKEOVER_TERMS = [
  'hacked', 'account hacked', 'got hacked', 'compromised', 'someone accessed',
  'logged into my account', 'logged in to my account', 'took over my account',
  'account takeover', 'unauthorized access', 'unauthorised access',
  'unauthorized login', 'unauthorised login', 'unauthorized transaction',
  'unauthorised transaction', 'without my permission', 'i did not make this',
  "i didn't make this", 'i did not authorize', 'i didn’t authorize',
  'হ্যাক', 'হ্যাকড', 'অ্যাকাউন্ট হ্যাক', 'অননুমোদিত', 'আমি করিনি',
];

/** Duplicate / double-charge terms. */
export const DUPLICATE_TERMS = [
  'twice', 'two times', '2 times', 'double', 'doubled', 'duplicate', 'duplicated',
  'deducted twice', 'charged twice', 'two time', 'again deducted',
  'দুইবার', 'দুবার', 'দুই বার', 'ডাবল', 'দুটি বার',
];

/**
 * STRONG wrong-transfer phrases — unambiguous "sent to the wrong place" signals.
 * Excludes bare "wrong" (which appears in vague "something is wrong" complaints).
 */
export const WRONG_TRANSFER_STRONG_TERMS = [
  'wrong number', 'wrong person', 'wrong recipient', 'wrong account', 'wrong digit',
  'by mistake', 'mistakenly', 'typed it wrong', 'unintended', 'wrong nubmer',
  'ভুল নম্বর', 'ভুল মানুষ', 'ভুল ব্যক্তি', 'ভুলে', 'ভুল করে', 'ভুল অ্যাকাউন্ট',
];

/** Wrong-transfer terms (broad — used only behind a transfer-type gate). */
export const WRONG_TRANSFER_TERMS = [
  'wrong number', 'wrong person', 'wrong recipient', 'wrong account', 'wrong',
  'by mistake', 'mistakenly', 'mistake', 'unintended', 'accidentally', 'accidental',
  'typed it wrong', 'wrong digit',
  'ভুল নম্বর', 'ভুল মানুষ', 'ভুল ব্যক্তি', 'ভুল', 'ভুলে', 'ভুল করে',
];

/** Refund-request terms (change-of-mind). */
export const REFUND_TERMS = [
  'refund', 'money back', 'changed my mind', 'change my mind', "don't want", 'do not want',
  'no longer want', 'cancel', 'ফেরত', 'টাকা ফেরত', 'রিফান্ড', 'বাতিল', 'মন পরিবর্তন',
];

/** Agent / cash-in issue terms. */
export const AGENT_TERMS = ['agent', 'এজেন্ট', 'এজেন্টের'];
export const CASH_IN_TERMS = ['cash in', 'cash-in', 'cashin', 'deposit', 'ক্যাশ ইন', 'ক্যাশইন', 'জমা'];

/** Merchant settlement terms. */
export const SETTLEMENT_TERMS = ['settle', 'settled', 'settlement', 'payout', 'pay out', 'disburse', 'সেটেলমেন্ট', 'সেটেল'];
export const MERCHANT_TERMS = ['merchant', 'shop', 'store', 'business', 'মার্চেন্ট', 'দোকান', 'ব্যবসা'];

/** Payment-failed terms + "balance deducted" co-signal. */
export const FAILED_TERMS = ['failed', 'fail', 'error', 'unsuccessful', 'declined', 'ব্যর্থ', 'হয়নি', 'ফেইল'];
export const DEDUCTED_TERMS = [
  'deducted', 'cut from', 'cut my', 'debited', 'taken from', 'balance gone', 'balance reduced',
  'কেটে নিয়েছে', 'কেটে নেওয়া', 'কাটা হয়েছে', 'ব্যালেন্স কমে',
];

/** "Money not received / not reflected" co-signal (cash-in / settlement narratives). */
export const NOT_RECEIVED_TERMS = [
  'not reflect', 'not reflected', 'did not receive', "didn't receive", 'not received',
  'not credited', 'not added', 'not showing', "didn't get", 'did not get', 'not come',
  'আসেনি', 'পাইনি', 'পায়নি', 'দেখছি না', 'যোগ হয়নি', 'জমা হয়নি',
];

/** Vague-complaint terms (→ `other`). */
export const VAGUE_TERMS = [
  'something is wrong', 'something wrong', 'check my', 'problem with my money',
  'issue with my account', 'কিছু একটা সমস্যা', 'সমস্যা',
];

/** True if `haystack` contains any term in `terms`. */
export function hasAny(haystack: string, terms: string[]): boolean {
  return terms.some((t) => haystack.includes(t));
}
