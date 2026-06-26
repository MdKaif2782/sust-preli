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

/**
 * Detect ALL distinct clusters of 2+ transactions sharing amount + counterparty
 * within DUP_WINDOW_MS. Each transaction belongs to at most one cluster.
 */
function detectDuplicateClusters(txns: Txn[]): Txn[][] {
  const clusters: Txn[][] = [];
  const used = new Set<number>();
  for (let i = 0; i < txns.length; i++) {
    if (used.has(i)) continue;
    const a = txns[i];
    const cluster = [a];
    const idx = [i];
    for (let j = i + 1; j < txns.length; j++) {
      if (used.has(j)) continue;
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
        idx.push(j);
      }
    }
    if (cluster.length >= 2) {
      idx.forEach((k) => used.add(k));
      clusters.push(cluster);
    }
  }
  return clusters;
}

/**
 * Choose which duplicate cluster the complaint is actually about (§7 do-not-guess):
 *  - if the complaint states amount(s), pick the single cluster matching one of
 *    them (multiple matching clusters → ambiguous → null);
 *  - if a stated amount matches NO cluster, the complaint is not about a cluster;
 *  - with only a duplicate keyword and no amount, use the sole cluster, else ambiguous.
 */
function pickDuplicateCluster(
  clusters: Txn[][],
  signals: Signals,
): { cluster: Txn[] | null; ambiguous: boolean } {
  if (clusters.length === 0) return { cluster: null, ambiguous: false };

  if (signals.amounts.length > 0) {
    const byAmount = clusters.filter(
      (c) => c[0].amount != null && signals.amounts.includes(c[0].amount),
    );
    if (byAmount.length === 1) return { cluster: byAmount[0], ambiguous: false };
    if (byAmount.length > 1) return { cluster: null, ambiguous: true };
    return { cluster: null, ambiguous: false }; // stated amount points elsewhere
  }

  if (signals.duplicateKeyword) {
    return clusters.length === 1
      ? { cluster: clusters[0], ambiguous: false }
      : { cluster: null, ambiguous: true };
  }
  return { cluster: null, ambiguous: false };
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

  const clusters = detectDuplicateClusters(txns);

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
        duplicateCluster: clusters.find((c) => c.includes(hit)) ?? null,
        sameCounterpartyTransferCount: countSameCounterpartyTransfers(hit, txns),
        note: 'explicit_txn_id',
      };
    }
  }

  // 2) Duplicate-cluster special case (§7.2.5), signal-aware: only fire on the
  //    cluster the complaint actually describes; never guess across clusters.
  const dup = pickDuplicateCluster(clusters, signals);
  if (dup.cluster) {
    const later = laterOf(dup.cluster);
    return {
      transactionId: later.transactionId,
      matched: later,
      topScore: W_AMOUNT,
      runnerUpScore: 0,
      ambiguous: false,
      duplicateCluster: dup.cluster,
      sameCounterpartyTransferCount: countSameCounterpartyTransfers(later, txns),
      note: 'duplicate_cluster',
    };
  }
  if (dup.ambiguous) {
    // Duplicate alleged but it maps to 2+ indistinguishable clusters → don't guess.
    return { ...empty('ambiguous_duplicate_clusters'), ambiguous: true };
  }

  // 3) Score every candidate.
  const scored: Scored[] = txns
    .map((txn) => ({ txn, score: scoreTxn(txn, signals) }))
    .sort((a, b) => b.score - a.score);

  const top = scored[0];
  const runnerUp = scored[1]?.score ?? 0;

  if (top.score < MIN_SCORE) {
    return empty('no_confident_match');
  }
  if (top.score - runnerUp < AMBIGUITY_MARGIN) {
    // Two or more candidates indistinguishable on available signals → ambiguous.
    return {
      ...empty('ambiguous_candidates'),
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
    duplicateCluster: null,
    sameCounterpartyTransferCount: countSameCounterpartyTransfers(top.txn, txns),
    note: 'scored_match',
  };
}
