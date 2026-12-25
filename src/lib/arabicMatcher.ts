/**
 * Uthmani-aware Arabic normalizer & sequential word matcher for
 * matching spoken Arabic transcripts (e.g., Web Speech API `ar-SA`)
 * against Qur'an verses without failing on diacritics or spelling variants.
 */

// Strip Arabic diacritics, Qur'anic annotation marks, tatweel, and punctuation
const STRIP_REGEX =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200C-\u200F\u06DD\u06DE\u06E9]/g;

const NON_ARABIC_LETTERS = /[^\u0621-\u064A\s]/g;

export function normalizeArabic(text: string): string {
  if (!text) return '';
  return text
    .replace(STRIP_REGEX, '')
    // Normalize all Alif variants including Wasl (ٱ) and Alif Khanjariyah
    .replace(/[أإآٱٲٳ]/g, 'ا')
    // Normalize Alif Maqsura / Ya / Farsi Yeh
    .replace(/[ىيۍی]/g, 'ي')
    // Normalize Ta Marbuta -> Ha (spoken Arabic STT varies between them)
    .replace(/ة/g, 'ه')
    // Normalize Hamza seats
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ء/g, '')
    // Remove leftover punctuation/numbers
    .replace(NON_ARABIC_LETTERS, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeArabic(text: string): string[] {
  const norm = normalizeArabic(text);
  if (!norm) return [];
  return norm.split(' ').filter(Boolean);
}

/**
 * Compact spelling key that smooths over classic Uthmani vs modern Imla'i
 * differences (e.g., `الرحمن` vs `الرحمان`, `العالمين` vs `العلمين`, `الصلاة` vs `الصلوة`).
 */
export function compactUthmaniKey(word: string): string {
  return normalizeArabic(word)
    // Collapse internal long-alif omissions typical in Uthmani script
    .replace(/ا+/g, '')
    // Treat waw in words like الصلوة as matching الصلات/الصلاه
    .replace(/و/g, 'و');
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }
  return prev[n];
}

export function isArabicWordExactMatch(spokenRaw: string, expectedRaw: string): boolean {
  const spoken = normalizeArabic(spokenRaw);
  const expected = normalizeArabic(expectedRaw);
  if (!spoken || !expected) return false;
  if (spoken === expected) return true;

  // Match Uthmani vs modern Imla'i (e.g. الرحمن / الرحمان, العالمين / العلمين)
  const sc = compactUthmaniKey(spoken);
  const ec = compactUthmaniKey(expected);
  return Boolean(sc && ec && sc === ec);
}

export function isArabicWordFuzzyMatch(spokenRaw: string, expectedRaw: string): boolean {
  const spoken = normalizeArabic(spokenRaw);
  const expected = normalizeArabic(expectedRaw);
  if (!spoken || !expected) return false;
  if (expected.length >= 5 && spoken.length >= 5) {
    return editDistance(spoken, expected) <= 1;
  }
  return false;
}

export function isArabicWordMatch(spokenRaw: string, expectedRaw: string): boolean {
  return (
    isArabicWordExactMatch(spokenRaw, expectedRaw) ||
    isArabicWordFuzzyMatch(spokenRaw, expectedRaw)
  );
}

export interface TargetWord {
  ayah: number;
  wordIndex: number; // 0-based within ayah
  text: string;
}

export interface AlignmentResult {
  matchedIndices: Set<number>; // indices into TargetWord[]
  activeTargetIndex: number | null;
  reachedByAyah: Record<number, number>; // ayah -> max 0-based wordIndex reached
  skippedTargetIndices: number[]; // unmatched words *before* the last matched word
  lastMatchedTargetIndex: number;
}

/**
 * Aligns a stream of spoken Arabic tokens against ordered target Qur'an words
 * using a monotonic greedy lookahead window so STT glitches or 1–2 skipped
 * words don't derail tracking for the rest of the verse/chapter.
 */
export function alignSpokenToTarget(
  spokenText: string,
  targets: TargetWord[]
): AlignmentResult {
  const spokenTokens = tokenizeArabic(spokenText);
  const matchedIndices = new Set<number>();
  const reachedByAyah: Record<number, number> = {};

  if (spokenTokens.length === 0 || targets.length === 0) {
    return {
      matchedIndices,
      activeTargetIndex: null,
      reachedByAyah,
      skippedTargetIndices: [],
      lastMatchedTargetIndex: -1,
    };
  }

  let cursor = 0;
  let lastMatched = -1;

  for (let s = 0; s < spokenTokens.length && cursor < targets.length; s += 1) {
    const token = spokenTokens[s];
    // Search forward within a small window; prefer exact/Uthmani match before fuzzy
    const maxLookahead = Math.min(targets.length, cursor + 6);
    let foundIdx = -1;

    for (let t = cursor; t < maxLookahead; t += 1) {
      if (isArabicWordExactMatch(token, targets[t].text)) {
        foundIdx = t;
        break;
      }
    }
    if (foundIdx === -1) {
      for (let t = cursor; t < maxLookahead; t += 1) {
        if (isArabicWordFuzzyMatch(token, targets[t].text)) {
          foundIdx = t;
          break;
        }
      }
    }

    // Handle STT joining two short words into one token (e.g. `فيالله` or `ومِن`)
    if (foundIdx === -1 && cursor + 1 < targets.length) {
      const combined = normalizeArabic(targets[cursor].text + targets[cursor + 1].text);
      if (normalizeArabic(token) === combined) {
        matchedIndices.add(cursor);
        matchedIndices.add(cursor + 1);
        lastMatched = cursor + 1;
        cursor += 2;
        continue;
      }
    }

    // Handle STT splitting one word into two tokens
    if (foundIdx === -1 && s + 1 < spokenTokens.length) {
      const joinedSpoken = token + spokenTokens[s + 1];
      if (isArabicWordMatch(joinedSpoken, targets[cursor].text)) {
        matchedIndices.add(cursor);
        lastMatched = cursor;
        cursor += 1;
        s += 1;
        continue;
      }
    }

    if (foundIdx >= 0) {
      matchedIndices.add(foundIdx);
      lastMatched = foundIdx;
      cursor = foundIdx + 1;
    }
  }

  for (const idx of matchedIndices) {
    const tw = targets[idx];
    const prev = reachedByAyah[tw.ayah] ?? -1;
    if (tw.wordIndex > prev) {
      reachedByAyah[tw.ayah] = tw.wordIndex;
    }
  }

  const skippedTargetIndices: number[] = [];
  for (let i = 0; i <= lastMatched; i += 1) {
    if (!matchedIndices.has(i)) {
      skippedTargetIndices.push(i);
    }
  }

  return {
    matchedIndices,
    activeTargetIndex: lastMatched >= 0 ? lastMatched : null,
    reachedByAyah,
    skippedTargetIndices,
    lastMatchedTargetIndex: lastMatched,
  };
}
