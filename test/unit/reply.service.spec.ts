import { ReplyService } from '../../src/reply/reply.service';
import type { Decision } from '../../src/reasoning/types';
import type { CaseType, Department } from '../../src/common/constants/taxonomy';

const svc = new ReplyService();

const decision = (over: Partial<Decision> = {}): Decision =>
  ({
    ticketId: 'T',
    language: 'en',
    userType: 'customer',
    signals: { text: '', amounts: [], phones: [], counterpartyIds: [], typeHints: [], time: {}, explicitTxnId: null, duplicateKeyword: false },
    txns: [],
    match: {
      transactionId: null,
      matched: null,
      topScore: 0,
      runnerUpScore: 0,
      ambiguous: false,
      duplicateCluster: null,
      sameCounterpartyTransferCount: 0,
      note: 'no_confident_match',
    },
    relevantTransactionId: null,
    evidenceVerdict: 'insufficient_data',
    caseType: 'other',
    severity: 'low',
    department: 'customer_support',
    humanReviewRequired: false,
    confidence: 0.6,
    reasonCodes: [],
    ...over,
  } as Decision);

const NULL_TXN_CASES: Array<[CaseType, Department]> = [
  ['payment_failed', 'payments_ops'],
  ['duplicate_payment', 'payments_ops'],
  ['agent_cash_in_issue', 'agent_operations'],
  ['merchant_settlement_delay', 'merchant_operations'],
  ['wrong_transfer', 'dispute_resolution'],
];

describe('ReplyService — no literal "null" leaks when no transaction is identified', () => {
  for (const [caseType, department] of NULL_TXN_CASES) {
    it(`${caseType} (EN) renders no "null" token`, () => {
      const out = svc.build(decision({ caseType, department }));
      expect(out.customer_reply).not.toMatch(/\bnull\b/);
      expect(out.customer_reply.length).toBeGreaterThan(0);
    });
    it(`${caseType} (BN) renders no "null" token`, () => {
      const out = svc.build(decision({ caseType, department, language: 'bn' }));
      expect(out.customer_reply).not.toMatch(/null/);
      expect(out.customer_reply).toMatch(/[ঀ-৿]/);
    });
  }
});

describe('ReplyService — wrong_transfer no-id phrasing reflects true ambiguity', () => {
  it('asserts "multiple transactions" only when genuinely ambiguous', () => {
    const ambiguous = svc.build(
      decision({
        caseType: 'wrong_transfer',
        department: 'dispute_resolution',
        match: {
          transactionId: null, matched: null, topScore: 65, runnerUpScore: 65,
          ambiguous: true, duplicateCluster: null, sameCounterpartyTransferCount: 0,
          note: 'ambiguous_candidates',
        },
      } as Partial<Decision>),
    );
    expect(ambiguous.customer_reply.toLowerCase()).toMatch(/multiple transactions/);
  });

  it('does NOT claim multiple transactions when history is empty', () => {
    const empty = svc.build(decision({ caseType: 'wrong_transfer', department: 'dispute_resolution' }));
    expect(empty.customer_reply.toLowerCase()).not.toMatch(/multiple transactions/);
    expect(empty.agent_summary.toLowerCase()).not.toMatch(/multiple transactions plausibly match/);
  });
});
