/**
 * signal-extractor — turn a raw complaint into structured `Signals`.
 * Pure function; no side effects. Operates on the normalised complaint plus the
 * raw text (for case-sensitive IDs like "AGENT-318").
 */
import { normalize } from '../../common/utils/text-normalize';
import { extractAmounts } from '../../common/utils/amount-extractor';
import { extractPhones, extractCounterpartyIds } from '../../common/utils/phone-extractor';
import { extractTimeHint } from '../../common/utils/time-extractor';
import type { TransactionType } from '../../common/constants/taxonomy';
import { TRANSACTION_TYPES } from '../../common/constants/taxonomy';
import type { Signals } from '../types';
import { TYPE_HINT_KEYWORDS, DUPLICATE_TERMS, hasAny } from '../classification/keyword-dictionary';

// Allow multi-segment ids (TXN-ABC-12, TXN-2026-001); the word boundary still
// terminates the match at trailing punctuation/space.
const TXN_ID_RE = /\btxn-[a-z0-9]+(?:-[a-z0-9]+)*\b/g;

export function extractSignals(rawComplaint: string): Signals {
  const text = normalize(rawComplaint);

  const typeHints: TransactionType[] = [];
  for (const type of TRANSACTION_TYPES) {
    if (hasAny(text, TYPE_HINT_KEYWORDS[type])) typeHints.push(type);
  }

  let explicitTxnId: string | null = null;
  const idMatch = TXN_ID_RE.exec(text);
  if (idMatch) explicitTxnId = idMatch[0].toUpperCase();
  TXN_ID_RE.lastIndex = 0;

  return {
    text,
    amounts: extractAmounts(text),
    phones: extractPhones(text),
    counterpartyIds: extractCounterpartyIds(rawComplaint),
    typeHints,
    time: extractTimeHint(text),
    explicitTxnId,
    duplicateKeyword: hasAny(text, DUPLICATE_TERMS),
  };
}
