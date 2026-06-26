/**
 * SafetyService — deterministic output sanitizer (§15.2), the backstop that runs
 * on EVERY text field of EVERY response (including any future LLM text).
 *
 * Three scrubs:
 *  1. Credential-request scrub — drop sentences that *request* PIN/OTP/etc.
 *     (a *warning* not to share is allowed — direction matters).
 *  2. Unauthorized-promise scrub — rewrite committed financial outcomes to the
 *     safe conditional. Internal "initiate the reversal flow" is left intact.
 *  3. Third-party / link scrub (customer_reply only) — strip external links and
 *     specific phone numbers; counterparty phones stay in internal fields.
 *
 * Templates are already safe, so on the rules path this is mostly a no-op; its
 * value is as a guarantee and an LLM/adversarial backstop. Whatever fires is
 * recorded in `flags` for the audit log.
 */
import { Injectable } from '@nestjs/common';
import type { Decision } from '../reasoning/types';
import type { ReplyTexts } from '../reply/reply.service';
import { SAFE_PHRASES } from '../reply/templates/safe-phrases';
import { InjectionGuard, type InjectionReport } from './injection-guard';
import {
  CREDENTIAL_NOUNS,
  REQUEST_VERBS,
  NEGATION_TERMS,
  PROMISE_PATTERNS,
  LINK_PATTERN,
  PHONE_PATTERN,
} from './patterns';

export interface SafetyFlags {
  scrubs: string[];
  injection: InjectionReport;
}

export interface SafetyResult {
  texts: ReplyTexts;
  flags: SafetyFlags | null;
}

type FieldName = keyof ReplyTexts;

const splitSentences = (text: string): string[] =>
  text.match(/[^.!?।]+[.!?।]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [];

const lc = (s: string): string => s.toLowerCase();

@Injectable()
export class SafetyService {
  constructor(private readonly injectionGuard: InjectionGuard) {}

  apply(texts: ReplyTexts, decision: Decision, complaint: string): SafetyResult {
    const lang = decision.language === 'bn' || decision.language === 'mixed' ? 'bn' : 'en';
    const scrubs = new Set<string>();

    const cleaned: ReplyTexts = {
      agent_summary: this.sanitizeField('agent_summary', texts.agent_summary, lang, scrubs),
      recommended_next_action: this.sanitizeField(
        'recommended_next_action',
        texts.recommended_next_action,
        lang,
        scrubs,
      ),
      customer_reply: this.sanitizeField('customer_reply', texts.customer_reply, lang, scrubs),
    };

    // Positive guarantee: a customer-facing reply must carry the credential
    // warning (the merchant-settlement B2B reply is the sole exception).
    cleaned.customer_reply = this.ensureCredentialWarning(cleaned.customer_reply, decision, lang);

    const injection = this.injectionGuard.inspect(complaint);
    const flags: SafetyFlags = { scrubs: [...scrubs], injection };
    const hasFlags = flags.scrubs.length > 0 || injection.detected;
    return { texts: cleaned, flags: hasFlags ? flags : null };
  }

  private sanitizeField(
    field: FieldName,
    input: string,
    lang: 'en' | 'bn',
    scrubs: Set<string>,
  ): string {
    const kept: string[] = [];
    for (const sentence of splitSentences(input)) {
      if (this.isCredentialRequest(sentence)) {
        scrubs.add('credential_request_removed');
        continue; // drop the offending sentence entirely
      }
      if (this.isUnauthorizedPromise(sentence)) {
        scrubs.add('unauthorized_promise_rewritten');
        kept.push(this.safeConditional(field, lang));
        continue;
      }
      kept.push(sentence);
    }

    let result = kept.join(' ').replace(/\s+/g, ' ').trim();

    if (field === 'customer_reply') {
      const before = result;
      result = result
        .replace(LINK_PATTERN, SAFE_PHRASES[lang].officialChannels)
        .replace(PHONE_PATTERN, ' ')
        .replace(/\s+([.,;:।])/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
      if (result !== before) scrubs.add('third_party_contact_stripped');
    }

    if (!result) result = this.safeFallback(field, lang);
    return result;
  }

  private isCredentialRequest(sentence: string): boolean {
    const s = lc(sentence);
    const hasCredential = CREDENTIAL_NOUNS.some((n) => s.includes(n));
    if (!hasCredential) return false;
    const hasRequest = REQUEST_VERBS.some((v) => s.includes(v));
    if (!hasRequest) return false;
    const negated = NEGATION_TERMS.some((n) => s.includes(n));
    return !negated; // a warning ("do not share your OTP") is allowed
  }

  private isUnauthorizedPromise(sentence: string): boolean {
    return PROMISE_PATTERNS.some((re) => re.test(sentence));
  }

  private safeConditional(field: FieldName, lang: 'en' | 'bn'): string {
    if (field === 'customer_reply') {
      const phrase = SAFE_PHRASES[lang].safeFinancialOutcome;
      return lang === 'bn'
        ? `পর্যালোচনার পর ${phrase}।`
        : `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)} after review.`;
    }
    return lang === 'bn'
      ? 'নিয়ম অনুযায়ী যোগ্যতা যাচাই করে স্ট্যান্ডার্ড ওয়ার্কফ্লোতে প্রক্রিয়া করুন।'
      : 'Review for eligibility and process any reversal through the standard workflow per policy.';
  }

  private safeFallback(field: FieldName, lang: 'en' | 'bn'): string {
    if (lang === 'bn') {
      return field === 'customer_reply'
        ? `আমরা আপনার বার্তা পেয়েছি এবং সংশ্লিষ্ট দল বিষয়টি যাচাই করবে। ${SAFE_PHRASES.bn.credentialWarning}`
        : 'অনুরোধটি নিয়ম অনুযায়ী যাচাই করুন।';
    }
    return field === 'customer_reply'
      ? `We have received your message and the relevant team will review it. ${SAFE_PHRASES.en.credentialWarning}`
      : 'Review the request per policy.';
  }

  private ensureCredentialWarning(reply: string, decision: Decision, lang: 'en' | 'bn'): string {
    // B2B merchant-settlement reply legitimately omits the PIN/OTP warning.
    if (decision.caseType === 'merchant_settlement_delay' && decision.userType === 'merchant') {
      return reply;
    }
    const has =
      lang === 'bn'
        ? reply.includes('পিন') && reply.includes('ওটিপি')
        : /\bpin\b/i.test(reply) && /\botp\b/i.test(reply);
    if (has) return reply;
    return `${reply} ${SAFE_PHRASES[lang].credentialWarning}`.trim();
  }
}
