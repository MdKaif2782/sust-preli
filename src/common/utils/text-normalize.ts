/**
 * Text normalisation for the reasoning engine.
 *
 * The complaint may be English, Bangla, or "banglish". We fold to a stable
 * lowercase ASCII-digit form so keyword and number matching is deterministic,
 * while keeping a separate Bangla-script detector for localisation.
 */

// Bangla digits ০(U+09E6)..৯(U+09EF) → ASCII 0..9
const BANGLA_DIGIT_BASE = 0x09e6;

/** Fold Bangla/Bengali numerals to ASCII digits. */
export function foldBanglaDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const code = ch.codePointAt(0)!;
    if (code >= BANGLA_DIGIT_BASE && code <= BANGLA_DIGIT_BASE + 9) {
      out += String(code - BANGLA_DIGIT_BASE);
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * Canonical normalised form: NFKC, Bangla digits folded, lowercased, runs of
 * whitespace collapsed, trimmed. Used for all keyword/number matching.
 * Bangla letters are preserved (lowercasing is a no-op for them).
 */
export function normalize(input: string): string {
  if (!input) return '';
  return foldBanglaDigits(input.normalize('NFKC'))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** True if the text contains any Bengali-script codepoints (U+0980..U+09FF). */
export function containsBangla(input: string): boolean {
  return /[ঀ-৿]/.test(input);
}

/** True if the text contains any Latin letters. */
export function containsLatin(input: string): boolean {
  return /[a-zA-Z]/.test(input);
}

/** Whitespace-only / empty check (used for the 422 empty-complaint rule). */
export function isBlank(input: string | undefined | null): boolean {
  return !input || input.trim().length === 0;
}
