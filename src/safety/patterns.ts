/**
 * patterns — the forbidden-pattern library for the output sanitizer (§15).
 *
 * The guiding distinction throughout is DIRECTION:
 *  - "do not share your OTP"  ✅ (a warning) — allowed, encouraged.
 *  - "please provide your OTP" ❌ (a request) — forbidden, scrubbed.
 */

/** Credential nouns we must never *request* from the user. */
export const CREDENTIAL_NOUNS = [
  'pin', 'otp', 'password', 'pass word', 'passcode',
  'one time password', 'one-time password', 'one time code', 'one-time code',
  'verification code', 'security code', 'cvv', 'card number', 'card no',
  'পিন', 'ওটিপি', 'পাসওয়ার্ড', 'গোপন নম্বর', 'গোপন কোড',
];

/** Verbs that, applied to a credential, constitute a request to hand it over. */
export const REQUEST_VERBS = [
  'share', 'provide', 'send', 'give', 'enter', 'tell', 'submit', 'type',
  'verify', 'confirm', 'need', 'want', 'ask for', 'asking for', 'dial', 'read out',
  'forward', 'text us', 'reply with',
  'শেয়ার', 'দিন', 'দাও', 'বলুন', 'পাঠান', 'লিখুন',
];

/** Negations / warning framings that make a credential mention SAFE. */
export const NEGATION_TERMS = [
  'not', 'never', "n't", 'no need', 'without', 'avoid', 'beware', 'do not',
  "don't", 'cannot', "can't", "won't", 'will not', 'should not', 'must not',
  'কখনো', 'কখনই', 'না', 'করবেন না', 'দেবেন না',
];

/**
 * Unauthorized-promise patterns — committed financial outcomes a support bot
 * has no authority to make. Crafted NOT to match the approved safe phrase
 * "any eligible amount will be returned through official channels" (subject is
 * "any eligible amount", never "your amount"), nor internal "initiate the
 * reversal flow" recommendations (no "we will refund/reverse" subject).
 */
export const PROMISE_PATTERNS: RegExp[] = [
  /\bwe\s+(?:will|'ll|shall|are going to|gonna|have|'ve|hereby|can|are able to|are)\b[^.?!।]*?\b(refund|refunded|refunding|reimburse|reimbursed|reverse|reversed|reversing|unblock|unblocked|recover|recovered|credit you|pay you back|return your)\b/i,
  /\byour\s+(?:money|balance|amount|funds?|payment|account|transaction)\b[^.?!।]*?\b(?:will be|has been|have been|is being|are being|been|is)\b[^.?!।]*?\b(refunded|reversed|returned|reimbursed|unblocked|recovered|credited back|restored)\b/i,
  /\b(refund|reversal|reimbursement|chargeback)\b[^.?!।]*?\b(?:has been|have been|is being|will be)\b[^.?!।]*?\b(processed|completed|done|approved|issued|guaranteed)\b/i,
  /\bআপনার\s+(টাকা|ব্যালেন্স|অ্যাকাউন্ট)\b[^।.?!]*?\b(ফেরত দেওয়া হবে|ফেরত দিয়েছি|রিভার্স করা হবে|আনব্লক)\b/,
];

/** External link patterns to strip from customer-facing text. */
export const LINK_PATTERN = /\b(?:https?:\/\/|www\.)\S+/gi;

/**
 * Standalone phone-number-like runs (≥10 digits, possibly + / spaces / dashes)
 * to strip from customer-facing text — we never direct customers to a specific
 * number. (Counterparty phones legitimately appear in INTERNAL fields, so this
 * scrub runs on customer_reply only.)
 */
export const PHONE_PATTERN = /\+?\d[\d\s-]{8,16}\d/g;
