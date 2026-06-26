/**
 * Bangladeshi phone-number normalisation + extraction.
 *
 * Canonical form is the 11-digit local format `01XXXXXXXXX`. We accept and fold:
 *   +8801719876543 / 8801719876543 / 01719876543 / 1719876543
 * so a complaint mentioning `01712345678` matches a transaction counterparty of
 * `+8801712345678`.
 */

/** Normalise a single raw phone-ish string to `01XXXXXXXXX`, or null. */
export function normalizePhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, '');

  // Strip the Bangladesh country code in its common encodings.
  if (digits.startsWith('880')) digits = digits.slice(3);
  else if (digits.startsWith('88') && digits.length === 13) digits = digits.slice(2);

  // 10-digit subscriber number (leading 0 dropped) → re-add it.
  if (digits.length === 10 && digits.startsWith('1')) digits = '0' + digits;

  if (digits.length === 11 && digits.startsWith('01')) return digits;
  return null;
}

/**
 * Extract every distinct normalised phone number from already-normalised text.
 * Captures digit runs (allowing +, spaces, and dashes between groups).
 */
export function extractPhones(normalized: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  // Match optional +, then 10–14 digits possibly separated by spaces/dashes.
  const re = /\+?\d[\d\s-]{8,16}\d/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(normalized)) !== null) {
    const norm = normalizePhone(m[0]);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

/**
 * Extract merchant/agent/biller identifiers mentioned in the complaint, e.g.
 * "AGENT-318", "MERCHANT-7821", "BILLER-DESCO". Returned uppercased to match
 * the counterparty casing used in transaction history.
 */
export function extractCounterpartyIds(rawComplaint: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const re = /\b(?:agent|merchant|biller)-[a-z0-9-]+/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawComplaint)) !== null) {
    const id = m[0].toUpperCase();
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}
