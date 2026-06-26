import { extractSignals } from '../../src/reasoning/evidence/signal-extractor';
import { matchTransaction } from '../../src/reasoning/evidence/transaction-matcher';
import { classifyCase } from '../../src/reasoning/classification/case-classifier';
import { toTxns } from '../../src/reasoning/types';
import type { UserType } from '../../src/common/constants/taxonomy';

const classify = (complaint: string, history: unknown[] = [], userType: UserType = 'customer') => {
  const signals = extractSignals(complaint);
  const match = matchTransaction(signals, toTxns(history));
  return classifyCase(signals, match, userType);
};

describe('case-classifier — priority order & bilingual rules', () => {
  it('routes credential-phishing to phishing even when money is mentioned', () => {
    expect(
      classify('Someone called me from bKash and asked for my OTP, said my account will be blocked. I also sent 5000.'),
    ).toBe('phishing_or_social_engineering');
  });

  it('detects duplicate payment from "twice"', () => {
    expect(classify('I paid my bill 850 but it deducted twice')).toBe('duplicate_payment');
  });

  it('detects agent cash-in issue in Bangla', () => {
    expect(
      classify('আমি এজেন্টের কাছে ২০০০ টাকা ক্যাশ ইন করেছি কিন্তু ব্যালেন্সে টাকা আসেনি'),
    ).toBe('agent_cash_in_issue');
  });

  it('detects merchant settlement delay', () => {
    expect(
      classify('My settlement of 15000 has not been settled yet', [], 'merchant'),
    ).toBe('merchant_settlement_delay');
  });

  it('detects payment failed with balance deducted', () => {
    expect(classify('I tried to pay 1200 for recharge but it failed and balance was deducted')).toBe(
      'payment_failed',
    );
  });

  it('detects wrong transfer from non-receipt without the word "wrong"', () => {
    expect(classify('I sent 1000 to my brother yesterday but he did not receive it')).toBe(
      'wrong_transfer',
    );
  });

  it('classifies change-of-mind as refund_request', () => {
    expect(classify('I paid 500 to a merchant but changed my mind, please refund')).toBe(
      'refund_request',
    );
  });

  it('routes a reported account takeover to the fraud bucket', () => {
    expect(
      classify('My account was hacked and someone logged into my account and took my money'),
    ).toBe('phishing_or_social_engineering');
    expect(classify('There is an unauthorized transaction I did not make')).toBe(
      'phishing_or_social_engineering',
    );
  });

  it('falls back to other for a vague complaint', () => {
    expect(classify('Something is wrong with my money, please check')).toBe('other');
  });

  it('prefers the stronger issue: a wrong transfer mentioning "money back" is not a refund', () => {
    expect(classify('I sent 5000 to the wrong number, please get my money back')).toBe(
      'wrong_transfer',
    );
  });
});
