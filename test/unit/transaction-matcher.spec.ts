import { extractSignals } from '../../src/reasoning/evidence/signal-extractor';
import { matchTransaction } from '../../src/reasoning/evidence/transaction-matcher';
import { toTxns } from '../../src/reasoning/types';

const txn = (over: Record<string, unknown>) => ({
  transaction_id: 'TXN-1',
  timestamp: '2026-04-14T10:00:00Z',
  type: 'transfer',
  amount: 1000,
  counterparty: '+8801711111111',
  status: 'completed',
  ...over,
});

const run = (complaint: string, history: unknown[]) =>
  matchTransaction(extractSignals(complaint), toTxns(history));

describe('transaction-matcher', () => {
  it('returns null for empty history', () => {
    const r = run('I sent 5000 to a wrong number', []);
    expect(r.transactionId).toBeNull();
    expect(r.note).toBe('empty_history');
  });

  it('matches a single transaction by exact amount', () => {
    const r = run('I sent 5000 taka to the wrong number', [
      txn({ transaction_id: 'TXN-A', amount: 5000 }),
      txn({ transaction_id: 'TXN-B', amount: 10000, type: 'cash_in' }),
    ]);
    expect(r.transactionId).toBe('TXN-A');
    expect(r.ambiguous).toBe(false);
  });

  it('returns null when two candidates are indistinguishable (ambiguous)', () => {
    const r = run('I sent 1000 to my brother but he did not get it', [
      txn({ transaction_id: 'TXN-A', amount: 1000, counterparty: '+8801711110000' }),
      txn({ transaction_id: 'TXN-B', amount: 1000, counterparty: '+8801822220000' }),
    ]);
    expect(r.transactionId).toBeNull();
    expect(r.ambiguous).toBe(true);
  });

  it('returns the LATER transaction for a duplicate cluster', () => {
    const r = run('I was charged twice for 850 taka', [
      txn({ transaction_id: 'TXN-1', amount: 850, type: 'payment', counterparty: 'BILLER-X', timestamp: '2026-04-14T08:15:30Z' }),
      txn({ transaction_id: 'TXN-2', amount: 850, type: 'payment', counterparty: 'BILLER-X', timestamp: '2026-04-14T08:15:42Z' }),
    ]);
    expect(r.transactionId).toBe('TXN-2');
    expect(r.duplicateCluster).not.toBeNull();
  });

  it('honours an explicit transaction id in the complaint', () => {
    const r = run('There is a problem with TXN-XYZ please check', [
      txn({ transaction_id: 'TXN-ABC', amount: 200 }),
      txn({ transaction_id: 'TXN-XYZ', amount: 999 }),
    ]);
    expect(r.transactionId).toBe('TXN-XYZ');
    expect(r.note).toBe('explicit_txn_id');
  });

  it('counts prior transfers to the same counterparty (established recipient)', () => {
    const r = run('I sent 2000 to the wrong person by mistake', [
      txn({ transaction_id: 'TXN-A', amount: 2000, counterparty: '+8801812345678' }),
      txn({ transaction_id: 'TXN-B', amount: 2500, counterparty: '+8801812345678' }),
      txn({ transaction_id: 'TXN-C', amount: 1500, counterparty: '+8801812345678' }),
    ]);
    expect(r.transactionId).toBe('TXN-A');
    expect(r.sameCounterpartyTransferCount).toBe(2);
  });
});
