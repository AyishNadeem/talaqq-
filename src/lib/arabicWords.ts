const ARABIC_DIACRITIC_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED]/;

/**
 * Splits a Qur'anic verse into individual word tokens while stripping stray empty chunks.
 */
export function splitArabicWords(text: string): string[] {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Returns the first Arabic base letter plus any immediately attached vowel mark
 * so the Hints mode shows helpful cues without giving away the whole word.
 */
export function getFirstLetterHint(word: string): string {
  const chars = Array.from(word);
  if (chars.length === 0) return '';
  let result = chars[0];
  let idx = 1;
  while (idx < chars.length && ARABIC_DIACRITIC_REGEX.test(chars[idx])) {
    result += chars[idx];
    idx += 1;
  }
  return `${result}…`;
}
