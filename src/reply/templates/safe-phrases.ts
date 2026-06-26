/**
 * safe-phrases — the verbatim safe-phrase library (§15.4).
 *
 * These exact phrasings match what the sample pack treats as safe. Reuse them;
 * do NOT paraphrase loosely. They are the structural reason customer_reply is
 * safe before the safety filter even runs.
 */
import type { Department } from '../../common/constants/taxonomy';

export const SAFE_PHRASES = {
  en: {
    credentialWarning: 'Please do not share your PIN or OTP with anyone.',
    safeFinancialOutcome: 'any eligible amount will be returned through official channels',
    officialChannels: 'through official support channels',
    phishingReassurance:
      'We never ask for your PIN, OTP, or password under any circumstances. Please do not share these with anyone, even if they claim to be from us. Our fraud team has been notified of this incident.',
    merchantPolicyRefund:
      "Refunds for completed merchant payments depend on the merchant's own policy. We recommend contacting the merchant directly.",
    thanks: 'Thank you for reaching out.',
  },
  bn: {
    credentialWarning: 'অনুগ্রহ করে কারো সাথে আপনার পিন বা ওটিপি শেয়ার করবেন না।',
    safeFinancialOutcome: 'যেকোনো প্রযোজ্য পরিমাণ অফিসিয়াল চ্যানেলের মাধ্যমে ফেরত দেওয়া হবে',
    officialChannels: 'অফিসিয়াল চ্যানেলের মাধ্যমে',
    phishingReassurance:
      'আমরা কখনোই আপনার পিন, ওটিপি বা পাসওয়ার্ড চাই না। কেউ নিজেকে আমাদের প্রতিনিধি বলে দাবি করলেও এগুলো কারো সাথে শেয়ার করবেন না। আমাদের ফ্রড টিমকে বিষয়টি অবহিত করা হয়েছে।',
    merchantPolicyRefund:
      'সম্পন্ন মার্চেন্ট পেমেন্টের রিফান্ড মার্চেন্টের নিজস্ব নীতির উপর নির্ভর করে। আমরা সরাসরি মার্চেন্টের সাথে যোগাযোগ করার পরামর্শ দিচ্ছি।',
    thanks: 'যোগাযোগ করার জন্য ধন্যবাদ।',
  },
} as const;

/** Customer-facing team name per department (en + bn). */
export const TEAM_NAMES: Record<Department, { en: string; bn: string }> = {
  customer_support: { en: 'support team', bn: 'সাপোর্ট দল' },
  dispute_resolution: { en: 'dispute team', bn: 'ডিসপিউট রেজোলিউশন দল' },
  payments_ops: { en: 'payments team', bn: 'পেমেন্টস দল' },
  merchant_operations: { en: 'merchant operations team', bn: 'মার্চেন্ট অপারেশন্স দল' },
  agent_operations: { en: 'agent operations team', bn: 'এজেন্ট অপারেশন্স দল' },
  fraud_risk: { en: 'fraud team', bn: 'ফ্রড টিম' },
};
