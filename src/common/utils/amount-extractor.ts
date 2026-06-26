/**
 * Amount extraction from normalised complaint text.
 *
 * Handles: plain digits ("5000"), grouped digits ("5,000"), "5k"/"5K",
 * word multipliers ("5 hazar"/"৫ হাজার" = thousand, "lakh"/"লাখ" = 100000),
 * and Bangla numerals (already folded to ASCII by `normalize`).
 *
 * Returns the distinct candidate amounts in descending salience (first-seen
 * order preserved). These are matched against transaction amounts later.
 */

const THOUSAND_WORDS = ['hazar', 'hajar', 'thousand', 'হাজার', 'k'];
const LAKH_WORDS = ['lakh', 'lac', 'লাখ', 'লক্ষ'];

/**
 * Extract candidate BDT amounts from text that has already passed through
 * `normalize()` (lowercased, Bangla digits folded, whitespace collapsed).
 */
export function extractAmounts(normalized: string): number[] {
  if (!normalized) return [];
  const found: number[] = [];
  const seen = new Set<number>();

  const push = (n: number) => {
    if (Number.isFinite(n) && n > 0 && !seen.has(n)) {
      seen.add(n);
      found.push(n);
    }
  };

  // 1) number + unit word: "5 hazar", "1.5 lakh", "5k"
  //    (the "k" suffix is also handled as an attached token below)
  const unitRe = /(\d+(?:[.,]\d+)?)\s*(hazar|hajar|thousand|হাজার|lakh|lac|লাখ|লক্ষ|k)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = unitRe.exec(normalized)) !== null) {
    const base = parseFloat(m[1].replace(/,/g, ''));
    const unit = m[2].toLowerCase();
    if (LAKH_WORDS.includes(unit)) push(Math.round(base * 100000));
    else if (THOUSAND_WORDS.includes(unit)) push(Math.round(base * 1000));
  }

  // 2) attached "5k" / "10k"
  const kRe = /\b(\d+(?:\.\d+)?)k\b/gi;
  while ((m = kRe.exec(normalized)) !== null) {
    push(Math.round(parseFloat(m[1]) * 1000));
  }

  // 3) grouped / plain integers: "5,000", "15000", "850"
  //    Strip commas inside digit groups, then read the integer.
  const numRe = /\b\d{1,3}(?:,\d{3})+\b|\b\d+\b/g;
  while ((m = numRe.exec(normalized)) !== null) {
    const raw = m[0].replace(/,/g, '');
    // Skip very long digit runs — those are phone numbers / txn ids, not amounts.
    if (raw.length > 7) continue;
    // Skip clock times like "2pm" / "11 am" — these are time hints, not amounts.
    const tail = normalized.slice(m.index + m[0].length, m.index + m[0].length + 4);
    if (/^\s?(am|pm)\b/.test(tail)) continue;
    push(parseInt(raw, 10));
  }

  return found;
}
