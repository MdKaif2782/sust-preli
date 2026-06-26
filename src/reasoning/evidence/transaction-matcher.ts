/**
 * transaction-matcher — pick the one transaction the complaint is about, or null.
 *
 * Core principle (§7): DO NOT GUESS. When candidates tie or none clears the bar,
 * return null (→ insufficient_data). Weights are tuned so amount/counterparty
 * carry matching and time can never, alone, break an otherwise-ambiguous tie.
 */
import type { Signals, Txn, MatchResult } from '../types';

const W_AMOUNT = 50;
const W_COUNTERPARTY = 30;
const W_TYPE = 15;
const W_TIME = 3;

/** Minimum absolute score for the top candidate to be returned at all. */
const MIN_SCORE = 40;
/** The top must beat the runner-up by at least this much, else → ambiguous → null. */
const AMBIGUITY_MARGIN = 20;
/** "near-identical timestamps" window for duplicate detection (2 minutes). */
const DUP_WINDOW_MS = 120_000;

interface Scored {
  txn: Txn;
  score: number;
}

function sameCounterparty(a: Txn, b: Txn): boolean {
  if (a.counterpartyPhone && b.counterpartyPhone) return a.counterpartyPhone === b.counterpartyPhone;
  if (a.counterparty && b.counterparty)
    return a.counterparty.toUpperCase() === b.counterparty.toUpperCase();
  return false;
}

/** Detect a cluster of 2+ transactions with same amount+counterparty within DUP_WINDOW_MS. */
function detectDuplicateCluster(txns: Txn[]): Txn[] | null {
  for (let i = 0; i < txns.length; i++) {
    const cluster = [txns[i]];
    for (let j = 0; j < txns.length; j++) {
      if (i === j) continue;
      const a = txns[i];
      const b = txns[j];
      if (
        a.amount != null &&
        b.amount != null &&
        a.amount === b.amount &&
        sameCounterparty(a, b) &&
        a.timestampMs != null &&
        b.timestampMs != null &&
        Math.abs(a.timestampMs - b.timestampMs) <= DUP_WINDOW_MS
      ) {
        cluster.push(b);
      }
    }
    if (cluster.length >= 2) return cluster;
  }
  return null;
}

/** The later transaction in a duplicate cluster is the suspected extra charge (§7.2.5). */
function laterOf(cluster: Txn[]): Txn {
  return cluster.reduce((latest, t) =>
    (t.timestampMs ?? -Infinity) >= (latest.timestampMs ?? -Infinity) ? t : latest,
  );
}

function scoreTxn(txn: Txn, signals: Signals): number {
  let score = 0;
  if (txn.amount != null && signals.amounts.includes(txn.amount)) score += W_AMOUNT;

  const cpMatch =
    (txn.counterpartyPhone != null && signals.phones.includes(txn.counterpartyPhone)) ||
    (txn.counterparty != null &&
      signals.counterpartyIds.includes(txn.counterparty.toUpperCase()));
  if (cpMatch) score += W_COUNTERPARTY;

  if (txn.type != null && (signals.typeHints as string[]).includes(txn.type)) score += W_TYPE;

  if (signals.time.hour != null && txn.timestampMs != null) {
    const h = new Date(txn.timestampMs).getUTCHours();
    const diff = Math.min(Math.abs(h - signals.time.hour), 24 - Math.abs(h - signals.time.hour));
    if (diff <= 3) score += W_TIME;
  }
  return score;
}

function countSameCounterpartyTransfers(matched: Txn, txns: Txn[]): number {
  if (!matched.counterparty && !matched.counterpartyPhone) return 0;
  return txns.filter(
    (t) => t !== matched && t.type === 'transfer' && sameCounterparty(t, matched),
  ).length;
}

const empty = (note: string, duplicateCluster: Txn[] | null = null): MatchResult => ({
  transactionId: null,
  matched: null,
  topScore: 0,
  runnerUpScore: 0,
  ambiguous: false,
  duplicateCluster,
  sameCounterpartyTransferCount: 0,
  note,
});

export function matchTransaction(signals: Signals, txns: Txn[]): MatchResult {
  if (txns.length === 0) return empty('empty_history');

  // 1) Explicit txn id in the complaint wins outright.
  if (signals.explicitTxnId) {
    const hit = txns.find((t) => t.transactionId === signals.explicitTxnId);
    if (hit) {
      return {
        transactionId: hit.transactionId,
        matched: hit,
        topScore: 1000,
        runnerUpScore: 0,
        ambiguous: false,
        duplicateCluster: detectDuplicateCluster(txns),
        sameCounterpartyTransferCount: countSameCounterpartyTransfers(hit, txns),
        note: 'explicit_txn_id',
      };
    }
  }

  // 2) Duplicate-cluster special case (§7.2.5): same amount+counterparty, ~simultaneous.
  const cluster = detectDuplicateCluster(txns);
  if (cluster) {
    const clusterAmount = cluster[0].amount;
    const amountMatches = clusterAmount != null && signals.amounts.includes(clusterAmount);
    if (signals.duplicateKeyword || amountMatches) {
      const later = laterOf(cluster);
      return {
        transactionId: later.transactionId,
        matched: later,
        topScore: W_AMOUNT,
        runnerUpScore: 0,
        ambiguous: false,
        duplicateCluster: cluster,
        sameCounterpartyTransferCount: countSameCounterpartyTransfers(later, txns),
        note: 'duplicate_cluster',
      };
    }
  }

  // 3) Score every candidate.
  const scored: Scored[] = txns
    .map((txn) => ({ txn, score: scoreTxn(txn, signals) }))
    .sort((a, b) => b.score - a.score);

  const top = scored[0];
  const runnerUp = scored[1]?.score ?? 0;

  if (top.score < MIN_SCORE) {
    return empty('no_confident_match', cluster);
  }
  if (top.score - runnerUp < AMBIGUITY_MARGIN) {
    // Two or more candidates indistinguishable on available signals → ambiguous.
    return {
      ...empty('ambiguous_candidates', cluster),
      topScore: top.score,
      runnerUpScore: runnerUp,
      ambiguous: true,
    };
  }

  return {
    transactionId: top.txn.transactionId,
    matched: top.txn,
    topScore: top.score,
    runnerUpScore: runnerUp,
    ambiguous: false,
    duplicateCluster: cluster,
    sameCounterpartyTransferCount: countSameCounterpartyTransfers(top.txn, txns),
    note: 'scored_match',
  };
}
