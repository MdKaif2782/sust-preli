import { evaluateEvidence } from '../../src/reasoning/evidence/evidence-evaluator';
import type { MatchResult, Txn } from '../../src/reasoning/types';

const txn = (over: Partial<Txn> = {}): Txn => ({
  transactionId: 'TXN-1',
  timestampMs: Date.parse('2026-04-14T10:00:00Z'),
  type: 'transfer',
  amount: 1000,
  counterparty: '+8801711111111',
  counterpartyPhone: '01711111111',
  status: 'completed',
  ...over,
});

const match = (over: Partial<MatchResult> = {}): MatchResult => ({
  transactionId: 'TXN-1',
  matched: txn(),
  topScore: 65,
  runnerUpScore: 0,
  ambiguous: false,
  duplicateCluster: null,
  sameCounterpartyTransferCount: 0,
  note: 'scored_match',
  ...over,
});

describe('evidence-evaluator', () => {
  it('insufficient_data when nothing was matched', () => {
    expect(evaluateEvidence('wrong_transfer', match({ matched: null, transactionId: null }))).toBe(
      'insufficient_data',
    );
  });

  it('consistent when a transaction corroborates the claim', () => {
    expect(evaluateEvidence('payment_failed', match({ matched: txn({ status: 'failed', type: 'payment' }) }))).toBe(
      'consistent',
    );
  });

  it('inconsistent for a wrong-transfer claim against an established recipient', () => {
    expect(evaluateEvidence('wrong_transfer', match({ sameCounterpartyTransferCount: 2 }))).toBe(
      'inconsistent',
    );
  });

  it('inconsistent when the matched transaction was already reversed', () => {
    expect(evaluateEvidence('wrong_transfer', match({ matched: txn({ status: 'reversed' }) }))).toBe(
      'inconsistent',
    );
  });

  it('consistent for a single prior transfer (not yet "established")', () => {
    expect(evaluateEvidence('wrong_transfer', match({ sameCounterpartyTransferCount: 1 }))).toBe(
      'consistent',
    );
  });
});
