/**
 * Lightweight time-hint extraction from normalised complaint text.
 *
 * The matcher treats time as a LOW-weight tiebreaker only — amount and
 * counterparty carry matching. We deliberately keep this approximate (no
 * timezone arithmetic) so it can never, on its own, turn an ambiguous match
 * into a confident one. The signal is also surfaced for transparency.
 */

export interface TimeHint {
  /** Hour of day in 24h form, if a clock time was stated (e.g. "2pm" → 14). */
  hour?: number;
  /** Coarse day reference relative to the complaint. */
  dayHint?: 'today' | 'yesterday';
  /** Coarse part-of-day, incl. Bangla forms. */
  partOfDay?: 'morning' | 'afternoon' | 'evening' | 'night';
}

export function extractTimeHint(normalized: string): TimeHint {
  const hint: TimeHint = {};

  // Clock time: "2pm", "2 pm", "11am", "14:00"
  const ampm = /\b(\d{1,2})\s?(am|pm)\b/.exec(normalized);
  if (ampm) {
    let h = parseInt(ampm[1], 10) % 12;
    if (ampm[2] === 'pm') h += 12;
    if (h >= 0 && h <= 23) hint.hour = h;
  } else {
    const h24 = /\b([01]?\d|2[0-3]):[0-5]\d\b/.exec(normalized);
    if (h24) hint.hour = parseInt(h24[1], 10);
  }

  // Day reference (en + bn)
  if (/\b(yesterday)\b/.test(normalized) || /গতকাল|গতকল|কালকে/.test(normalized)) {
    hint.dayHint = 'yesterday';
  } else if (/\b(today)\b/.test(normalized) || /\bআজ/.test(normalized)) {
    hint.dayHint = 'today';
  }

  // Part of day (en + bn)
  if (/\b(morning)\b/.test(normalized) || /সকাল/.test(normalized)) hint.partOfDay = 'morning';
  else if (/\b(afternoon|noon)\b/.test(normalized) || /দুপুর/.test(normalized))
    hint.partOfDay = 'afternoon';
  else if (/\b(evening)\b/.test(normalized) || /বিকাল|সন্ধ্যা/.test(normalized))
    hint.partOfDay = 'evening';
  else if (/\b(night)\b/.test(normalized) || /রাত/.test(normalized)) hint.partOfDay = 'night';

  return hint;
}
